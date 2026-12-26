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
    requested_key: String,
    output_key: String,
    partial: PathBuf,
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
    let requested = resolve_output_path(&directory, folder, file_name)?;
    let requested_key = output_key(&requested);
    if let Some(parent) = requested.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("Impossible de creer le dossier de destination: {error}"))?;
    }

    let (output, partial, stdout, stderr, child, cancelled) = {
        let mut jobs = JOBS
            .lock()
            .map_err(|_| "Registre des telechargements indisponible.".to_string())?;
        if jobs.contains_key(id) {
            return Err("Un telechargement est deja en cours pour cet identifiant.".to_string());
        }
        if jobs
            .values()
            .any(|job| job.requested_key == requested_key)
        {
            return Err("Un telechargement est deja en cours vers ce fichier.".to_string());
        }
        let (output, partial) = {
            let taken = |key: &str| {
                jobs.values()
                    .any(|job| job.requested_key == key || job.output_key == key)
            };
            let output = choose_available_output_path(&requested, &taken)?;
            let partial = choose_available_output_path(&partial_output_path(&output, id), &taken)?;
            (output, partial)
        };
        let mut command = command_for(&ffmpeg);
        command
            .args(build_args(url, &partial))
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
        jobs.insert(
            id.to_string(),
            RunningJob {
                child: child.clone(),
                cancelled: cancelled.clone(),
                requested_key,
                output_key: output_key(&output),
                partial: partial.clone(),
            },
        );
        (output, partial, stdout, stderr, child, cancelled)
    };

    let job_id = id.to_string();
    let output_text = output.to_string_lossy().to_string();
    if output != requested {
        log(&format!(
            "[ffmpeg] fichier existant conserve, sortie renommee: {output_text}"
        ));
    }
    log(&format!(
        "[ffmpeg] demarrage id={job_id} binaire={} sortie={output_text}",
        ffmpeg.display()
    ));

    let app_for_thread = app.clone();
    let emit: EmitFn = Box::new(move |channel, payload| {
        let _ = app_for_thread.emit(channel, payload);
    });
    let _ = start_worker(
        job_id,
        output,
        partial,
        stdout,
        stderr,
        child,
        cancelled,
        emit,
        paths::profile_dir(),
    );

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

