use std::{
    collections::HashMap,
    ffi::{OsStr, OsString},
    fs,
    io::{BufRead, BufReader},
    path::{Path, PathBuf},
    process::{Child, ChildStderr, ChildStdout, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, LazyLock, Mutex,
    },
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};

use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};

use crate::{bridge::channel as channels, diagnostics::log, paths};

const FFMPEG_BINARY: &str = if cfg!(windows) { "ffmpeg.exe" } else { "ffmpeg" };
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

type EmitFn = Box<dyn Fn(&str, Value) + Send + Sync>;

struct RunningJob {
    child: Arc<Mutex<Option<Child>>>,
    cancelled: Arc<AtomicBool>,
    output_key: String,
}

static JOBS: LazyLock<Mutex<HashMap<String, RunningJob>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

#[derive(Default)]
struct ProgressState {
    bytes: Option<u64>,
    time_seconds: Option<f64>,
    speed: Option<String>,
}

impl ProgressState {
    fn apply(&mut self, key: &str, value: &str) {
        match key {
            "total_size" => self.bytes = value.parse::<u64>().ok(),
            "out_time_us" => {
                self.time_seconds = value
                    .parse::<f64>()
                    .ok()
                    .map(|micros| micros.max(0.0) / 1_000_000.0)
            }
            "speed" => {
                if !value.is_empty() && value != "N/A" {
                    self.speed = Some(value.to_string());
                }
            }
            _ => {}
        }
    }
}

fn command_for(program: &Path) -> Command {
    let mut command = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
}

pub fn status() -> Value {
    let download_dir = download_directory();
    match locate_ffmpeg() {
        Ok(path) => json!({
            "available": true,
            "path": path.to_string_lossy(),
            "version": ffmpeg_version(&path),
            "downloadDirectory": download_dir.to_string_lossy()
        }),
        Err(error) => json!({
            "available": false,
            "path": Value::Null,
            "version": Value::Null,
            "downloadDirectory": download_dir.to_string_lossy(),
            "error": error
        }),
    }
}

pub fn start(
    app: &AppHandle,
    id: &str,
    url: &str,
    folder: &str,
    file_name: &str,
) -> Result<Value, String> {
    if !is_valid_job_id(id) {
        return Err("Identifiant de telechargement invalide.".to_string());
    }
    let parsed = tauri::Url::parse(url).map_err(|error| format!("URL de flux invalide: {error}"))?;
    if parsed.scheme() != "https" && parsed.scheme() != "http" {
        return Err("Seules les URL http(s) sont acceptees.".to_string());
    }
    let ffmpeg = locate_ffmpeg()?;
    let directory = download_directory();
    let output = resolve_output_path(&directory, folder, file_name)?;
    let key = output_key(&output);
    if let Some(parent) = output.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("Impossible de creer le dossier de destination: {error}"))?;
    }
    {
        let jobs = JOBS
            .lock()
            .map_err(|_| "Registre des telechargements indisponible.".to_string())?;
        if jobs.contains_key(id) {
            return Err("Un telechargement est deja en cours pour cet identifiant.".to_string());
        }
        if jobs.values().any(|job| job.output_key == key) {
            return Err("Un telechargement est deja en cours vers ce fichier.".to_string());
        }
    }

    let mut command = command_for(&ffmpeg);
    command
        .args(build_args(url, &output))
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = command
        .spawn()
        .map_err(|error| format!("Impossible de lancer ffmpeg: {error}"))?;
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let child = Arc::new(Mutex::new(Some(child)));
    let cancelled = Arc::new(AtomicBool::new(false));
    JOBS.lock()
        .map_err(|_| "Registre des telechargements indisponible.".to_string())?
        .insert(
            id.to_string(),
            RunningJob {
                child: child.clone(),
                cancelled: cancelled.clone(),
                output_key: key,
            },
        );

    let job_id = id.to_string();
    let output_text = output.to_string_lossy().to_string();
    log(&format!(
        "[ffmpeg] demarrage id={job_id} binaire={} sortie={output_text}",
        ffmpeg.display()
    ));

    let app_for_thread = app.clone();
    let emit: EmitFn = Box::new(move |channel, payload| {
        let _ = app_for_thread.emit(channel, payload);
    });
    let _ = start_worker(job_id, output, stdout, stderr, child, cancelled, emit);

    Ok(json!({ "id": id, "outputPath": output_text }))
}

