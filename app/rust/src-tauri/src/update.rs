//! Built-in updater for the portable Rust/Tauri variant.
//!
//! Mirrors the Electron updater contract used by the web front:
//! - `check_for_update` asks the GitHub API for the latest release of this fork and
//!   returns its descriptor only when it is newer than the running version. Results
//!   (failures included) are cached for one hour and concurrent callers share one query.
//! - `download_and_install` downloads the portable zip of the requested release,
//!   extracts it, then starts a batch script written OUTSIDE the temporary folder it
//!   removes. The script waits for this process to exit, copies the extracted files
//!   over the application folder (with retries while the old executable is locked),
//!   removes the temporary folder, restarts the executable and deletes itself.
//!
//! Only native Windows tools are used (curl.exe, tar.exe with a PowerShell
//! Expand-Archive fallback, cmd.exe): no extra crate and no npm dependency. Paths are
//! passed to the batch script through environment variables, so the script itself is
//! pure ASCII and Unicode folders (accents, spaces, percent signs) stay intact.

use std::{
    ffi::OsString,
    fs,
    io::Write,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::Mutex,
    time::{Duration, Instant},
};

use serde::Serialize;
use serde_json::Value;

use crate::{diagnostics::log, paths::is_portable_build, VERSION};

/// The one and only repository this variant may update from: a constant, like in
/// Electron, so no configuration can redirect an update check or download.
const UPDATE_REPOSITORY: &str = "Endymi0n74/ChainsmokerNeko";

/// Minimum delay between two GitHub API queries (unauthenticated budget: 60/hour/IP).
const UPDATE_CHECK_INTERVAL: Duration = Duration::from_secs(60 * 60);

/// Status returned to the renderer when the restart script has been started.
const UPDATING_MESSAGE: &str = "Updating... The app will restart automatically.";

/// Delay before the application exits after the script was started. Must stay shorter
/// than the script's own wait (`ping -n 3`, about 2 s) so the executable is unlocked
/// when the first `xcopy` attempt runs.
pub const RESTART_EXIT_DELAY: Duration = Duration::from_millis(1000);

const APP_EXECUTABLE_NAME: &str = "ChainsmokerNeko-Rust.exe";

/// The published Rust zip is above 10 MiB; a much smaller file is a broken download.
const MIN_ARCHIVE_BYTES: u64 = 1024 * 1024;
const CHECK_TIMEOUT_SECONDS: &str = "15";
const DOWNLOAD_TIMEOUT_SECONDS: &str = "600";
const COPY_ATTEMPTS: u32 = 20;

// Environment variables carrying the paths to the batch script. They are set on the
// cmd.exe child only: the script stays ASCII whatever the install or temp folder name.
const ENV_SOURCE: &str = "CSNK_UPDATE_SRC";
const ENV_TARGET: &str = "CSNK_UPDATE_DST";
const ENV_TEMP: &str = "CSNK_UPDATE_TMP";
const ENV_LOG: &str = "CSNK_UPDATE_LOG";
const ENV_EXECUTABLE: &str = "CSNK_UPDATE_EXE";

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
#[cfg(windows)]
const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;

/// Update descriptor returned to the renderer when a newer release exists.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct UpdateInfo {
    pub version: String,
    pub url: String,
    pub notes: String,
}

fn version_part(part: &str) -> u64 {
    let digits: String = part.chars().take_while(|character| character.is_ascii_digit()).collect();
    digits.parse().unwrap_or(0)
}

/// Compares two dotted version strings (optional leading `v` ignored): negative when
/// `left < right`, zero when equal, positive when `left > right`.
fn compare_versions(left: &str, right: &str) -> i32 {
    let parse = |version: &str| -> Vec<u64> {
        version
            .trim_start_matches(['v', 'V'])
            .split('.')
            .map(version_part)
            .collect()
    };
    let a = parse(left);
    let b = parse(right);
    for index in 0..a.len().max(b.len()) {
        match a
            .get(index)
            .copied()
            .unwrap_or(0)
            .cmp(&b.get(index).copied().unwrap_or(0))
        {
            std::cmp::Ordering::Less => return -1,
            std::cmp::Ordering::Greater => return 1,
            std::cmp::Ordering::Equal => {}
        }
    }
    0
}

/// Strict release version accepted from the renderer (`3.0.56` or `3.1.0-beta.1`):
/// no separator, quote, percent sign or whitespace can ever reach a URL or a script.
fn is_valid_version(version: &str) -> bool {
    if version.is_empty() || version.len() > 40 {
        return false;
    }
    let (core, pre_release) = match version.split_once('-') {
        Some((core, pre)) => (core, Some(pre)),
        None => (version, None),
    };
    let core_ok = core.split('.').count() >= 3
        && core
            .split('.')
            .all(|part| !part.is_empty() && part.chars().all(|c| c.is_ascii_digit()));
    let pre_ok = match pre_release {
        None => true,
        Some(pre) => {
            !pre.is_empty()
                && pre
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')
                && pre
                    .chars()
                    .next()
                    .map(|c| c.is_ascii_alphanumeric())
                    .unwrap_or(false)
        }
    };
    core_ok && pre_ok
}

fn release_api_url() -> String {
    format!("https://api.github.com/repos/{UPDATE_REPOSITORY}/releases/latest")
}

fn release_zip_name(version: &str) -> String {
    format!("ChainsmokerNeko-Rust-v{version}-win32-x64.zip")
}

