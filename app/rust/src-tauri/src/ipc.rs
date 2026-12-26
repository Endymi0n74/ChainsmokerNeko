use serde_json::{json, Value};
use tauri::{AppHandle, Manager, Url};

use crate::{
    bridge::channel as channels,
    cloudflare,
    cookie_sync,
    diagnostics::{append_renderer_log, log},
    fetch_provider,
    ffmpeg,
    update,
    windows::{
        close_splash, execute_script, main_window, open_remote_window, open_splash,
        remembered_website_target, remote_window, same_origin,
    },
    VERSION,
};

fn arg_str<'a>(args: &'a [Value], index: usize) -> Option<&'a str> {
    args.get(index).and_then(Value::as_str)
}

fn arg_u64(args: &[Value], index: usize) -> Option<u64> {
    args.get(index).and_then(Value::as_u64)
}

fn arg_bool(args: &[Value], index: usize) -> Option<bool> {
    args.get(index).and_then(Value::as_bool)
}

fn is_website_window(label: &str) -> bool {
    label.starts_with("website-")
}

fn focus_website_window(app: &AppHandle, target: &str, exact: bool) -> Value {
    let target_url = Url::parse(target).ok();
    let candidate_matches = |candidate: &str| {
        if candidate == target {
            return true;
        }
        if exact {
            return false;
        }
        match (Url::parse(candidate), target_url.as_ref()) {
            (Ok(parsed), Some(expected)) => same_origin(&parsed, expected),
            _ => false,
        }
    };
    for (label, window) in app.webview_windows() {
        if !is_website_window(&label) {
            continue;
        }
        let current = window.url().ok();
        let is_about_blank = current
            .as_ref()
            .map(|url| url.scheme() == "about")
            .unwrap_or(true);
        let matches_current = current
            .as_ref()
            .map(|url| candidate_matches(url.as_str()))
            .unwrap_or(false);
        let matches_remembered = is_about_blank
            && remembered_website_target(&label)
                .map(|stored| candidate_matches(&stored))
                .unwrap_or(false);
        if matches_current || matches_remembered {
            if window.is_minimized().unwrap_or(false) {
                let _ = window.unminimize();
            }
            let _ = window.show();
            let _ = window.set_focus();
            return json!(true);
        }
    }
    json!(false)
}