pub fn cancel(id: &str) {
    let handle = JOBS
        .lock()
        .ok()
        .and_then(|jobs| jobs.get(id).map(|job| (job.child.clone(), job.cancelled.clone())));
    let Some((child, cancelled)) = handle else {
        return;
    };
    if request_cancel(&child, &cancelled) {
        log(&format!("[ffmpeg] annulation demandee id={id}"));
    } else {
        log(&format!(
            "[ffmpeg] annulation ignoree id={id} (processus deja termine)"
        ));
    }
}

fn request_cancel(child: &Arc<Mutex<Option<Child>>>, cancelled: &Arc<AtomicBool>) -> bool {
    let Ok(mut guard) = child.lock() else {
        return false;
    };
    let Some(process) = guard.as_mut() else {
        return false;
    };
    if let Ok(Some(_status)) = process.try_wait() {
        return false;
    }
    cancelled.store(true, Ordering::SeqCst);
    let _ = process.kill();
    true
}

fn start_worker(
    job_id: String,
    output: PathBuf,
    stdout: Option<ChildStdout>,
    stderr: Option<ChildStderr>,
    child: Arc<Mutex<Option<Child>>>,
    cancelled: Arc<AtomicBool>,
    emit: EmitFn,
) -> JoinHandle<()> {
    thread::spawn(move || {
        let stderr_tail = Arc::new(Mutex::new(String::new()));
        let stderr_reader = stderr.map(|stderr| {
            let tail = stderr_tail.clone();
            thread::spawn(move || {
                let reader = BufReader::new(stderr);
                for line in reader.lines().map_while(|line| line.ok()) {
                    let trimmed = line.trim();
                    if trimmed.is_empty() {
                        continue;
                    }
                    if let Ok(mut guard) = tail.lock() {
                        if !guard.is_empty() {
                            guard.push('\n');
                        }
                        guard.push_str(trimmed);
                        if guard.len() > 2000 {
                            let cut = guard.len() - 2000;
                            let boundary = guard
                                .char_indices()
                                .find(|(offset, _)| *offset >= cut)
                                .map(|(offset, _)| offset)
                                .unwrap_or(guard.len());
                            guard.drain(..boundary);
                        }
                    }
                }
            })
        });

        if let Some(stdout) = stdout {
            read_progress(stdout, emit.as_ref(), &job_id);
        }
        let status = wait_for_child(&child);
        if let Some(handle) = stderr_reader {
            let _ = handle.join();
        }
        let success = matches!(&status, Some(Ok(code)) if code.success());
        let was_cancelled = cancelled.load(Ordering::SeqCst) && !success;
        let stderr_text = stderr_tail
            .lock()
            .map(|guard| guard.clone())
            .unwrap_or_default();
        let outcome: Result<(), String> = if success {
            Ok(())
        } else if was_cancelled {
            Err(String::new())
        } else {
            match status {
                Some(Ok(code)) => Err(if stderr_text.is_empty() {
                    format!("ffmpeg s'est arrete (code {:?}).", code.code())
                } else {
                    stderr_text
                }),
                Some(Err(error)) => Err(format!("ffmpeg: {error}")),
                None => Err("ffmpeg interrompu.".to_string()),
            }
        };
        if !success {
            let _ = fs::remove_file(&output);
        }
        let error = if success || was_cancelled {
            Value::Null
        } else {
            json!(outcome.err().unwrap_or_default())
        };
        if let Ok(mut jobs) = JOBS.lock() {
            jobs.remove(&job_id);
        }
        let payload = json!({
            "id": job_id.clone(),
            "ok": success,
            "cancelled": was_cancelled,
            "outputPath": output.to_string_lossy().to_string(),
            "error": error
        });
        emit(channels::FFMPEG_COMPLETED, payload);
        log(&format!(
            "[ffmpeg] fin id={job_id} ok={success} annule={was_cancelled} sortie={}",
            output.display()
        ));
    })
}