fn release_download_url(version: &str) -> String {
    format!(
        "https://github.com/{UPDATE_REPOSITORY}/releases/download/{version}/{}",
        release_zip_name(version)
    )
}

fn release_page_url(tag: &str) -> String {
    format!("https://github.com/{UPDATE_REPOSITORY}/releases/tag/{tag}")
}

/// Directory holding the downloaded archive and its extraction for one update.
fn update_temp_directory(temp_root: &Path, version: &str) -> PathBuf {
    temp_root.join(format!("chainsmokerneko-rust-update-{version}"))
}

/// Path of the script which installs the update and restarts the application. It lives
/// directly in the temp root, OUTSIDE [`update_temp_directory`]: the script removes that
/// directory before restarting and cmd.exe aborts a running batch file as soon as the
/// file itself disappears.
fn update_script_path(temp_root: &Path, version: &str) -> PathBuf {
    temp_root.join(format!("chainsmokerneko-rust-update-{version}.bat"))
}

/// Installation log kept next to the script, outside the removed directory, so a
/// failed copy stays readable after the temporary folder is gone.
fn update_log_path(temp_root: &Path, version: &str) -> PathBuf {
    temp_root.join(format!("chainsmokerneko-rust-update-{version}.log"))
}

/// Parses the GitHub "latest release" payload. Returns `None` when the release is not
/// newer than `current_version` or when the payload is not a release object.
fn parse_latest_release(body: &str, current_version: &str) -> Option<UpdateInfo> {
    let release: Value = serde_json::from_str(body).ok()?;
    let latest = release.get("tag_name")?.as_str()?.trim();
    if latest.is_empty() || compare_versions(latest, current_version) <= 0 {
        return None;
    }
    let version = latest.trim_start_matches(['v', 'V']).to_string();
    let url = release
        .get("html_url")
        .and_then(Value::as_str)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| release_page_url(latest));
    let notes = release
        .get("body")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    Some(UpdateInfo { version, url, notes })
}

#[derive(Default)]
struct CheckState {
    last_check_at: Option<Instant>,
    last_result: Option<UpdateInfo>,
}

impl CheckState {
    /// Hourly budget: at most one query per `interval`, whatever the number of
    /// triggers. The timestamp is claimed *before* the request, so a failed attempt
    /// also consumes the budget instead of inviting an immediate retry.
    fn cached_or_fetch(
        &mut self,
        now: Instant,
        interval: Duration,
        fetch: impl FnOnce() -> Option<UpdateInfo>,
    ) -> Option<UpdateInfo> {
        if let Some(last) = self.last_check_at {
            if now.saturating_duration_since(last) < interval {
                return self.last_result.clone();
            }
        }
        self.last_check_at = Some(now);
        let result = fetch();
        self.last_result = result.clone();
        result
    }
}

/// The mutex is held across the query on purpose: concurrent callers (automatic
/// startup check and manual "Check for updates") wait for the single request and then
/// receive the cached outcome, exactly like the shared promise in Electron.
static CHECK_STATE: Mutex<Option<CheckState>> = Mutex::new(None);

/// Queries the latest GitHub release; returns `None` when up to date or unreachable.
pub fn check_for_update() -> Option<UpdateInfo> {
    let mut guard = CHECK_STATE
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let state = guard.get_or_insert_with(CheckState::default);
    state.cached_or_fetch(Instant::now(), UPDATE_CHECK_INTERVAL, fetch_latest_release)
}

fn fetch_latest_release() -> Option<UpdateInfo> {
    let url = release_api_url();
    let body = match fetch_text(&url, CHECK_TIMEOUT_SECONDS) {
        Some(body) => body,
        None => {
            log(&format!("[update] verification impossible ({url})"));
            return None;
        }
    };
    let info = parse_latest_release(&body, VERSION);
    match &info {
        Some(info) => log(&format!(
            "[update] nouvelle version disponible: {} ({})",
            info.version, info.url
        )),
        None => log("[update] aucune nouvelle version"),
    }
    info
}

fn system32_tool(name: &str) -> PathBuf {
    let root = std::env::var_os("SystemRoot")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(r"C:\Windows"));
    root.join("System32").join(name)
}

/// Resolves a system tool from System32 first, so a file dropped next to the
/// application (searched before System32 by CreateProcess) can never be started instead.
fn system_program(name: &str) -> PathBuf {
    let tool = system32_tool(name);
    if tool.is_file() {
        tool
    } else {
        PathBuf::from(name)
    }
}

fn curl_program() -> PathBuf {
    system_program("curl.exe")
}

fn cmd_program() -> PathBuf {
    system_program("cmd.exe")
}

fn powershell_program() -> PathBuf {
    let tool = system32_tool("WindowsPowerShell")
        .join("v1.0")
        .join("powershell.exe");
    if tool.is_file() {
        tool
    } else {
        PathBuf::from("powershell.exe")
    }
}