#[tauri::command]
pub async fn ipc_invoke(
    app: AppHandle,
    channel: String,
    args: Vec<Value>,
) -> Result<Value, String> {
    log(&format!("[ipc] {channel}"));
    match channel.as_str() {
        channels::SHOW_WINDOW => {
            let window = main_window(&app)?;
            window.show().map_err(|error| error.to_string())?;
            window.set_focus().map_err(|error| error.to_string())?;
            Ok(Value::Null)
        }
        channels::HIDE_WINDOW => {
            let window = main_window(&app)?;
            window.hide().map_err(|error| error.to_string())?;
            Ok(Value::Null)
        }
        channels::MINIMIZE => {
            let window = main_window(&app)?;
            window.minimize().map_err(|error| error.to_string())?;
            Ok(Value::Null)
        }
        channels::MAXIMIZE => {
            let window = main_window(&app)?;
            window.maximize().map_err(|error| error.to_string())?;
            Ok(Value::Null)
        }
        channels::RESTORE => {
            let window = main_window(&app)?;
            if window.is_minimized().unwrap_or(false) {
                let _ = window.unminimize();
            }
            if window.is_maximized().unwrap_or(false) {
                let _ = window.unmaximize();
            }
            Ok(Value::Null)
        }
        channels::CLOSE => {
            app.exit(0);
            Ok(Value::Null)
        }
        channels::OPEN_SPLASH => {
            open_splash(&app, arg_str(&args, 0).unwrap_or(""))?;
            Ok(Value::Null)
        }
        channels::CLOSE_SPLASH => {
            close_splash(&app);
            Ok(Value::Null)
        }
        channels::GET_VERSION => Ok(json!(VERSION)),
        channels::FOCUS_WEBSITE_WINDOW => Ok(focus_website_window(
            &app,
            arg_str(&args, 0).unwrap_or(""),
            arg_bool(&args, 1).unwrap_or(false),
        )),
        channels::FETCH_PROVIDER_INITIALIZE => {
            let prefix = arg_str(&args, 0).unwrap_or("X-FetchAPI-");
            fetch_provider::set_prefix(prefix);
            fetch_provider::initialize_main(&app)?;
            log(&format!(
                "[FetchProvider] initialise (prefixe={prefix}, en-tetes et cookies actifs)"
            ));
            Ok(Value::Null)
        }
        channels::BLOAT_GUARD_INITIALIZE => {
            log("[BloatGuard] initialisation demandee; non branche dans la version Rust");
            Ok(Value::Null)
        }
        channels::REMOTE_OPEN_WINDOW => {
            let id = open_remote_window(&app, arg_str(&args, 0).unwrap_or("{}"))?;
            Ok(json!(id))
        }
        channels::REMOTE_CLOSE_WINDOW => {
            if let Some(id) = arg_u64(&args, 0) {
                fetch_provider::clear_pending_load(id);
                if let Ok(window) = remote_window(&app, id) {
                    let label = window.label().to_string();
                    cookie_sync::mark_window_closing(&label);
                    if let Err(error) = cookie_sync::sync_window_cookies_to_main_with_timeout(
                        app.clone(),
                        window.clone(),
                        std::time::Duration::from_secs(3),
                    ) {
                        log(&format!("[CookieSync] {label} -> main echec: {error}"));
                    }
                    let _ = window.close();
                }
            }
            Ok(Value::Null)
        }
        channels::REMOTE_SET_VISIBILITY => {
            if let Some(id) = arg_u64(&args, 0) {
                if let Ok(window) = remote_window(&app, id) {
                    if arg_bool(&args, 1).unwrap_or(false) {
                        let _ = window.show();
                        let _ = window.set_focus();
                    } else {
                        let _ = window.hide();
                    }
                }
            }
            Ok(Value::Null)
        }
        channels::REMOTE_EXECUTE_SCRIPT => {
            let id = arg_u64(&args, 0)
                .ok_or_else(|| "Identifiant de fenetre distante manquant".to_string())?;
            let window = remote_window(&app, id)?;
            let script = arg_str(&args, 1).unwrap_or("").to_string();
            execute_script(window, script).await
        }
        channels::REMOTE_SEND_DEBUG_COMMAND => {
            let id = arg_u64(&args, 0)
                .ok_or_else(|| "Identifiant de fenetre distante manquant".to_string())?;
            let method = arg_str(&args, 1)
                .ok_or_else(|| "Methode CDP manquante".to_string())?
                .to_string();
            let parameters = args.get(2).cloned().filter(|value| !value.is_null());
            let window = remote_window(&app, id)?;
            fetch_provider::send_debug_command(&window, method, parameters).await
        }
        channels::REMOTE_LOAD_URL => {
            let id = arg_u64(&args, 0)
                .ok_or_else(|| "Identifiant de fenetre distante manquant".to_string())?;
            let url = arg_str(&args, 1)
                .ok_or_else(|| "URL manquante".to_string())
                .and_then(|value| Url::parse(value).map_err(|error| error.to_string()))?;
            let options = arg_str(&args, 2).unwrap_or("{}");
            fetch_provider::set_pending_load(id, url.as_str(), options);
            let window = remote_window(&app, id)?;
            if let Err(error) =
                cookie_sync::copy_main_cookies_to_window_async(&app, &window, &url).await
            {
                log(&format!(
                    "[CookieSync] main -> remote-{id} echec: {error}"
                ));
            }
            window.navigate(url).map_err(|error| error.to_string())?;
            Ok(Value::Null)
        }
        channels::RPC_STOP | channels::RPC_RESTART => {
            log("[RPC] gestionnaire non branche dans la version Rust");
            Ok(Value::Null)
        }
        channels::CLOUDFLARE_IMPORT_FROM_BROWSER => Ok(json!(
            "Import automatique non disponible dans la version Rust. Utilise la saisie manuelle de cf_clearance."
        )),
        channels::CLOUDFLARE_SET_CLEARANCE => cloudflare::set_clearance(
            &app,
            arg_str(&args, 0).unwrap_or(""),
            arg_str(&args, 1).unwrap_or(""),
        )
        .map(Value::String),
        channels::CLOUDFLARE_TEST_CLEARANCE => {
            cloudflare::test_clearance(&app, arg_str(&args, 0).unwrap_or(""))
                .await
                .map(Value::String)
        }
        channels::UPDATE_CHECK => {
            match tauri::async_runtime::spawn_blocking(update::check_for_update).await {
                Ok(Some(info)) => serde_json::to_value(info).map_err(|error| error.to_string()),
                Ok(None) => Ok(Value::Null),
                Err(error) => {
                    log(&format!("[update] verification interrompue: {error}"));
                    Ok(Value::Null)
                }
            }
        }
        channels::UPDATE_DOWNLOAD_AND_INSTALL => {
            let version = arg_str(&args, 0).unwrap_or("").to_string();
            match tauri::async_runtime::spawn_blocking(move || {
                update::download_and_install(&version)
            })
            .await
            {
                Ok(Ok(message)) => {
                    log(&format!("[update] {message}"));
                    let handle = app.clone();
                    std::thread::spawn(move || {
                        std::thread::sleep(update::RESTART_EXIT_DELAY);
                        handle.exit(0);
                    });
                    Ok(json!(message))
                }
                Ok(Err(error)) => {
                    log(&format!("[update] echec: {error}"));
                    Ok(json!(format!("Error: {error}")))
                }
                Err(error) => {
                    log(&format!("[update] tache interrompue: {error}"));
                    Ok(json!(format!("Error: update task failed ({error})")))
                }
            }
        }
        channels::DIAGNOSTICS_WRITE_LOG => {
            append_renderer_log(arg_str(&args, 0).unwrap_or(""));
            Ok(Value::Null)
        }
        channels::FFMPEG_CHECK => Ok(ffmpeg::status()),
        channels::FFMPEG_DOWNLOAD => {
            let id = arg_str(&args, 0)
                .ok_or_else(|| "Identifiant de telechargement manquant.".to_string())?;
            let url = arg_str(&args, 1)
                .ok_or_else(|| "URL de flux manquante.".to_string())?;
            let folder = arg_str(&args, 2).unwrap_or("");
            let file_name = arg_str(&args, 3).unwrap_or("video.mp4");
            ffmpeg::start(&app, id, url, folder, file_name)
        }
        channels::FFMPEG_CANCEL => {
            ffmpeg::cancel(arg_str(&args, 0).unwrap_or(""));
            Ok(Value::Null)
        }
        channels::FFMPEG_OPEN_FOLDER => {
            let folder = arg_str(&args, 0).unwrap_or("");
            ffmpeg::open_folder(folder)?;
            Ok(Value::Null)
        }
        channels::FFMPEG_CHOOSE_FOLDER => {
            #[cfg(windows)]
            let owner = main_window(&app)
                .ok()
                .and_then(|window| window.hwnd().ok())
                .map(|hwnd| hwnd.0 as isize);
            #[cfg(not(windows))]
            let owner = None;
            tauri::async_runtime::spawn_blocking(move || ffmpeg::choose_folder(owner))
                .await
                .map_err(|error| format!("Choix du dossier interrompu: {error}"))?
        }
        channels::FFMPEG_LIST_MEDIA => Ok(ffmpeg::list_media_files()),
        channels::FFMPEG_LOAD_QUEUE => Ok(ffmpeg::load_queue()
            .map(Value::String)
            .unwrap_or(Value::Null)),
        channels::FFMPEG_SAVE_QUEUE => {
            let data = arg_str(&args, 0).unwrap_or("");
            ffmpeg::save_queue(data)?;
            Ok(Value::Null)
        }
        _ => {
            log(&format!("[ipc] canal non reconnu: {channel}"));
            Ok(Value::Null)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::is_website_window;

    #[test]
    fn only_website_windows_are_focusable() {
        assert!(is_website_window("website-1"));
        assert!(!is_website_window("remote-1"));
        assert!(!is_website_window("main"));
        assert!(!is_website_window("splash"));
    }
}
