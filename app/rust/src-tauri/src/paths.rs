use std::path::{Path, PathBuf};

pub fn workspace_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .ancestors()
        .nth(3)
        .expect("workspace root")
        .to_path_buf()
}

fn executable_dir() -> Option<PathBuf> {
    std::env::current_exe()
        .ok()
        .and_then(|path| path.parent().map(Path::to_path_buf))
}

pub const PORTABLE_BUILD_MARKER: &str = "chainsmokerneko-portable-build";

/// True when the binary was compiled for distribution (`--features portable`).
pub fn is_portable_build() -> bool {
    if cfg!(feature = "portable") {
        // Keep the marker in the executable so bundle-x64.mjs rejects development builds.
        std::hint::black_box(PORTABLE_BUILD_MARKER);
        true
    } else {
        false
    }
}

pub fn build_mode() -> &'static str {
    if cfg!(feature = "portable") {
        "portable"
    } else {
        "development"
    }
}

/// Distribution builds always use the portable layout next to the executable,
/// whether or not the `web` folder is present: when `web` is missing, the profile
/// still resolves under the user data folder and the startup error is written
/// there. Development builds (`run.ps1` without `-Portable`) keep repository paths.
fn packaged_root_from(exe_dir: &Path, portable: bool) -> Option<PathBuf> {
    portable.then(|| exe_dir.to_path_buf())
}

fn resolve_web_root(
    packaged_root: Option<&Path>,
    env_override: Option<&Path>,
    workspace: &Path,
) -> PathBuf {
    if let Some(path) = env_override {
        return path.to_path_buf();
    }
    if let Some(root) = packaged_root {
        return root.join("web");
    }
    workspace.join("web").join("build")
}

fn resolve_profile_dir(
    packaged_root: Option<&Path>,
    env_override: Option<&Path>,
    workspace: &Path,
    appdata: Option<&Path>,
    home: Option<&Path>,
) -> PathBuf {
    if let Some(path) = env_override {
        return path.to_path_buf();
    }
    if let Some(root) = packaged_root {
        if cfg!(windows) {
            if let Some(appdata) = appdata {
                return appdata.join("ChainsmokerNeko-Rust");
            }
        } else if let Some(home) = home {
            return home
                .join(".local")
                .join("share")
                .join("chainsmokerneko-rust");
        }
        return root.join("profile");
    }
    workspace.join(".tmp").join("rust-profile")
}

pub fn web_root() -> PathBuf {
    let workspace = workspace_root();
    let exe_dir = executable_dir();
    let packaged = exe_dir
        .as_deref()
        .and_then(|dir| packaged_root_from(dir, is_portable_build()));
    let env_override = std::env::var_os("CHAINSMOKERNEKO_WEB_ROOT").map(PathBuf::from);
    resolve_web_root(
        packaged.as_deref(),
        env_override.as_deref(),
        &workspace,
    )
}

pub fn profile_dir() -> PathBuf {
    let workspace = workspace_root();
    let exe_dir = executable_dir();
    let packaged = exe_dir
        .as_deref()
        .and_then(|dir| packaged_root_from(dir, is_portable_build()));
    let env_override = std::env::var_os("CHAINSMOKERNEKO_RUST_PROFILE").map(PathBuf::from);
    let appdata = std::env::var_os("APPDATA").map(PathBuf::from);
    let home = std::env::var_os("HOME").map(PathBuf::from);
    resolve_profile_dir(
        packaged.as_deref(),
        env_override.as_deref(),
        &workspace,
        appdata.as_deref(),
        home.as_deref(),
    )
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_portable_layout_without_web_folder() {
        let root = Path::new("/portable/ChainsmokerNeko-Rust-v3.0.55-win32-x64");
        assert_eq!(packaged_root_from(root, true), Some(root.to_path_buf()));
        assert_eq!(packaged_root_from(root, false), None);
    }

    #[test]
    fn build_mode_matches_feature_flag() {
        #[cfg(feature = "portable")]
        {
            assert!(is_portable_build());
            assert_eq!(build_mode(), "portable");
        }
        #[cfg(not(feature = "portable"))]
        {
            assert!(!is_portable_build());
            assert_eq!(build_mode(), "development");
        }
    }

    #[test]
    fn development_layout_uses_workspace() {
        let workspace = Path::new("/workspace");
        assert_eq!(
            resolve_web_root(None, None, workspace),
            workspace.join("web").join("build")
        );
        assert_eq!(
            resolve_profile_dir(
                None,
                None,
                workspace,
                Some(Path::new("/appdata")),
                Some(Path::new("/home/user")),
            ),
            workspace.join(".tmp").join("rust-profile")
        );
    }

    #[test]
    fn portable_layout_uses_web_next_to_executable() {
        let workspace = Path::new("/workspace");
        let root = Path::new("/portable");
        assert_eq!(
            resolve_web_root(Some(root), None, workspace),
            root.join("web")
        );
        #[cfg(windows)]
        assert_eq!(
            resolve_profile_dir(
                Some(root),
                None,
                workspace,
                Some(Path::new(r"C:\Users\user\AppData\Roaming")),
                None,
            ),
            Path::new(r"C:\Users\user\AppData\Roaming").join("ChainsmokerNeko-Rust")
        );
        #[cfg(not(windows))]
        assert_eq!(
            resolve_profile_dir(
                Some(root),
                None,
                workspace,
                None,
                Some(Path::new("/home/user")),
            ),
            Path::new("/home/user")
                .join(".local")
                .join("share")
                .join("chainsmokerneko-rust")
        );
    }

    #[test]
    fn portable_layout_falls_back_next_to_executable() {
        let workspace = Path::new("/workspace");
        let root = Path::new("/portable");
        assert_eq!(
            resolve_profile_dir(Some(root), None, workspace, None, None),
            root.join("profile")
        );
    }

    #[test]
    fn environment_overrides_win_over_detection() {
        let workspace = Path::new("/workspace");
        let root = Path::new("/portable");
        let web = Path::new("/custom/web");
        let profile = Path::new("/custom/profile");
        assert_eq!(resolve_web_root(Some(root), Some(web), workspace), web);
        assert_eq!(
            resolve_profile_dir(
                Some(root),
                Some(profile),
                workspace,
                Some(Path::new("/appdata")),
                Some(Path::new("/home/user")),
            ),
            profile
        );
    }
}