fn hidden_command(program: impl AsRef<std::ffi::OsStr>) -> Command {
    let mut command = Command::new(program);
    command.stdin(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
}

fn fetch_text_powershell(url: &str, max_time_seconds: &str) -> Option<String> {
    let script = format!(
        "$ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; (Invoke-WebRequest -UseBasicParsing -TimeoutSec {max_time_seconds} -Uri $env:CSNK_UPDATE_URL).Content"
    );
    let output = hidden_command(powershell_program())
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            &script,
        ])
        .env("CSNK_UPDATE_URL", url)
        .output()
        .ok()?;
    if !output.status.success() {
        log(&format!(
            "[update] Invoke-WebRequest a echoue (code {:?})",
            output.status.code()
        ));
        return None;
    }
    Some(
        String::from_utf8_lossy(&output.stdout)
            .trim_start_matches('\u{feff}')
            .to_string(),
    )
}

/// GET a small text document with the native curl.exe (PowerShell fallback when curl
/// is missing). Returns `None` on any error so the caller reports "no update".
fn fetch_text(url: &str, max_time_seconds: &str) -> Option<String> {
    let output = hidden_command(curl_program())
        .args([
            "-fsSL",
            "--max-time",
            max_time_seconds,
            "-H",
            "Accept: application/vnd.github+json",
            "-H",
            "User-Agent: chainsmokerneko-update-checker",
        ])
        .arg(url)
        .output();
    match output {
        Ok(output) if output.status.success() => {
            Some(String::from_utf8_lossy(&output.stdout).to_string())
        }
        Ok(output) => {
            log(&format!(
                "[update] curl a echoue (code {:?})",
                output.status.code()
            ));
            None
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            fetch_text_powershell(url, max_time_seconds)
        }
        Err(error) => {
            log(&format!("[update] curl impossible a lancer: {error}"));
            None
        }
    }
}

fn download_file_powershell(url: &str, destination: &Path) -> Result<(), String> {
    let script = "$ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -UseBasicParsing -Uri $env:CSNK_UPDATE_URL -OutFile $env:CSNK_UPDATE_DEST";
    let status = hidden_command(powershell_program())
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            script,
        ])
        .env("CSNK_UPDATE_URL", url)
        .env("CSNK_UPDATE_DEST", destination)
        .status()
        .map_err(|error| format!("download failed ({error})"))?;
    if status.success() {
        Ok(())
    } else {
        Err("download failed (powershell)".to_string())
    }
}

/// Downloads the release archive with the native curl.exe (`-f`: an HTTP error such
/// as 404 fails with exit code 22, the code is read from `-w %{http_code}`). Falls back
/// to PowerShell Invoke-WebRequest only when curl.exe is not available.
fn download_file(url: &str, destination: &Path) -> Result<(), String> {
    if let Some(parent) = destination.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("cannot create {}: {error}", parent.display()))?;
    }
    let output = hidden_command(curl_program())
        .args([
            "-fsSL",
            "--retry",
            "3",
            "--retry-delay",
            "2",
            "--connect-timeout",
            "20",
            "--max-time",
            DOWNLOAD_TIMEOUT_SECONDS,
            "-H",
            "User-Agent: chainsmokerneko-updater",
            "-o",
        ])
        .arg(destination)
        .args(["-w", "%{http_code}"])
        .arg(url)
        .output();
    match output {
        Ok(output) => {
            if output.status.success() {
                return Ok(());
            }
            let stderr = String::from_utf8_lossy(&output.stderr);
            let stderr = stderr.trim();
            if !stderr.is_empty() {
                log(&format!("[update] curl: {stderr}"));
            }
            let http_code = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if output.status.code() == Some(22) && !http_code.is_empty() {
                return Err(format!("download failed ({http_code})"));
            }
            Err(format!(
                "download failed (curl exit code {:?})",
                output.status.code()
            ))
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            download_file_powershell(url, destination)
        }
        Err(error) => Err(format!("download failed ({error})")),
    }
}

fn extract_with_powershell(archive: &Path, destination: &Path) -> Result<(), String> {
    let script = "$ProgressPreference='SilentlyContinue'; Expand-Archive -LiteralPath $env:CSNK_UPDATE_ZIP -DestinationPath $env:CSNK_UPDATE_DEST -Force";
    let output = hidden_command(powershell_program())
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            script,
        ])
        .env("CSNK_UPDATE_ZIP", archive)
        .env("CSNK_UPDATE_DEST", destination)
        .output()
        .map_err(|error| format!("extraction failed ({error})"))?;
    if output.status.success() {
        Ok(())
    } else {
        let detail: String = String::from_utf8_lossy(&output.stderr)
            .trim()
            .chars()
            .take(200)
            .collect();
        Err(format!("extraction failed ({detail})"))
    }
}

/// Extracts the release zip with the native bsdtar (handles long paths better than
/// Windows PowerShell 5.1). Falls back to PowerShell Expand-Archive when tar.exe is
/// missing or fails.
fn extract_archive(archive: &Path, destination: &Path) -> Result<(), String> {
    fs::create_dir_all(destination)
        .map_err(|error| format!("cannot create {}: {error}", destination.display()))?;
    let tar = system32_tool("tar.exe");
    if tar.is_file() {
        let status = hidden_command(&tar)
            .arg("-xf")
            .arg(archive)
            .arg("-C")
            .arg(destination)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
        if let Ok(status) = status {
            if status.success() {
                return Ok(());
            }
        }
        log("[update] tar.exe a echoue, repli sur Expand-Archive");
    }
    let _ = fs::remove_dir_all(destination);
    fs::create_dir_all(destination)
        .map_err(|error| format!("cannot create {}: {error}", destination.display()))?;
    extract_with_powershell(archive, destination)
}

