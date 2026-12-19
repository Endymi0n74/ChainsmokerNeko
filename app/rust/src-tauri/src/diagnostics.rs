use std::{
    fs,
    io::Write,
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};

use crate::paths::{diagnostics_path, profile_dir};

static LOG_LOCK: Mutex<()> = Mutex::new(());

fn write_line(line: &str) {
    let _ = fs::create_dir_all(profile_dir());
    if let Ok(mut file) = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(diagnostics_path())
    {
        let _ = writeln!(file, "{line}");
    }
}

pub fn log(message: &str) {
    let _guard = LOG_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    eprintln!("[rust-prototype] {message}");
    write_line(&format!("[rust] {message}"));
}

fn unix_timestamp() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or(0)
}

pub fn append_renderer_log(message: &str) {
    let _guard = LOG_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    write_line(&format!("[{}] {message}", unix_timestamp()));
}