fn wait_for_child(child: &Arc<Mutex<Option<Child>>>) -> Option<std::io::Result<std::process::ExitStatus>> {
    loop {
        {
            let mut guard = child.lock().ok()?;
            let process = guard.as_mut()?;
            match process.try_wait() {
                Ok(Some(status)) => return Some(Ok(status)),
                Ok(None) => {}
                Err(error) => return Some(Err(error)),
            }
        }
        thread::sleep(Duration::from_millis(50));
    }
}

fn read_progress(stdout: ChildStdout, emit: &(dyn Fn(&str, Value) + Send + Sync), id: &str) {
    let reader = BufReader::new(stdout);
    let mut state = ProgressState::default();
    let mut last_emit: Option<Instant> = None;
    for line in reader.lines().map_while(|line| line.ok()) {
        let trimmed = line.trim();
        let Some((key, value)) = trimmed.split_once('=') else {
            continue;
        };
        state.apply(key.trim(), value.trim());
        if key.trim() != "progress" {
            continue;
        }
        let now = Instant::now();
        let due = last_emit
            .map(|last| now.duration_since(last) >= Duration::from_millis(250))
            .unwrap_or(true)
            || value.trim() == "end";
        if due {
            let payload = json!({
                "id": id,
                "bytes": state.bytes,
                "timeSeconds": state.time_seconds,
                "speed": state.speed
            });
            emit(channels::FFMPEG_PROGRESS, payload);
            last_emit = Some(now);
        }
    }
}

fn is_valid_job_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}

fn ffmpeg_version(path: &Path) -> Option<String> {
    let output = command_for(path).arg("-version").output().ok()?;
    if !output.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&output.stdout);
    text.lines().next().map(|line| line.trim().to_string()).filter(|line| !line.is_empty())
}

fn ffmpeg_candidates(
    env_override: Option<&Path>,
    exe_dir: Option<&Path>,
    workspace: &Path,
    path_var: Option<&OsStr>,
) -> Vec<PathBuf> {
    let mut candidates = Vec::new();
    if let Some(path) = env_override {
        if !path.as_os_str().is_empty() {
            candidates.push(path.to_path_buf());
        }
    }
    if let Some(dir) = exe_dir {
        candidates.push(dir.join(FFMPEG_BINARY));
    }
    candidates.push(workspace.join(".tmp").join("ffmpeg").join(FFMPEG_BINARY));
    if let Some(path_var) = path_var {
        for dir in std::env::split_paths(path_var) {
            if !dir.as_os_str().is_empty() {
                candidates.push(dir.join(FFMPEG_BINARY));
            }
        }
    }
    candidates
}

pub fn locate_ffmpeg() -> Result<PathBuf, String> {
    let env_override = std::env::var_os("CHAINSMOKERNEKO_FFMPEG").map(PathBuf::from);
    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|path| path.parent().map(Path::to_path_buf));
    let path_var = std::env::var_os("PATH");
    let candidates = ffmpeg_candidates(
        env_override.as_deref(),
        exe_dir.as_deref(),
        &paths::workspace_root(),
        path_var.as_deref(),
    );
    for candidate in &candidates {
        if candidate.is_file() {
            return Ok(candidate.clone());
        }
    }
    Err(format!(
        "ffmpeg introuvable : placez {FFMPEG_BINARY} a cote de ChainsmokerNeko-Rust.exe (ou dans .tmp/ffmpeg en developpement)."
    ))
}