fn has_app_layout(directory: &Path) -> bool {
    directory.join(APP_EXECUTABLE_NAME).is_file()
        && directory.join("web").join("index.html").is_file()
}

/// Resolves the folder holding the extracted application: the zip root itself, or the
/// single top-level folder when the archive wraps its content.
fn locate_extracted_app(extract_dir: &Path) -> Result<PathBuf, String> {
    if has_app_layout(extract_dir) {
        return Ok(extract_dir.to_path_buf());
    }
    let entries: Vec<PathBuf> = fs::read_dir(extract_dir)
        .map_err(|error| format!("cannot read {}: {error}", extract_dir.display()))?
        .filter_map(|entry| entry.ok().map(|entry| entry.path()))
        .collect();
    if entries.len() == 1 && entries[0].is_dir() && has_app_layout(&entries[0]) {
        return Ok(entries[0].clone());
    }
    Err(format!(
        "the downloaded archive does not contain {APP_EXECUTABLE_NAME} and web/index.html"
    ))
}

/// Escapes one literal value for a Windows batch file: cmd.exe expands `%NAME%` even
/// inside double quotes, so every percent sign must be doubled.
fn escape_batch(value: &str) -> String {
    value.replace('%', "%%")
}

/// Quotes one argument for a Windows command line (CommandLineToArgvW rules), so the
/// restarted application receives the same switches as the running process. Every
/// argument is quoted, even without spaces: an unquoted `&`, `|`, `<`, `>` or `^` would
/// be parsed as a cmd.exe operator in the generated batch line.
fn quote_windows_argument(argument: &str) -> String {
    let mut quoted = String::from("\"");
    let mut backslashes = 0usize;
    for character in argument.chars() {
        if character == '\\' {
            backslashes += 1;
            continue;
        }
        if character == '"' {
            quoted.push_str(&"\\".repeat(backslashes * 2 + 1));
            quoted.push('"');
            backslashes = 0;
            continue;
        }
        quoted.push_str(&"\\".repeat(backslashes));
        quoted.push(character);
        backslashes = 0;
    }
    quoted.push_str(&"\\".repeat(backslashes * 2));
    quoted.push('"');
    quoted
}

/// Builds the ASCII batch script which replaces the application files and restarts the
/// executable. Paths come from environment variables (see the `ENV_*` constants); only
/// the validated version and the quoted, escaped original arguments are inlined.
///
/// The script waits for this process to exit (`ping`, which needs no console input),
/// retries the copy while the old executable is locked, removes the temporary folder
/// only after a successful copy, restarts the executable in both cases, and deletes
/// itself as its very last line (`(goto) 2>nul & del "%~f0"`).
fn create_update_script(version: &str, args: &[String]) -> String {
    let tail = args
        .iter()
        .map(|argument| format!(" {}", escape_batch(&quote_windows_argument(argument))))
        .collect::<String>();
    let lines = [
        "@echo off".to_string(),
        "setlocal".to_string(),
        "ping -n 3 127.0.0.1 > nul".to_string(),
        "set /a attempts=0".to_string(),
        ":copy".to_string(),
        format!("xcopy /E /I /Y /Q \"%{ENV_SOURCE}%\" \"%{ENV_TARGET}%\" >> \"%{ENV_LOG}%\" 2>&1"),
        "if not errorlevel 1 goto installed".to_string(),
        "set /a attempts+=1".to_string(),
        format!("if %attempts% GEQ {COPY_ATTEMPTS} goto failed"),
        "ping -n 2 127.0.0.1 > nul".to_string(),
        "goto copy".to_string(),
        ":failed".to_string(),
        format!("echo [%date% %time%] copy failed after %attempts% attempts >> \"%{ENV_LOG}%\""),
        "goto restart".to_string(),
        ":installed".to_string(),
        format!(
            "echo [%date% %time%] updated to {} >> \"%{ENV_LOG}%\"",
            escape_batch(version)
        ),
        format!("rmdir /S /Q \"%{ENV_TEMP}%\""),
        ":restart".to_string(),
        format!("start \"\" \"%{ENV_EXECUTABLE}%\"{tail}"),
        "(goto) 2>nul & del \"%~f0\"".to_string(),
    ];
    format!("{}\r\n", lines.join("\r\n"))
}

/// Writes the script exclusively (`create_new`), after removing a stale script from an
/// interrupted run, so a pre-existing link at that predictable path is never followed.
fn write_script(script_path: &Path, content: &str) -> Result<(), String> {
    if let Some(parent) = script_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("cannot create {}: {error}", parent.display()))?;
    }
    let _ = fs::remove_file(script_path);
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(script_path)
        .map_err(|error| format!("cannot create update script {}: {error}", script_path.display()))?;
    file.write_all(content.as_bytes())
        .map_err(|error| format!("cannot write update script {}: {error}", script_path.display()))?;
    file.flush()
        .map_err(|error| format!("cannot write update script {}: {error}", script_path.display()))
}

