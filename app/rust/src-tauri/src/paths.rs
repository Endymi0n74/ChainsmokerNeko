use std::path::{Path, PathBuf};

pub fn workspace_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .ancestors()
        .nth(3)
        .expect("workspace root")
        .to_path_buf()
}

pub fn web_root() -> PathBuf {
    if let Some(path) = std::env::var_os("CHAINSMOKERNEKO_WEB_ROOT") {
        return PathBuf::from(path);
    }
    workspace_root().join("web").join("build")
}

pub fn profile_dir() -> PathBuf {
    if let Some(path) = std::env::var_os("CHAINSMOKERNEKO_RUST_PROFILE") {
        return PathBuf::from(path);
    }
    workspace_root().join(".tmp").join("rust-profile")
}

pub fn webview_data_dir() -> PathBuf {
    profile_dir().join("webview2")
}

pub fn aux_webview_data_dir() -> PathBuf {
    profile_dir().join("webview2-sites")
}

pub fn diagnostics_path() -> PathBuf {
    profile_dir().join("diagnostics.log")
}