fn resolve_download_directory(
    env_override: Option<&Path>,
    userprofile: Option<&Path>,
    home: Option<&Path>,
    profile: &Path,
) -> PathBuf {
    if let Some(path) = env_override {
        if !path.as_os_str().is_empty() {
            return path.to_path_buf();
        }
    }
    if let Some(base) = userprofile.or(home) {
        return base.join("Downloads").join("ChainsmokerNeko");
    }
    profile.join("downloads")
}

pub fn download_directory() -> PathBuf {
    let env_override = std::env::var_os("CHAINSMOKERNEKO_DOWNLOAD_DIR").map(PathBuf::from);
    let userprofile = std::env::var_os("USERPROFILE").map(PathBuf::from);
    let home = std::env::var_os("HOME").map(PathBuf::from);
    resolve_download_directory(
        env_override.as_deref(),
        userprofile.as_deref(),
        home.as_deref(),
        &paths::profile_dir(),
    )
}

fn is_reserved_windows_name(name: &str) -> bool {
    let stem = name
        .split('.')
        .next()
        .unwrap_or("")
        .trim()
        .to_ascii_uppercase();
    if matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL") {
        return true;
    }
    let bytes = stem.as_bytes();
    (stem.starts_with("COM") || stem.starts_with("LPT"))
        && bytes.len() == 4
        && bytes[3].is_ascii_digit()
        && bytes[3] != b'0'
}

fn sanitize_segment(input: &str, fallback: &str) -> String {
    let mut cleaned = String::new();
    for ch in input.chars().filter(|ch| !ch.is_control()) {
        let mapped = match ch {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            _ => ch,
        };
        if mapped == '.' && cleaned.ends_with('.') {
            continue;
        }
        cleaned.push(mapped);
    }
    let mut cleaned: String = cleaned
        .trim()
        .trim_matches('.')
        .trim()
        .chars()
        .take(80)
        .collect();
    while cleaned.ends_with('.') || cleaned.ends_with(' ') {
        cleaned.pop();
    }
    while cleaned.starts_with('.') || cleaned.starts_with(' ') {
        cleaned.remove(0);
    }
    if cleaned.is_empty() {
        return fallback.to_string();
    }
    if is_reserved_windows_name(&cleaned) {
        cleaned.insert(0, '_');
    }
    cleaned
}

pub fn sanitize_file_name(input: &str) -> Result<String, String> {
    let mut cleaned = sanitize_segment(input, "video");
    if !cleaned.to_ascii_lowercase().ends_with(".mp4") {
        cleaned.push_str(".mp4");
    }
    Ok(cleaned)
}

pub fn resolve_output_path(root: &Path, folder: &str, file_name: &str) -> Result<PathBuf, String> {
    let mut path = root.to_path_buf();
    let segments: Vec<&str> = folder
        .split(|ch| ch == '/' || ch == '\\')
        .map(|segment| segment.trim())
        .filter(|segment| !segment.is_empty() && *segment != "." && *segment != "..")
        .collect();
    if segments.len() > 6 {
        return Err("Dossier de destination trop profond.".to_string());
    }
    for segment in segments {
        let cleaned = sanitize_segment(segment, "_");
        if cleaned != "_" {
            path.push(cleaned);
        }
    }
    path.push(sanitize_file_name(file_name)?);
    Ok(path)
}

fn output_key(path: &Path) -> String {
    let text = path.to_string_lossy().to_string();
    if cfg!(windows) {
        text.to_lowercase()
    } else {
        text
    }
}