/// Everything the launcher needs: the script, its working folder and the paths passed
/// through the child environment.
#[derive(Debug)]
struct PreparedUpdate {
    pub script_path: PathBuf,
    pub temp_root: PathBuf,
    pub environment: Vec<(&'static str, OsString)>,
}

/// Downloads, extracts and validates the release archive, then writes the install
/// script. The download step is injected so tests can feed a local archive without
/// touching the network.
fn prepare_install(
    version: &str,
    temp_root: &Path,
    app_root: &Path,
    exec_path: &Path,
    args: &[String],
    download: &dyn Fn(&str, &Path) -> Result<(), String>,
) -> Result<PreparedUpdate, String> {
    if !is_valid_version(version) {
        return Err(format!("invalid update version '{version}'"));
    }
    let temp_dir = update_temp_directory(temp_root, version);
    let _ = fs::remove_dir_all(&temp_dir);
    fs::create_dir_all(&temp_dir)
        .map_err(|error| format!("cannot create {}: {error}", temp_dir.display()))?;

    let staged = (|| -> Result<PathBuf, String> {
        let archive = temp_dir.join(release_zip_name(version));
        let url = release_download_url(version);
        log(&format!(
            "[update] telechargement {url} -> {}",
            archive.display()
        ));
        download(&url, &archive)?;
        let size = fs::metadata(&archive)
            .map_err(|error| format!("downloaded archive missing: {error}"))?
            .len();
        if size < MIN_ARCHIVE_BYTES {
            return Err(format!("downloaded archive is too small ({size} bytes)"));
        }
        let extract_dir = temp_dir.join("extracted");
        extract_archive(&archive, &extract_dir)?;
        let app_dir = locate_extracted_app(&extract_dir)?;
        log(&format!(
            "[update] archive extraite dans {}",
            app_dir.display()
        ));
        Ok(app_dir)
    })();
    let app_dir = match staged {
        Ok(app_dir) => app_dir,
        Err(error) => {
            let _ = fs::remove_dir_all(&temp_dir);
            return Err(error);
        }
    };

    let script_path = update_script_path(temp_root, version);
    let log_path = update_log_path(temp_root, version);
    let _ = fs::remove_file(&log_path);
    let content = create_update_script(version, args);
    if let Err(error) = write_script(&script_path, &content) {
        let _ = fs::remove_dir_all(&temp_dir);
        return Err(error);
    }
    let environment: Vec<(&'static str, OsString)> = vec![
        (ENV_SOURCE, app_dir.into_os_string()),
        (ENV_TARGET, app_root.to_path_buf().into_os_string()),
        (ENV_TEMP, temp_dir.into_os_string()),
        (ENV_LOG, log_path.into_os_string()),
        (ENV_EXECUTABLE, exec_path.to_path_buf().into_os_string()),
    ];
    Ok(PreparedUpdate {
        script_path,
        temp_root: temp_root.to_path_buf(),
        environment,
    })
}

/// Starts the batch script detached, without a console window. The script is started
/// through `call "<absolute path>"` so folders with spaces work, and `/D` disables the
/// cmd.exe AutoRun registry command, which could change the folder or fail first.
fn launch_update_script(prepared: &PreparedUpdate) -> Result<(), String> {
    let mut command = Command::new(cmd_program());
    command
        .arg("/D")
        .arg("/C")
        .arg("call")
        .arg(&prepared.script_path)
        .current_dir(&prepared.temp_root)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    for (name, value) in &prepared.environment {
        command.env(name, value);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP);
    }
    command
        .spawn()
        .map(|_| ())
        .map_err(|error| format!("cannot start update script: {error}"))
}