/// Stops every running download and removes its partial file, so quitting the
/// application leaves no ffmpeg process or temporary file behind.
pub fn shutdown() {
    let jobs: Vec<(String, RunningJob)> = JOBS
        .lock()
        .map(|mut jobs| jobs.drain().collect())
        .unwrap_or_default();
    for (id, job) in jobs {
        let _ = request_cancel(&job.child, &job.cancelled);
        let process = job
            .child
            .lock()
            .ok()
            .and_then(|mut guard| guard.take());
        if let Some(mut process) = process {
            let _ = process.wait();
        }
        let _ = fs::remove_file(&job.partial);
        log(&format!("[ffmpeg] arret force id={id}"));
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
    partial: PathBuf,
    stdout: Option<ChildStdout>,
    stderr: Option<ChildStderr>,
    child: Arc<Mutex<Option<Child>>>,
    cancelled: Arc<AtomicBool>,
    emit: EmitFn,
    library_profile: PathBuf,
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
        let process_success = matches!(&status, Some(Ok(code)) if code.success());
        let was_cancelled = cancelled.load(Ordering::SeqCst) && !process_success;
        let stderr_text = stderr_tail
            .lock()
            .map(|guard| guard.clone())
            .unwrap_or_default();
        let mut final_output = output;
        let mut publish_error: Option<String> = None;
        if process_success {
            match publish_partial_output(&partial, &final_output) {
                Ok(path) => final_output = path,
                Err(error) => publish_error = Some(error),
            }
        }
        let success = process_success && publish_error.is_none();
        if success {
            remember_media_file(&library_profile, &final_output);
        }
        let retryable = !success
            && !was_cancelled
            && publish_error.is_none()
            && failure_allows_retry(&stderr_text);
        let outcome: Result<(), String> = if success {
            Ok(())
        } else if was_cancelled {
            Err(String::new())
        } else if let Some(error) = publish_error {
            Err(error)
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
            let _ = fs::remove_file(&partial);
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
            "outputPath": final_output.to_string_lossy().to_string(),
            "error": error,
            "retryable": retryable
        });
        emit(channels::FFMPEG_COMPLETED, payload);
        log(&format!(
            "[ffmpeg] fin id={job_id} ok={success} annule={was_cancelled} sortie={}",
            final_output.display()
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
    saved: Option<&Path>,
    env_override: Option<&Path>,
    userprofile: Option<&Path>,
    home: Option<&Path>,
    profile: &Path,
) -> PathBuf {
    if let Some(path) = saved {
        if !path.as_os_str().is_empty() {
            return path.to_path_buf();
        }
    }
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

fn download_folder_config_path(profile: &Path) -> PathBuf {
    profile.join("download-folder.txt")
}

fn read_saved_download_directory(profile: &Path) -> Option<PathBuf> {
    let text = fs::read_to_string(download_folder_config_path(profile)).ok()?;
    let line = text.trim();
    if line.is_empty() || line.contains('\n') || line.contains('\r') {
        return None;
    }
    let path = PathBuf::from(line);
    path.is_absolute().then_some(path)
}

pub fn save_download_directory(profile: &Path, directory: &Path) -> Result<(), String> {
    let text = directory.to_string_lossy().to_string();
    if !directory.is_absolute() || text.trim().is_empty() || text.contains(['\r', '\n']) {
        return Err("Dossier de destination invalide.".to_string());
    }
    fs::create_dir_all(directory)
        .map_err(|error| format!("Impossible de creer le dossier de destination: {error}"))?;
    fs::create_dir_all(profile)
        .map_err(|error| format!("Impossible d'enregistrer le dossier de destination: {error}"))?;
    fs::write(download_folder_config_path(profile), text.as_bytes())
        .map_err(|error| format!("Impossible d'enregistrer le dossier de destination: {error}"))
}

pub fn download_directory() -> PathBuf {
    let env_override = std::env::var_os("CHAINSMOKERNEKO_DOWNLOAD_DIR").map(PathBuf::from);
    let userprofile = std::env::var_os("USERPROFILE").map(PathBuf::from);
    let home = std::env::var_os("HOME").map(PathBuf::from);
    let profile = paths::profile_dir();
    let saved = read_saved_download_directory(&profile);
    resolve_download_directory(
        saved.as_deref(),
        env_override.as_deref(),
        userprofile.as_deref(),
        home.as_deref(),
        &profile,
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

pub fn resolve_folder_path(root: &Path, folder: &str) -> Result<PathBuf, String> {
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
    Ok(path)
}

pub fn resolve_output_path(root: &Path, folder: &str, file_name: &str) -> Result<PathBuf, String> {
    let mut path = resolve_folder_path(root, folder)?;
    path.push(sanitize_file_name(file_name)?);
    Ok(path)
}

fn resolve_open_folder(profile: &Path, root: &Path, folder: &str) -> Result<PathBuf, String> {
    let requested = folder.trim();
    if !Path::new(requested).is_absolute() {
        return resolve_folder_path(root, folder);
    }
    let canonical = fs::canonicalize(requested)
        .map_err(|error| format!("Dossier introuvable: {error}"))?;
    if !canonical.is_dir() {
        return Err("Le chemin demande n'est pas un dossier.".to_string());
    }
    if let Ok(canonical_root) = fs::canonicalize(root) {
        if canonical.starts_with(&canonical_root) {
            return Ok(PathBuf::from(requested));
        }
    }
    let known = read_media_library(profile).iter().any(|entry| {
        entry
            .parent()
            .and_then(|parent| fs::canonicalize(parent).ok())
            .map(|parent| parent == canonical)
            .unwrap_or(false)
    });
    if known {
        return Ok(PathBuf::from(requested));
    }
    Err("Dossier hors du dossier de destination.".to_string())
}

pub fn open_folder(folder: &str) -> Result<(), String> {
    let directory = download_directory();
    let path = resolve_open_folder(&paths::profile_dir(), &directory, folder)?;
    fs::create_dir_all(&path)
        .map_err(|error| format!("Impossible de creer le dossier de destination: {error}"))?;
    log(&format!("[ffmpeg] ouverture dossier {}", path.display()));
    #[cfg(windows)]
    {
        let mut command = command_for(Path::new("explorer.exe"));
        command
            .arg(&path)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        command
            .spawn()
            .map_err(|error| format!("Impossible d'ouvrir le dossier: {error}"))?;
    }
    Ok(())
}

static MEDIA_LIBRARY_LOCK: LazyLock<Mutex<()>> = LazyLock::new(|| Mutex::new(()));

fn media_library_path(profile: &Path) -> PathBuf {
    profile.join("media-library.txt")
}

fn read_media_library(profile: &Path) -> Vec<PathBuf> {
    let _guard = MEDIA_LIBRARY_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    read_media_library_unlocked(profile)
}

fn read_media_library_unlocked(profile: &Path) -> Vec<PathBuf> {
    fs::read_to_string(media_library_path(profile))
        .map(|text| {
            text.lines()
                .map(str::trim)
                .filter(|line| !line.is_empty())
                .map(PathBuf::from)
                .collect()
        })
        .unwrap_or_default()
}

fn write_media_library(profile: &Path, entries: &[PathBuf]) {
    if fs::create_dir_all(profile).is_err() {
        return;
    }
    let mut body = entries
        .iter()
        .map(|entry| entry.to_string_lossy().to_string())
        .collect::<Vec<_>>()
        .join("\n");
    body.push('\n');
    let target = media_library_path(profile);
    let temporary = profile.join("media-library.txt.tmp");
    if fs::write(&temporary, body.as_bytes()).is_ok() && fs::rename(&temporary, &target).is_ok() {
        return;
    }
    let _ = fs::remove_file(&temporary);
    let _ = fs::write(target, body.as_bytes());
}

fn remember_media_file(profile: &Path, path: &Path) {
    let _guard = MEDIA_LIBRARY_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let key = output_key(path);
    let mut entries = read_media_library_unlocked(profile);
    if entries.iter().any(|entry| output_key(entry) == key) {
        return;
    }
    entries.push(path.to_path_buf());
    write_media_library(profile, &entries);
}

const QUEUE_FILE_NAME: &str = "franime-queue.json";
const QUEUE_MAX_BYTES: usize = 1024 * 1024;

fn queue_file_path(profile: &Path) -> PathBuf {
    profile.join(QUEUE_FILE_NAME)
}

/// Reads the FRAnime download queue saved in the profile. Missing, empty, oversized or
/// corrupted files are reported as no saved queue so the application starts clean.
pub fn read_queue(profile: &Path) -> Option<String> {
    let text = fs::read_to_string(queue_file_path(profile)).ok()?;
    let trimmed = text.trim();
    if trimmed.is_empty() || trimmed.len() > QUEUE_MAX_BYTES {
        return None;
    }
    serde_json::from_str::<Value>(trimmed).ok()?;
    Some(text)
}

/// Replaces the FRAnime download queue saved in the profile with a JSON object payload.
pub fn write_queue(profile: &Path, data: &str) -> Result<(), String> {
    if data.len() > QUEUE_MAX_BYTES {
        return Err("File de telechargement trop volumineuse.".to_string());
    }
    let value: Value = serde_json::from_str(data)
        .map_err(|_| "File de telechargement invalide.".to_string())?;
    if !value.is_object() {
        return Err("File de telechargement invalide.".to_string());
    }
    fs::create_dir_all(profile)
        .map_err(|error| format!("Impossible d'enregistrer la file de telechargement: {error}"))?;
    let target = queue_file_path(profile);
    let temporary = profile.join(format!("{QUEUE_FILE_NAME}.tmp"));
    if fs::write(&temporary, data.as_bytes()).is_ok() && fs::rename(&temporary, &target).is_ok() {
        return Ok(());
    }
    let _ = fs::remove_file(&temporary);
    fs::write(&target, data.as_bytes())
        .map_err(|error| format!("Impossible d'enregistrer la file de telechargement: {error}"))
}

pub fn load_queue() -> Option<String> {
    read_queue(&paths::profile_dir())
}

pub fn save_queue(data: &str) -> Result<(), String> {
    write_queue(&paths::profile_dir(), data)
}

fn is_mp4_path(path: &Path) -> bool {
    path.extension()
        .and_then(|extension| extension.to_str())
        .map(|extension| extension.eq_ignore_ascii_case("mp4"))
        .unwrap_or(false)
}

fn media_folder_in(download_root: &Path) -> Option<PathBuf> {
    let folder = download_root.join("FRAnime");
    fs::canonicalize(folder).ok().filter(|path| path.is_dir())
}

fn is_mp4_file(path: &Path) -> bool {
    is_mp4_path(path)
        && fs::metadata(path)
            .map(|meta| meta.is_file())
            .unwrap_or(false)
}

fn is_playable_media_in(profile: &Path, download_root: &Path, candidate: &Path) -> bool {
    if !candidate.is_absolute() {
        return false;
    }
    let Ok(canonical) = fs::canonicalize(candidate) else {
        return false;
    };
    if !is_mp4_file(&canonical) {
        return false;
    }
    if let Some(folder) = media_folder_in(download_root) {
        if canonical.starts_with(&folder) && canonical != folder {
            return true;
        }
    }
    read_media_library(profile).iter().any(|entry| {
        entry.is_absolute()
            && fs::symlink_metadata(entry)
                .map(|meta| !meta.file_type().is_symlink() && meta.is_file())
                .unwrap_or(false)
            && fs::canonicalize(entry)
                .map(|known| known == canonical)
                .unwrap_or(false)
    })
}

fn collect_mp4_files(directory: &Path, depth: usize, out: &mut Vec<PathBuf>) {
    if depth > 4 {
        return;
    }
    let Ok(entries) = fs::read_dir(directory) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(metadata) = fs::symlink_metadata(&path) else {
            continue;
        };
        if metadata.file_type().is_symlink() {
            continue;
        }
        if metadata.is_dir() {
            collect_mp4_files(&path, depth + 1, out);
        } else if metadata.is_file() && is_mp4_path(&path) {
            out.push(path);
        }
    }
}

fn list_media_files_in(profile: &Path, download_root: &Path) -> Vec<PathBuf> {
    let mut files: Vec<PathBuf> = Vec::new();
    let mut seen: std::collections::HashSet<String> = std::collections::HashSet::new();
    let folder = download_root.join("FRAnime");
    if folder.is_dir() {
        let mut found = Vec::new();
        collect_mp4_files(&folder, 0, &mut found);
        for path in found {
            let Ok(canonical) = fs::canonicalize(&path) else {
                continue;
            };
            if is_mp4_file(&canonical) && seen.insert(output_key(&canonical)) {
                files.push(path);
            }
        }
    }
    for entry in read_media_library(profile) {
        if !entry.is_absolute() {
            continue;
        }
        let Ok(canonical) = fs::canonicalize(&entry) else {
            continue;
        };
        if is_mp4_file(&canonical) && seen.insert(output_key(&canonical)) {
            files.push(entry);
        }
    }
    files.sort_by(|left, right| {
        let modified = |path: &Path| fs::metadata(path).and_then(|meta| meta.modified()).ok();
        modified(right)
            .cmp(&modified(left))
            .then_with(|| output_key(left).cmp(&output_key(right)))
    });
    files
}

pub fn list_media_files() -> Value {
    let profile = paths::profile_dir();
    let root = download_directory();
    let files: Vec<Value> = list_media_files_in(&profile, &root)
        .into_iter()
        .filter_map(|path| {
            let metadata = fs::metadata(&path).ok()?;
            let name = path
                .file_name()
                .map(|value| value.to_string_lossy().to_string())
                .unwrap_or_default();
            let folder = path
                .parent()
                .map(|value| value.to_string_lossy().to_string())
                .unwrap_or_default();
            Some(json!({
                "path": path.to_string_lossy(),
                "name": name,
                "size": metadata.len(),
                "folder": folder
            }))
        })
        .collect();
    json!({ "files": files })
}

pub fn is_playable_media(candidate: &Path) -> bool {
    is_playable_media_in(&paths::profile_dir(), &download_directory(), candidate)
}

#[cfg(windows)]
fn pick_folder(owner: Option<isize>, initial: &Path) -> Result<Option<PathBuf>, String> {
    use std::os::windows::ffi::OsStrExt;
    use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};

    let wide_initial: Vec<u16> = initial
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    unsafe {
        let initialized = CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok();
        let picked = show_folder_dialog(owner, &wide_initial);
        if initialized {
            CoUninitialize();
        }
        picked
    }
}

#[cfg(windows)]
fn show_folder_dialog(
    owner: Option<isize>,
    wide_initial: &[u16],
) -> Result<Option<PathBuf>, String> {
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::Com::{CoCreateInstance, CoTaskMemFree, IBindCtx, CLSCTX_ALL};
    use windows::Win32::UI::Shell::{
        FileOpenDialog, IFileOpenDialog, IShellItem, SHCreateItemFromParsingName,
        FOS_FORCEFILESYSTEM, FOS_PATHMUSTEXIST, FOS_PICKFOLDERS, SIGDN_FILESYSPATH,
    };

    const CANCELLED_HRESULT: i32 = 0x8007_04C7u32 as i32;
    unsafe {
        let dialog: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_ALL)
            .map_err(|error| format!("Impossible d'ouvrir le selecteur de dossier: {error}"))?;
        let options = dialog
            .GetOptions()
            .map_err(|error| format!("Options du selecteur illisibles: {error}"))?;
        dialog
            .SetOptions(options | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST)
            .map_err(|error| format!("Options du selecteur refusees: {error}"))?;
        if let Ok(folder) = SHCreateItemFromParsingName::<PCWSTR, Option<&IBindCtx>, IShellItem>(
            PCWSTR(wide_initial.as_ptr()),
            None,
        ) {
            let _ = dialog.SetFolder(&folder);
        }
        let owner_hwnd = owner.map(|raw| HWND(raw as *mut core::ffi::c_void));
        match dialog.Show(owner_hwnd) {
            Ok(()) => {
                let item = dialog
                    .GetResult()
                    .map_err(|error| format!("Dossier choisi illisible: {error}"))?;
                let name = item
                    .GetDisplayName(SIGDN_FILESYSPATH)
                    .map_err(|error| format!("Chemin du dossier illisible: {error}"))?;
                if name.is_null() {
                    return Err("Chemin du dossier vide.".to_string());
                }
                let text = name
                    .to_string()
                    .map_err(|error| format!("Chemin du dossier invalide: {error}"))?;
                CoTaskMemFree(Some(name.0 as *const core::ffi::c_void));
                Ok(Some(PathBuf::from(text)))
            }
            Err(error) if error.code().0 == CANCELLED_HRESULT => Ok(None),
            Err(error) => Err(format!("Erreur du selecteur de dossier: {error}")),
        }
    }
}

#[cfg(not(windows))]
fn pick_folder(_owner: Option<isize>, _initial: &Path) -> Result<Option<PathBuf>, String> {
    Err("Le choix du dossier de destination n'est disponible que sous Windows.".to_string())
}

pub fn choose_folder(owner: Option<isize>) -> Result<Value, String> {
    let profile = paths::profile_dir();
    let current = download_directory();
    match pick_folder(owner, &current)? {
        Some(folder) => {
            save_download_directory(&profile, &folder)?;
            log(&format!(
                "[ffmpeg] dossier de destination choisi {}",
                folder.display()
            ));
            Ok(json!({
                "cancelled": false,
                "downloadDirectory": folder.to_string_lossy()
            }))
        }
        None => {
            log("[ffmpeg] choix du dossier de destination annule");
            Ok(json!({
                "cancelled": true,
                "downloadDirectory": current.to_string_lossy()
            }))
        }
    }
}

fn output_key(path: &Path) -> String {
    let text = path.to_string_lossy().to_string();
    if cfg!(windows) {
        text.to_lowercase()
    } else {
        text
    }
}

fn choose_available_output_path(
    requested: &Path,
    is_taken: &dyn Fn(&str) -> bool,
) -> Result<PathBuf, String> {
    let is_free = |path: &Path| !path.exists() && !is_taken(&output_key(path));
    if is_free(requested) {
        return Ok(requested.to_path_buf());
    }
    let parent = requested.parent().unwrap_or(Path::new(""));
    let stem = requested
        .file_stem()
        .and_then(|value| value.to_str())
        .filter(|value| !value.is_empty())
        .unwrap_or("video");
    let extension = requested
        .extension()
        .and_then(|value| value.to_str())
        .filter(|value| !value.is_empty())
        .unwrap_or("mp4");
    for index in 1..=999 {
        let candidate = parent.join(format!("{stem} ({index}).{extension}"));
        if is_free(&candidate) {
            return Ok(candidate);
        }
    }
    Err("Aucun nom de fichier disponible pour ce telechargement.".to_string())
}

fn partial_output_path(output: &Path, job_id: &str) -> PathBuf {
    let parent = output.parent().unwrap_or(Path::new(""));
    let stem = output
        .file_stem()
        .and_then(|value| value.to_str())
        .filter(|value| !value.is_empty())
        .unwrap_or("video");
    let extension = output
        .extension()
        .and_then(|value| value.to_str())
        .filter(|value| !value.is_empty())
        .unwrap_or("mp4");
    parent.join(format!(".{stem}.{job_id}.part.{extension}"))
}

/// Moves a file without ever replacing an existing destination. On Windows
/// MoveFileExW is called without MOVEFILE_REPLACE_EXISTING, so an existing
/// file makes the move fail atomically instead of being overwritten.
fn rename_no_replace(from: &Path, to: &Path) -> std::io::Result<()> {
    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        use windows::core::PCWSTR;
        use windows::Win32::Storage::FileSystem::{MoveFileExW, MOVE_FILE_FLAGS};
        fn wide(path: &Path) -> Vec<u16> {
            path.as_os_str().encode_wide().chain(std::iter::once(0)).collect()
        }
        let source = wide(from);
        let target = wide(to);
        let result = unsafe {
            MoveFileExW(
                PCWSTR(source.as_ptr()),
                PCWSTR(target.as_ptr()),
                MOVE_FILE_FLAGS(0),
            )
        };
        result.map_err(|error| {
            let code = (error.code().0 & 0xFFFF) as i32;
            std::io::Error::from_raw_os_error(code)
        })
    }
    #[cfg(not(windows))]
    {
        fs::hard_link(from, to)?;
        fs::remove_file(from)
    }
}

fn publish_partial_output(partial: &Path, requested: &Path) -> Result<PathBuf, String> {
    publish_partial_output_with(partial, requested, rename_no_replace)
}

fn publish_partial_output_with<F>(partial: &Path, requested: &Path, move_file: F) -> Result<PathBuf, String>
where
    F: Fn(&Path, &Path) -> std::io::Result<()>,
{
    let none = |_key: &str| false;
    for _ in 0..1000 {
        let destination = choose_available_output_path(requested, &none)?;
        match move_file(partial, &destination) {
            Ok(()) => return Ok(destination),
            Err(error)
                if error.kind() == std::io::ErrorKind::AlreadyExists || destination.exists() =>
            {
                continue;
            }
            Err(error) => {
                return Err(format!(
                    "Impossible de finaliser le fichier de sortie: {error}"
                ));
            }
        }
    }
    Err("Aucun nom de fichier disponible pour ce telechargement.".to_string())
}

fn failure_allows_retry(stderr: &str) -> bool {
    let lower = stderr.to_lowercase();
    const LOCAL_FAILURES: [&str; 4] = [
        "no space left on device",
        "permission denied",
        "read-only file system",
        "disk quota exceeded",
    ];
    !LOCAL_FAILURES.iter().any(|marker| lower.contains(marker))
}

fn build_args(url: &str, output: &Path) -> Vec<OsString> {
    vec![
        "-hide_banner".into(),
        "-loglevel".into(),
        "error".into(),
        "-nostdin".into(),
        "-n".into(),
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
    fn download_directory_prefers_saved_then_override_then_downloads_then_profile() {
        assert_eq!(
            resolve_download_directory(
                Some(Path::new("/choisi/dl")),
                Some(Path::new("/custom/dl")),
                Some(Path::new("/home/user")),
                None,
                Path::new("/profile"),
            ),
            PathBuf::from("/choisi/dl")
        );
        assert_eq!(
            resolve_download_directory(
                None,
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
                None,
                Some(Path::new("/home/user")),
                None,
                Path::new("/profile"),
            ),
            Path::new("/home/user").join("Downloads").join("ChainsmokerNeko")
        );
        assert_eq!(
            resolve_download_directory(None, None, None, None, Path::new("/profile")),
            Path::new("/profile").join("downloads")
        );
    }

    #[test]
    fn saves_and_reads_download_directory() {
        let dir = paths::workspace_root()
            .join(".tmp")
            .join(format!("ffmpeg-folder-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let profile = dir.join("profile");
        let chosen = dir.join("Mes videos");
        fs::create_dir_all(&profile).unwrap();
        assert_eq!(read_saved_download_directory(&profile), None);
        save_download_directory(&profile, &chosen).unwrap();
        assert!(chosen.is_dir());
        assert_eq!(read_saved_download_directory(&profile), Some(chosen.clone()));
        assert!(save_download_directory(&profile, Path::new("relative/path")).is_err());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn saves_and_reads_download_queue_in_profile() {
        let dir = paths::workspace_root()
            .join(".tmp")
            .join(format!("ffmpeg-queue-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let profile = dir.join("profile");
        assert_eq!(read_queue(&profile), None);
        let first = r#"{"version":1,"items":[{"id":"q-1","status":"queued"}]}"#;
        write_queue(&profile, first).unwrap();
        assert_eq!(read_queue(&profile), Some(first.to_string()));
        assert!(queue_file_path(&profile).is_file());
        let second = r#"{"version":1,"items":[]}"#;
        write_queue(&profile, second).unwrap();
        assert_eq!(read_queue(&profile), Some(second.to_string()));
        assert!(!profile.join(format!("{QUEUE_FILE_NAME}.tmp")).exists());
        assert!(write_queue(&profile, "not json").is_err());
        assert!(write_queue(&profile, "[1,2]").is_err());
        assert_eq!(read_queue(&profile), Some(second.to_string()));
        fs::write(queue_file_path(&profile), b"{broken").unwrap();
        assert_eq!(read_queue(&profile), None);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn media_playback_requires_mp4_in_root_or_library() {
        let dir = paths::workspace_root()
            .join(".tmp")
            .join(format!("ffmpeg-media-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let profile = dir.join("profile");
        let root = dir.join("downloads");
        fs::create_dir_all(root.join("FRAnime")).unwrap();
        fs::create_dir_all(&profile).unwrap();
        let inside = root.join("FRAnime").join("episode.mp4");
        let loose = root.join("random.mp4");
        let outside = dir.join("ancien").join("episode.mp4");
        fs::create_dir_all(outside.parent().unwrap()).unwrap();
        fs::write(&inside, b"video").unwrap();
        fs::write(&loose, b"video").unwrap();
        fs::write(&outside, b"video").unwrap();
        let text = dir.join("notes.txt");
        fs::write(&text, b"pas une video").unwrap();
        assert!(is_playable_media_in(&profile, &root, &inside));
        assert!(!is_playable_media_in(&profile, &root, &loose));
        assert!(!is_playable_media_in(&profile, &root, &outside));
        assert!(!is_playable_media_in(&profile, &root, &text));
        remember_media_file(&profile, &outside);
        assert!(is_playable_media_in(&profile, &root, &outside));
        assert!(read_media_library(&profile).iter().any(|entry| entry == &outside));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn lists_download_folder_and_library_videos() {
        let dir = paths::workspace_root()
            .join(".tmp")
            .join(format!("ffmpeg-list-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let profile = dir.join("profile");
        let root = dir.join("downloads");
        let season = root.join("FRAnime").join("Test").join("Saison 1");
        let old = dir.join("ancien");
        fs::create_dir_all(&season).unwrap();
        fs::create_dir_all(&old).unwrap();
        fs::create_dir_all(&profile).unwrap();
        let current = season.join("S01E01.mp4");
        let loose = root.join("random.mp4");
        let previous = old.join("S01E00.mp4");
        fs::write(&current, b"video").unwrap();
        fs::write(&loose, b"video").unwrap();
        fs::write(&previous, b"video").unwrap();
        remember_media_file(&profile, &previous);
        remember_media_file(&profile, &current);
        let listed = list_media_files_in(&profile, &root);
        assert_eq!(listed.len(), 2);
        assert!(listed.contains(&current));
        assert!(listed.contains(&previous));
        assert!(!listed.contains(&loose));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn open_folder_accepts_relative_or_library_parent() {
        let dir = paths::workspace_root()
            .join(".tmp")
            .join(format!("ffmpeg-open-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let profile = dir.join("profile");
        let root = dir.join("downloads");
        let old = dir.join("ancien");
        fs::create_dir_all(&profile).unwrap();
        fs::create_dir_all(root.join("FRAnime")).unwrap();
        fs::create_dir_all(&old).unwrap();
        let old_file = old.join("episode.mp4");
        fs::write(&old_file, b"video").unwrap();
        assert_eq!(
            resolve_open_folder(&profile, &root, "FRAnime/Naruto").unwrap(),
            root.join("FRAnime").join("Naruto")
        );
        assert_eq!(resolve_open_folder(&profile, &root, "").unwrap(), root.clone());
        assert!(resolve_open_folder(&profile, &root, old.to_string_lossy().as_ref()).is_err());
        remember_media_file(&profile, &old_file);
        assert_eq!(
            resolve_open_folder(&profile, &root, old.to_string_lossy().as_ref()).unwrap(),
            old.clone()
        );
        let _ = fs::remove_dir_all(&dir);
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
    fn resolves_folder_path_inside_root_even_with_traversal() {
        let root = Path::new("/root");
        let folder = resolve_folder_path(root, "FRAnime/Naruto/Saison 1").unwrap();
        assert!(folder.starts_with(root));
        assert!(folder.ends_with("FRAnime/Naruto/Saison 1"));
        assert_eq!(resolve_folder_path(root, "").unwrap(), root);
        assert_eq!(resolve_folder_path(root, "../..").unwrap(), root);
        assert!(resolve_folder_path(root, "a/b/c/d/e/f/g").is_err());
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
        assert!(text.contains(&"-n".to_string()));
        assert!(!text.contains(&"-y".to_string()));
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
    fn renames_output_when_target_already_exists() {
        let dir = paths::workspace_root()
            .join(".tmp")
            .join(format!("ffmpeg-rename-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let result = (|| -> Result<(), String> {
            let requested = dir.join("S01E01 - VF - filemoon.mp4");
            let none = |_key: &str| false;
            let first = choose_available_output_path(&requested, &none)?;
            if first != requested {
                return Err(format!("nom inattendu sans existant: {}", first.display()));
            }
            fs::write(&requested, b"deja la").map_err(|error| error.to_string())?;
            let second = choose_available_output_path(&requested, &none)?;
            let expected_second = dir.join("S01E01 - VF - filemoon (1).mp4");
            if second != expected_second {
                return Err(format!("premier renommage inattendu: {}", second.display()));
            }
            fs::write(&second, b"un").map_err(|error| error.to_string())?;
            let third = choose_available_output_path(&requested, &none)?;
            let expected_third = dir.join("S01E01 - VF - filemoon (2).mp4");
            if third != expected_third {
                return Err(format!("second renommage inattendu: {}", third.display()));
            }
            let reserved_path = dir.join("S01E02 - VO - uqload.mp4");
            let reserved_key = output_key(&reserved_path);
            let reserved = |key: &str| key == reserved_key;
            let fourth = choose_available_output_path(&reserved_path, &reserved)?;
            let expected_fourth = dir.join("S01E02 - VO - uqload (1).mp4");
            if fourth != expected_fourth {
                return Err(format!("renommage de job en cours inattendu: {}", fourth.display()));
            }
            Ok(())
        })();
        let _ = fs::remove_dir_all(&dir);
        if let Err(error) = result {
            panic!("renommage: {error}");
        }
    }

    #[test]
    fn publishes_partial_without_overwriting_existing_output() {
        let dir = paths::workspace_root()
            .join(".tmp")
            .join(format!("ffmpeg-publish-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let result = (|| -> Result<(), String> {
            let requested = dir.join("video.mp4");
            fs::write(&requested, b"ancien").map_err(|error| error.to_string())?;
            let partial = partial_output_path(&requested, "job-1");
            fs::write(&partial, b"nouveau").map_err(|error| error.to_string())?;
            let destination = publish_partial_output(&partial, &requested)?;
            let expected = dir.join("video (1).mp4");
            if destination != expected {
                return Err(format!("destination inattendue: {}", destination.display()));
            }
            if fs::read(&requested).map_err(|error| error.to_string())? != b"ancien" {
                return Err("fichier existant modifie".to_string());
            }
            if fs::read(&destination).map_err(|error| error.to_string())? != b"nouveau" {
                return Err("nouveau fichier absent".to_string());
            }
            if partial.exists() {
                return Err("fichier partiel conserve".to_string());
            }
            Ok(())
        })();
        let _ = fs::remove_dir_all(&dir);
        if let Err(error) = result {
            panic!("publication: {error}");
        }
    }

    #[test]
    fn rename_no_replace_leaves_existing_destination_intact() {
        let dir = paths::workspace_root()
            .join(".tmp")
            .join(format!("ffmpeg-noreplace-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let result = (|| -> Result<(), String> {
            let source = dir.join("source.part.mp4");
            let destination = dir.join("destination.mp4");
            fs::write(&source, b"nouveau").map_err(|error| error.to_string())?;
            fs::write(&destination, b"ancien").map_err(|error| error.to_string())?;
            let error = rename_no_replace(&source, &destination)
                .err()
                .ok_or_else(|| "le deplacement aurait du echouer".to_string())?;
            if error.kind() != std::io::ErrorKind::AlreadyExists {
                return Err(format!("erreur inattendue: {error:?} ({error})"));
            }
            if fs::read(&destination).map_err(|error| error.to_string())? != b"ancien" {
                return Err("destination existante modifiee".to_string());
            }
            if fs::read(&source).map_err(|error| error.to_string())? != b"nouveau" {
                return Err("fichier partiel modifie ou supprime".to_string());
            }
            Ok(())
        })();
        let _ = fs::remove_dir_all(&dir);
        if let Err(error) = result {
            panic!("deplacement sans remplacement: {error}");
        }
    }

    #[test]
    fn publish_takes_next_name_when_destination_appears_during_move() {
        let dir = paths::workspace_root()
            .join(".tmp")
            .join(format!("ffmpeg-publish-race-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let result = (|| -> Result<(), String> {
            let requested = dir.join("video.mp4");
            let partial = partial_output_path(&requested, "job-race");
            fs::write(&partial, b"nouveau").map_err(|error| error.to_string())?;
            let calls = std::cell::Cell::new(0);
            let mover = |from: &Path, to: &Path| -> std::io::Result<()> {
                let count = calls.get() + 1;
                calls.set(count);
                if count == 1 {
                    fs::write(&requested, b"concurrent")?;
                    return Err(std::io::Error::from(std::io::ErrorKind::AlreadyExists));
                }
                rename_no_replace(from, to)
            };
            let destination = publish_partial_output_with(&partial, &requested, mover)?;
            let expected = dir.join("video (1).mp4");
            if destination != expected {
                return Err(format!("destination inattendue: {}", destination.display()));
            }
            if calls.get() != 2 {
                return Err(format!("deplacements inattendus: {}", calls.get()));
            }
            if fs::read(&requested).map_err(|error| error.to_string())? != b"concurrent" {
                return Err("fichier concurrent modifie".to_string());
            }
            if fs::read(&destination).map_err(|error| error.to_string())? != b"nouveau" {
                return Err("nouveau fichier absent".to_string());
            }
            if partial.exists() {
                return Err("fichier partiel conserve".to_string());
            }
            Ok(())
        })();
        let _ = fs::remove_dir_all(&dir);
        if let Err(error) = result {
            panic!("publication en course: {error}");
        }
    }

    #[test]
    fn classifies_local_disk_failures_as_non_retryable() {
        assert!(failure_allows_retry("HTTP error 403 Forbidden"));
        assert!(failure_allows_retry("Connection timed out"));
        assert!(failure_allows_retry(""));
        assert!(!failure_allows_retry("av_interleaved_write_frame(): No space left on device"));
        assert!(!failure_allows_retry("Error opening output file: Permission denied"));
        assert!(!failure_allows_retry("Read-only file system"));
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
            let partial = partial_output_path(&output, "test-copy");
            let url = source.to_string_lossy().to_string();
            let mut command = command_for(&ffmpeg);
            command
                .args(build_args(&url, &partial))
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
                partial.clone(),
                stdout,
                stderr,
                child,
                cancelled,
                emit,
                dir.clone(),
            );
            handle.join().map_err(|_| "thread ffmpeg panique".to_string())?;
            let guard = events.lock().map_err(|_| "evenements indisponibles".to_string())?;
            if !output.is_file() || fs::metadata(&output).map(|meta| meta.len()).unwrap_or(0) == 0 {
                return Err(format!("fichier de sortie absent ou vide: {guard:?}"));
            }
            if partial.exists() {
                return Err("fichier partiel conserve apres succes".to_string());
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
            drop(guard);
            let before = fs::read(&output).map_err(|error| error.to_string())?;
            let mut retry = command_for(&ffmpeg);
            retry
                .args(build_args(&url, &output))
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null());
            let status = retry.status().map_err(|error| error.to_string())?;
            if status.success() {
                return Err("ffmpeg a ecrase un fichier existant".to_string());
            }
            let after = fs::read(&output).map_err(|error| error.to_string())?;
            if after != before {
                return Err("le fichier existant a ete modifie".to_string());
            }
            Ok(())
        })();
        let _ = fs::remove_dir_all(&dir);
        if let Err(error) = result {
            panic!("ffmpeg reel: {error}");
        }
    }

    #[test]
    fn keeps_existing_output_when_real_ffmpeg_job_fails() {
        let Some(ffmpeg) = local_ffmpeg() else {
            return;
        };
        let dir = paths::workspace_root()
            .join(".tmp")
            .join(format!("ffmpeg-failure-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let result = (|| -> Result<(), String> {
            let existing = dir.join("existante.mp4");
            fs::write(&existing, b"contenu existant").map_err(|error| error.to_string())?;
            let partial = partial_output_path(&existing, "test-failure");
            let missing_url = dir.join("absent-source.mp4").to_string_lossy().to_string();
            let mut command = command_for(&ffmpeg);
            command
                .args(build_args(&missing_url, &partial))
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
                "test-failure".to_string(),
                existing.clone(),
                partial.clone(),
                stdout,
                stderr,
                child,
                cancelled,
                emit,
                dir.clone(),
            );
            handle.join().map_err(|_| "thread ffmpeg panique".to_string())?;
            if fs::read(&existing).map_err(|error| error.to_string())? != b"contenu existant" {
                return Err("fichier existant modifie ou supprime".to_string());
            }
            if partial.exists() {
                return Err("fichier partiel non nettoye".to_string());
            }
            let guard = events.lock().map_err(|_| "evenements indisponibles".to_string())?;
            let completed = guard
                .iter()
                .find(|(channel, _payload)| channel.as_str() == channels::FFMPEG_COMPLETED)
                .ok_or_else(|| "evenement de fin absent".to_string())?;
            if completed.1["ok"].as_bool() != Some(false)
                || completed.1["retryable"].as_bool() != Some(true)
            {
                return Err(format!("resultat inattendu: {}", completed.1));
            }
            Ok(())
        })();
        let _ = fs::remove_dir_all(&dir);
        if let Err(error) = result {
            panic!("echec ffmpeg: {error}");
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
        let partial = partial_output_path(&output, "test-cancel");
        let result = (|| -> Result<(), String> {
            let mut command = command_for(&ffmpeg);
            command
                .args([
                    "-hide_banner",
                    "-loglevel",
                    "error",
                    "-nostdin",
                    "-n",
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
                .arg(&partial)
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
                partial.clone(),
                stdout,
                stderr,
                child.clone(),
                cancelled.clone(),
                emit,
                dir.clone(),
            );
            let started = Instant::now();
            while (!progress_seen.load(Ordering::SeqCst) || !partial.exists())
                && started.elapsed() < Duration::from_secs(10)
            {
                thread::sleep(Duration::from_millis(20));
            }
            if !progress_seen.load(Ordering::SeqCst) || !partial.exists() {
                let _ = request_cancel(&child, &cancelled);
                let _ = handle.join();
                return Err("ffmpeg n'a pas demarre la copie a temps".to_string());
            }
            if !request_cancel(&child, &cancelled) {
                let _ = handle.join();
                return Err("annulation refusee".to_string());
            }
            handle.join().map_err(|_| "thread ffmpeg panique".to_string())?;
            if partial.exists() || output.exists() {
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