fn build_args(url: &str, output: &Path) -> Vec<OsString> {
    vec![
        "-hide_banner".into(),
        "-loglevel".into(),
        "error".into(),
        "-nostdin".into(),
        "-y".into(),
        "-progress".into(),
        "pipe:1".into(),
        "-nostats".into(),
        "-i".into(),
        url.into(),
        "-c".into(),
        "copy".into(),
        output.as_os_str().to_os_string(),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{bridge::channel as channels, paths};

    fn local_ffmpeg() -> Option<PathBuf> {
        let path = paths::workspace_root().join(".tmp").join("ffmpeg").join(FFMPEG_BINARY);
        path.is_file().then_some(path)
    }

    #[test]
    fn locates_candidates_in_expected_order() {
        let candidates = ffmpeg_candidates(
            Some(Path::new("/env/ffmpeg.exe")),
            Some(Path::new("/app")),
            Path::new("/workspace"),
            Some(OsStr::new("/usr/bin:/bin")),
        );
        assert_eq!(candidates[0], PathBuf::from("/env/ffmpeg.exe"));
        assert_eq!(candidates[1], Path::new("/app").join(FFMPEG_BINARY));
        assert_eq!(
            candidates[2],
            Path::new("/workspace")
                .join(".tmp")
                .join("ffmpeg")
                .join(FFMPEG_BINARY)
        );
    }

    #[test]
    fn download_directory_prefers_override_then_downloads_then_profile() {
        assert_eq!(
            resolve_download_directory(
                Some(Path::new("/custom/dl")),
                Some(Path::new("/home/user")),
                None,
                Path::new("/profile"),
            ),
            PathBuf::from("/custom/dl")
        );
        assert_eq!(
            resolve_download_directory(
                None,
                Some(Path::new("/home/user")),
                None,
                Path::new("/profile"),
            ),
            Path::new("/home/user").join("Downloads").join("ChainsmokerNeko")
        );
        assert_eq!(
            resolve_download_directory(None, None, None, Path::new("/profile")),
            Path::new("/profile").join("downloads")
        );
    }

    #[test]
    fn sanitizes_dangerous_file_names() {
        let cleaned = sanitize_file_name("../../evil:name?.mp4").unwrap();
        assert!(!cleaned.contains('/') && !cleaned.contains('\\'));
        assert!(!cleaned.contains(".."));
        assert!(cleaned.ends_with(".mp4"));
        assert_eq!(sanitize_file_name("CON.mp4").unwrap(), "_CON.mp4");
        assert_eq!(sanitize_file_name("..").unwrap(), "video.mp4");
        assert_eq!(sanitize_file_name("episode").unwrap(), "episode.mp4");
    }

    #[test]
    fn resolves_output_path_inside_root_even_with_traversal() {
        let root = Path::new("/downloads/ChainsmokerNeko");
        let output = resolve_output_path(root, "FRAnime/../../Windows/Boruto: Next", "S01E01 - VF - filemoon.mp4").unwrap();
        assert!(output.starts_with(root));
        assert_eq!(output.components().count(), root.components().count() + 4);
        let text = output.to_string_lossy();
        assert!(text.contains("FRAnime"));
        assert!(text.contains("Windows"));
        assert!(text.contains("Boruto_ Next"));
        assert!(!text.contains(".."));
        assert!(text.ends_with("S01E01 - VF - filemoon.mp4"));
    }

    #[test]
    fn rejects_excessive_folder_depth() {
        assert!(resolve_output_path(Path::new("/root"), "a/b/c/d/e/f/g", "video.mp4").is_err());
    }

    #[test]
    fn validates_job_ids() {
        assert!(is_valid_job_id("fr-123_abc"));
        assert!(!is_valid_job_id(""));
        assert!(!is_valid_job_id("with space"));
        assert!(!is_valid_job_id("a/b"));
        assert!(!is_valid_job_id(&"a".repeat(65)));
    }

    #[test]
    fn builds_copy_ffmpeg_arguments() {
        let args = build_args("https://example.test/video.mp4", Path::new("/out/video.mp4"));
        let text: Vec<String> = args
            .iter()
            .map(|value| value.to_string_lossy().to_string())
            .collect();
        assert!(text.contains(&"-progress".to_string()));
        assert!(text.contains(&"pipe:1".to_string()));
        assert!(text.contains(&"-c".to_string()));
        assert!(text.contains(&"copy".to_string()));
        assert_eq!(text[text.iter().position(|value| value == "-i").unwrap() + 1], "https://example.test/video.mp4");
        assert_eq!(text.last().unwrap(), "/out/video.mp4");
    }

    #[test]
    fn parses_ffmpeg_progress_updates() {
        let mut state = ProgressState::default();
        state.apply("total_size", "N/A");
        assert_eq!(state.bytes, None);
        state.apply("out_time_us", "-80000");
        assert_eq!(state.time_seconds, Some(0.0));
        state.apply("total_size", "36788");
        state.apply("out_time_us", "4880000");
        state.apply("speed", " 522x");
        assert_eq!(state.bytes, Some(36788));
        assert_eq!(state.time_seconds, Some(4.88));
        assert_eq!(state.speed.as_deref(), Some(" 522x"));
    }

    #[test]
    fn output_keys_are_case_insensitive_on_windows() {
        let left = output_key(Path::new("C:/Out/Video.MP4"));
        let right = output_key(Path::new("c:/out/video.mp4"));
        if cfg!(windows) {
            assert_eq!(left, right);
        } else {
            assert_ne!(left, right);
        }
    }

    #[test]
    fn copies_a_local_clip_with_real_ffmpeg() {
        let Some(ffmpeg) = local_ffmpeg() else {
            return;
        };
        let dir = paths::workspace_root()
            .join(".tmp")
            .join(format!("ffmpeg-copy-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let result = (|| -> Result<(), String> {
            let source = dir.join("source.mp4");
            let generated = command_for(&ffmpeg)
                .args([
                    "-hide_banner",
                    "-loglevel",
                    "error",
                    "-y",
                    "-f",
                    "lavfi",
                    "-i",
                    "testsrc=duration=1:size=64x64:rate=5",
                    "-c:v",
                    "mpeg4",
                ])
                .arg(&source)
                .status()
                .map_err(|error| error.to_string())?;
            if !generated.success() || !source.is_file() {
                return Err("generation du clip impossible".to_string());
            }
            let output = dir.join("copie.mp4");
            let url = source.to_string_lossy().to_string();
            let mut command = command_for(&ffmpeg);
            command
                .args(build_args(&url, &output))
                .stdin(Stdio::null())
                .stdout(Stdio::piped())
                .stderr(Stdio::piped());
            let mut child = command.spawn().map_err(|error| error.to_string())?;
            let stdout = child.stdout.take();
            let stderr = child.stderr.take();
            let child = Arc::new(Mutex::new(Some(child)));
            let cancelled = Arc::new(AtomicBool::new(false));
            let events: Arc<Mutex<Vec<(String, Value)>>> = Arc::new(Mutex::new(Vec::new()));
            let sink = events.clone();
            let emit: EmitFn = Box::new(move |channel, payload| {
                if let Ok(mut guard) = sink.lock() {
                    guard.push((channel.to_string(), payload));
                }
            });
            let handle = start_worker(
                "test-copy".to_string(),
                output.clone(),
                stdout,
                stderr,
                child,
                cancelled,
                emit,
            );
            handle.join().map_err(|_| "thread ffmpeg panique".to_string())?;
            let guard = events.lock().map_err(|_| "evenements indisponibles".to_string())?;
            if !output.is_file() || fs::metadata(&output).map(|meta| meta.len()).unwrap_or(0) == 0 {
                return Err(format!("fichier de sortie absent ou vide: {guard:?}"));
            }
            if !guard
                .iter()
                .any(|(channel, _payload)| channel.as_str() == channels::FFMPEG_PROGRESS)
            {
                return Err("aucune progression emise".to_string());
            }
            let completed = guard.iter().any(|(channel, payload)| {
                channel.as_str() == channels::FFMPEG_COMPLETED
                    && payload["ok"].as_bool() == Some(true)
                    && payload["cancelled"].as_bool() == Some(false)
                    && payload["error"].is_null()
            });
            if !completed {
                return Err(format!("evenement de fin absent: {guard:?}"));
            }
            Ok(())
        })();
        let _ = fs::remove_dir_all(&dir);
        if let Err(error) = result {
            panic!("ffmpeg reel: {error}");
        }
    }

    #[test]
    fn cancels_a_running_real_ffmpeg_job_and_removes_output() {
        let Some(ffmpeg) = local_ffmpeg() else {
            return;
        };
        let dir = paths::workspace_root()
            .join(".tmp")
            .join(format!("ffmpeg-cancel-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let output = dir.join("long.mp4");
        let result = (|| -> Result<(), String> {
            let mut command = command_for(&ffmpeg);
            command
                .args([
                    "-hide_banner",
                    "-loglevel",
                    "error",
                    "-nostdin",
                    "-y",
                    "-progress",
                    "pipe:1",
                    "-nostats",
                    "-re",
                    "-f",
                    "lavfi",
                    "-i",
                    "testsrc=duration=20:size=160x120:rate=10",
                    "-c:v",
                    "mpeg4",
                ])
                .arg(&output)
                .stdin(Stdio::null())
                .stdout(Stdio::piped())
                .stderr(Stdio::piped());
            let mut child = command.spawn().map_err(|error| error.to_string())?;
            let stdout = child.stdout.take();
            let stderr = child.stderr.take();
            let child = Arc::new(Mutex::new(Some(child)));
            let cancelled = Arc::new(AtomicBool::new(false));
            let events: Arc<Mutex<Vec<(String, Value)>>> = Arc::new(Mutex::new(Vec::new()));
            let progress_seen = Arc::new(AtomicBool::new(false));
            let sink = events.clone();
            let seen = progress_seen.clone();
            let emit: EmitFn = Box::new(move |channel, payload| {
                if channel == channels::FFMPEG_PROGRESS {
                    seen.store(true, Ordering::SeqCst);
                }
                if let Ok(mut guard) = sink.lock() {
                    guard.push((channel.to_string(), payload));
                }
            });
            let handle = start_worker(
                "test-cancel".to_string(),
                output.clone(),
                stdout,
                stderr,
                child.clone(),
                cancelled.clone(),
                emit,
            );
            let started = Instant::now();
            while (!progress_seen.load(Ordering::SeqCst) || !output.exists())
                && started.elapsed() < Duration::from_secs(10)
            {
                thread::sleep(Duration::from_millis(20));
            }
            if !progress_seen.load(Ordering::SeqCst) || !output.exists() {
                let _ = request_cancel(&child, &cancelled);
                let _ = handle.join();
                return Err("ffmpeg n'a pas demarre la copie a temps".to_string());
            }
            if !request_cancel(&child, &cancelled) {
                let _ = handle.join();
                return Err("annulation refusee".to_string());
            }
            handle.join().map_err(|_| "thread ffmpeg panique".to_string())?;
            if output.exists() {
                return Err("fichier partiel conserve apres annulation".to_string());
            }
            let guard = events.lock().map_err(|_| "evenements indisponibles".to_string())?;
            let completed = guard
                .iter()
                .find(|(channel, _payload)| channel.as_str() == channels::FFMPEG_COMPLETED)
                .ok_or_else(|| "evenement de fin absent".to_string())?;
            if completed.1["ok"].as_bool() != Some(false)
                || completed.1["cancelled"].as_bool() != Some(true)
            {
                return Err(format!("resultat inattendu: {}", completed.1));
            }
            Ok(())
        })();
        let _ = fs::remove_dir_all(&dir);
        if let Err(error) = result {
            panic!("annulation ffmpeg: {error}");
        }
    }
}