/// Downloads and installs the requested release version. `Ok(message)` means the
/// installer script is running and the caller must exit the application shortly;
/// `Err(reason)` is shown to the user as `Error: <reason>`.
pub fn download_and_install(version: &str) -> Result<String, String> {
    if !is_valid_version(version) {
        return Err(format!("invalid update version '{version}'"));
    }
    if compare_versions(version, VERSION) <= 0 {
        return Err(format!(
            "version {version} is not newer than the running version {VERSION}"
        ));
    }
    if !is_portable_build() {
        return Err("automatic update is only available in the portable build".to_string());
    }
    let exec_path = std::env::current_exe()
        .map_err(|error| format!("executable path unavailable: {error}"))?;
    let app_root = exec_path
        .parent()
        .ok_or_else(|| "executable directory unavailable".to_string())?
        .to_path_buf();
    let args: Vec<String> = std::env::args().skip(1).collect();
    let temp_root = std::env::temp_dir();
    let prepared = prepare_install(
        version,
        &temp_root,
        &app_root,
        &exec_path,
        &args,
        &download_file,
    )?;
    launch_update_script(&prepared)?;
    log(&format!(
        "[update] script lance: {} (cible {}, version {version})",
        prepared.script_path.display(),
        app_root.display()
    ));
    Ok(UPDATING_MESSAGE.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_versions_like_the_renderer() {
        assert_eq!(compare_versions("3.0.56", "3.0.55"), 1);
        assert_eq!(compare_versions("3.0.55", "3.0.56"), -1);
        assert_eq!(compare_versions("3.0.55", "3.0.55"), 0);
        assert_eq!(compare_versions("v3.0.56", "3.0.55"), 1);
        assert_eq!(compare_versions("3.1", "3.0.99"), 1);
        assert_eq!(compare_versions("3.0.56-beta", "3.0.56"), 0);
        assert_eq!(compare_versions("3.0.55", "3.0.55.1"), -1);
    }

    #[test]
    fn validates_release_versions() {
        assert!(is_valid_version("3.0.56"));
        assert!(is_valid_version("3.10.0"));
        assert!(is_valid_version("3.1.0-beta.1"));
        for invalid in [
            "",
            "3.0",
            "v3.0.56",
            "3.0.56/../x",
            "3.0.56\\x",
            "3.0.56%TEMP%",
            "3.0.56 & calc",
            "3.0.56 ",
            " 3.0.56",
            "3.0.56-",
            "-3.0.56",
            "3.0.56-a/b",
            "3..1",
            "not-a-version",
            "3.0.56-é",
            &"1".repeat(41),
        ] {
            assert!(!is_valid_version(invalid), "must reject {invalid:?}");
        }
    }

    #[test]
    fn parses_github_release_payload() {
        let payload = r#"{
            "tag_name": "3.0.56",
            "html_url": "https://github.com/Endymi0n74/ChainsmokerNeko/releases/tag/3.0.56",
            "body": "Notes de version"
        }"#;
        assert_eq!(
            parse_latest_release(payload, "3.0.55"),
            Some(UpdateInfo {
                version: "3.0.56".to_string(),
                url: "https://github.com/Endymi0n74/ChainsmokerNeko/releases/tag/3.0.56".to_string(),
                notes: "Notes de version".to_string(),
            })
        );
        assert_eq!(parse_latest_release(payload, "3.0.56"), None);
        assert_eq!(parse_latest_release(payload, "3.0.57"), None);
        assert_eq!(parse_latest_release("not json", "3.0.55"), None);
        assert_eq!(parse_latest_release("{}", "3.0.55"), None);

        let minimal = r#"{"tag_name": "v3.1.0"}"#;
        assert_eq!(
            parse_latest_release(minimal, "3.0.55"),
            Some(UpdateInfo {
                version: "3.1.0".to_string(),
                url: "https://github.com/Endymi0n74/ChainsmokerNeko/releases/tag/v3.1.0".to_string(),
                notes: String::new(),
            })
        );
    }

    #[test]
    fn builds_release_urls_and_paths() {
        assert_eq!(
            release_api_url(),
            "https://api.github.com/repos/Endymi0n74/ChainsmokerNeko/releases/latest"
        );
        assert_eq!(
            release_zip_name("3.0.56"),
            "ChainsmokerNeko-Rust-v3.0.56-win32-x64.zip"
        );
        assert_eq!(
            release_download_url("3.0.56"),
            "https://github.com/Endymi0n74/ChainsmokerNeko/releases/download/3.0.56/ChainsmokerNeko-Rust-v3.0.56-win32-x64.zip"
        );
        let temp_root = Path::new(r"C:\Users\user\AppData\Local\Temp");
        let temp_dir = update_temp_directory(temp_root, "3.0.56");
        assert_eq!(
            temp_dir,
            temp_root.join("chainsmokerneko-rust-update-3.0.56")
        );
        let script = update_script_path(temp_root, "3.0.56");
        assert_eq!(
            script,
            temp_root.join("chainsmokerneko-rust-update-3.0.56.bat")
        );
        assert!(!script.starts_with(&temp_dir));
        assert_eq!(
            update_log_path(temp_root, "3.0.56"),
            temp_root.join("chainsmokerneko-rust-update-3.0.56.log")
        );
    }

    #[test]
    fn caches_check_results_within_the_interval() {
        let base = Instant::now();
        let info = UpdateInfo {
            version: "3.0.56".to_string(),
            url: "https://example.test/3.0.56".to_string(),
            notes: "notes".to_string(),
        };
        let mut state = CheckState::default();
        let mut calls = 0;
        let first = state.cached_or_fetch(base, UPDATE_CHECK_INTERVAL, || {
            calls += 1;
            Some(info.clone())
        });
        assert_eq!(first, Some(info.clone()));
        assert_eq!(calls, 1);

        // Inside the hour: the cached outcome is served, the service is not queried.
        let cached = state.cached_or_fetch(base + Duration::from_secs(30 * 60), UPDATE_CHECK_INTERVAL, || {
            panic!("fetch must not run inside the interval")
        });
        assert_eq!(cached, Some(info.clone()));

        // After the hour: one new query; a failure is cached too (no hammering).
        let failed = state.cached_or_fetch(base + Duration::from_secs(61 * 60), UPDATE_CHECK_INTERVAL, || {
            calls += 1;
            None
        });
        assert_eq!(failed, None);
        assert_eq!(calls, 2);
        let still_failed =
            state.cached_or_fetch(base + Duration::from_secs(62 * 60), UPDATE_CHECK_INTERVAL, || {
                panic!("failed attempt must be cached as well")
            });
        assert_eq!(still_failed, None);
    }

    #[test]
    fn escapes_and_quotes_batch_values() {
        assert_eq!(escape_batch(r"C:\100% réel\100%"), r"C:\100%% réel\100%%");
        assert_eq!(quote_windows_argument("plain"), "\"plain\"");
        assert_eq!(quote_windows_argument("a b"), "\"a b\"");
        assert_eq!(quote_windows_argument("a&b|c"), "\"a&b|c\"");
        assert_eq!(quote_windows_argument(""), "\"\"");
        assert_eq!(quote_windows_argument("a\"b"), "\"a\\\"b\"");
        assert_eq!(
            quote_windows_argument(r"C:\path with space\"),
            r#""C:\path with space\\""#
        );
    }

    #[test]
    fn update_script_is_ascii_and_removes_itself_last() {
        let script = create_update_script(
            "3.0.56",
            &[
                "--user-data-dir=C:\\temp\\100% x".to_string(),
                "plain".to_string(),
                "--foo=a&b|c<d>e^f".to_string(),
            ],
        );
        assert!(script.is_ascii());
        assert!(script.ends_with("(goto) 2>nul & del \"%~f0\"\r\n"));
        assert_eq!(script.matches("(goto) 2>nul & del \"%~f0\"").count(), 1);
        assert!(script.contains(
            "xcopy /E /I /Y /Q \"%CSNK_UPDATE_SRC%\" \"%CSNK_UPDATE_DST%\" >> \"%CSNK_UPDATE_LOG%\" 2>&1"
        ));
        assert!(script.contains("if %attempts% GEQ 20 goto failed"));
        assert!(script.contains("rmdir /S /Q \"%CSNK_UPDATE_TMP%\""));
        // Every argument is quoted (cmd metacharacters stay literal inside quotes) and
        // percent signs are doubled for cmd.exe.
        assert!(script.contains(
            "start \"\" \"%CSNK_UPDATE_EXE%\" \"--user-data-dir=C:\\temp\\100%% x\" \"plain\" \"--foo=a&b|c<d>e^f\"\r\n"
        ));
        assert!(script.contains("echo [%date% %time%] updated to 3.0.56"));
        // The deleted temporary folder is only the variable, never a hardcoded path.
        assert!(!script.contains("C:\\Users"));
        let no_args = create_update_script("3.0.56", &[]);
        assert!(no_args.contains("start \"\" \"%CSNK_UPDATE_EXE%\"\r\n"));
    }

    #[test]
    fn rejects_invalid_or_older_install_requests() {
        assert!(download_and_install("../x")
            .unwrap_err()
            .contains("invalid update version"));
        assert!(download_and_install("1.0.0")
            .unwrap_err()
            .contains("not newer"));
        #[cfg(not(feature = "portable"))]
        assert!(download_and_install("999.0.0")
            .unwrap_err()
            .contains("portable build"));
    }

    struct TempFixture(PathBuf);

    impl TempFixture {
        fn new(label: &str) -> Self {
            use std::sync::atomic::{AtomicU64, Ordering};
            static COUNTER: AtomicU64 = AtomicU64::new(0);
            let path = std::env::temp_dir().join(format!(
                "csnk-update-test-{label}-{}-{}",
                std::process::id(),
                COUNTER.fetch_add(1, Ordering::SeqCst)
            ));
            let _ = fs::remove_dir_all(&path);
            fs::create_dir_all(&path).unwrap();
            TempFixture(path)
        }
    }

    impl Drop for TempFixture {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn write_layout(directory: &Path, marker: &str) {
        fs::create_dir_all(directory.join("web")).unwrap();
        fs::write(directory.join(APP_EXECUTABLE_NAME), marker).unwrap();
        fs::write(directory.join("web").join("index.html"), marker).unwrap();
    }

    #[test]
    fn locates_flat_and_wrapped_extracted_apps() {
        let fixture = TempFixture::new("locate");
        let flat = fixture.0.join("flat");
        write_layout(&flat, "new");
        assert_eq!(locate_extracted_app(&flat).unwrap(), flat);

        let wrapped = fixture.0.join("wrapped");
        write_layout(&wrapped.join("ChainsmokerNeko-Rust-v3.0.56-win32-x64"), "new");
        assert_eq!(
            locate_extracted_app(&wrapped).unwrap(),
            wrapped.join("ChainsmokerNeko-Rust-v3.0.56-win32-x64")
        );

        let incomplete = fixture.0.join("incomplete");
        fs::create_dir_all(incomplete.join("web")).unwrap();
        fs::write(incomplete.join(APP_EXECUTABLE_NAME), "new").unwrap();
        assert!(locate_extracted_app(&incomplete)
            .unwrap_err()
            .contains("does not contain"));
        assert!(locate_extracted_app(&fixture.0.join("missing")).is_err());
    }

    #[cfg(windows)]
    #[test]
    fn prepares_install_from_a_real_archive() {
        use std::process::Command;

        let fixture = TempFixture::new("prepare");
        let temp_root = fixture.0.join("temp root avec espace");
        fs::create_dir_all(&temp_root).unwrap();
        let app_root = fixture.0.join("Installé");
        write_layout(&app_root, "old");

        // New application tree, large enough (incompressible filler) for the minimum size.
        let new_app = fixture.0.join("new-app");
        fs::create_dir_all(new_app.join("web")).unwrap();
        fs::write(new_app.join(APP_EXECUTABLE_NAME), "NEW-EXE").unwrap();
        fs::write(new_app.join("web").join("index.html"), "NEW-WEB").unwrap();
        fs::write(new_app.join("LISEZMOI.txt"), "readme").unwrap();
        let mut filler = Vec::with_capacity(1_100_000);
        let mut state: u32 = 0x1234_5678;
        for _ in 0..1_100_000 {
            state ^= state << 13;
            state ^= state >> 17;
            state ^= state << 5;
            filler.push((state & 0xff) as u8);
        }
        fs::write(new_app.join("web").join("model.bin"), &filler).unwrap();

        let archive = fixture.0.join("release.zip");
        let tar = system32_tool("tar.exe");
        assert!(tar.is_file(), "System32 tar.exe is required on Windows");
        let status = Command::new(&tar)
            .current_dir(&new_app)
            .arg("-a")
            .arg("-c")
            .arg("-f")
            .arg(&archive)
            .args([APP_EXECUTABLE_NAME, "web", "LISEZMOI.txt"])
            .status()
            .unwrap();
        assert!(status.success(), "tar must create the test zip");

        // A stale script at the predictable path must be replaced.
        let stale_script = update_script_path(&temp_root, "3.0.56");
        fs::write(&stale_script, "stale").unwrap();

        let exec_path = app_root.join(APP_EXECUTABLE_NAME);
        let args = vec!["--user-data-dir=C:\\data\\100% test".to_string()];
        let requested_url = std::cell::RefCell::new(String::new());
        let prepared = prepare_install(
            "3.0.56",
            &temp_root,
            &app_root,
            &exec_path,
            &args,
            &|url, destination| {
                *requested_url.borrow_mut() = url.to_string();
                fs::copy(&archive, destination)
                    .map(|_| ())
                    .map_err(|error| error.to_string())
            },
        )
        .unwrap();

        assert_eq!(*requested_url.borrow(), release_download_url("3.0.56"));
        assert_eq!(prepared.script_path, stale_script);
        let script = fs::read_to_string(&prepared.script_path).unwrap();
        assert!(script.contains("start \"\" \"%CSNK_UPDATE_EXE%\" \"--user-data-dir=C:\\data\\100%% test\""));
        assert!(script.is_ascii());
        let env: std::collections::HashMap<&str, PathBuf> = prepared
            .environment
            .iter()
            .map(|(name, value)| (*name, PathBuf::from(value)))
            .collect();
        assert_eq!(
            env[ENV_SOURCE],
            update_temp_directory(&temp_root, "3.0.56").join("extracted")
        );
        assert_eq!(env[ENV_TARGET], app_root);
        assert_eq!(env[ENV_TEMP], update_temp_directory(&temp_root, "3.0.56"));
        assert_eq!(env[ENV_EXECUTABLE], exec_path);
        assert_eq!(env[ENV_LOG], update_log_path(&temp_root, "3.0.56"));
        let extracted_exe = env[ENV_SOURCE].join(APP_EXECUTABLE_NAME);
        assert_eq!(fs::read_to_string(extracted_exe).unwrap(), "NEW-EXE");

        // A too small archive is rejected and leaves no temporary folder behind.
        let small_temp = fixture.0.join("small");
        fs::create_dir_all(&small_temp).unwrap();
        let small_archive = fixture.0.join("small.zip");
        fs::write(&small_archive, b"not a real archive").unwrap();
        let error = prepare_install(
            "3.0.56",
            &small_temp,
            &app_root,
            &exec_path,
            &[],
            &|_, destination| fs::copy(&small_archive, destination).map(|_| ()).map_err(|error| error.to_string()),
        )
        .unwrap_err();
        assert!(error.contains("too small"), "unexpected error: {error}");
        assert!(!update_temp_directory(&small_temp, "3.0.56").exists());
        assert!(!update_script_path(&small_temp, "3.0.56").exists());
    }

    #[cfg(windows)]
    mod http {
        use super::*;
        use std::{
            io::{Read, Write},
            net::TcpListener,
            thread,
        };

        fn serve_once(
            status_line: &'static str,
            content_type: &'static str,
            body: &'static [u8],
        ) -> (u16, thread::JoinHandle<()>) {
            let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
            let port = listener.local_addr().unwrap().port();
            let handle = thread::spawn(move || {
                if let Ok((mut stream, _)) = listener.accept() {
                    let mut buffer = [0u8; 4096];
                    let _ = stream.read(&mut buffer);
                    let headers = format!(
                        "HTTP/1.1 {status_line}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                        body.len()
                    );
                    let _ = stream.write_all(headers.as_bytes());
                    let _ = stream.write_all(body);
                    let _ = stream.flush();
                }
            });
            (port, handle)
        }

        #[test]
        fn fetches_json_and_reports_errors() {
            let body: &'static [u8] = br#"{"tag_name":"3.0.56"}"#;
            let (port, server) = serve_once("200 OK", "application/json", body);
            let url = format!("http://127.0.0.1:{port}/releases/latest");
            assert_eq!(fetch_text(&url, "5").as_deref(), Some(r#"{"tag_name":"3.0.56"}"#));
            server.join().unwrap();

            let (port, server) = serve_once("404 Not Found", "application/json", b"{}");
            let url = format!("http://127.0.0.1:{port}/releases/latest");
            assert_eq!(fetch_text(&url, "5"), None);
            server.join().unwrap();
        }

        #[test]
        fn downloads_a_file_and_reports_http_errors() {
            let fixture = TempFixture::new("download");
            let payload: &'static [u8] = b"PK\x03\x04fake-release-archive";
            let (port, server) = serve_once("200 OK", "application/zip", payload);
            let destination = fixture.0.join("update").join("release.zip");
            let url = format!("http://127.0.0.1:{port}/asset.zip");
            download_file(&url, &destination).unwrap();
            server.join().unwrap();
            assert_eq!(fs::read(&destination).unwrap(), payload);

            let (port, server) = serve_once("404 Not Found", "text/plain", b"Not Found");
            let destination = fixture.0.join("missing.zip");
            let url = format!("http://127.0.0.1:{port}/asset.zip");
            let error = download_file(&url, &destination).unwrap_err();
            server.join().unwrap();
                        assert_eq!(error, "download failed (404)");
            assert!(!destination.exists());
        }
    }

}
