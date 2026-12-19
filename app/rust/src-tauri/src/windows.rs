use std::{
    collections::HashMap,
    fs,
    sync::{
        atomic::{AtomicU32, Ordering},
        Mutex, OnceLock,
    },
};

use serde_json::{json, Value};
use tauri::{
    webview::PageLoadEvent, AppHandle, Emitter, Manager, Url, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};

use crate::{
    bridge::{channel, IPC_SHIM},
    cookie_sync,
    diagnostics::log,
    fetch_provider,
    paths::aux_webview_data_dir,
    VERSION,
};

static REMOTE_WINDOW_ID: AtomicU32 = AtomicU32::new(1);
static WEBSITE_WINDOW_ID: AtomicU32 = AtomicU32::new(1);
static WEBSITE_WINDOW_TARGETS: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();

fn website_window_targets() -> &'static Mutex<HashMap<String, String>> {
    WEBSITE_WINDOW_TARGETS.get_or_init(|| Mutex::new(HashMap::new()))
}

fn remember_website_target(label: &str, url: &str) {
    if let Ok(mut targets) = website_window_targets().lock() {
        targets.insert(label.to_string(), url.to_string());
    }
}

pub fn remembered_website_target(label: &str) -> Option<String> {
    website_window_targets()
        .lock()
        .ok()
        .and_then(|targets| targets.get(label).cloned())
}

pub fn forget_website_target(label: &str) {
    if let Ok(mut targets) = website_window_targets().lock() {
        targets.remove(label);
    }
}

fn remote_debugging_port() -> Option<u16> {
    std::env::var("CHAINSMOKERNEKO_REMOTE_DEBUGGING_PORT")
        .ok()
        .and_then(|value| value.trim().parse::<u16>().ok())
        .filter(|port| *port > 0)
}

/// Arguments WebView2 de la fenetre principale et du splash (meme environnement).
fn main_browser_args() -> String {
    let mut args = String::from(
        "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --disable-blink-features=AutomationControlled --disable-web-security",
    );
    if let Some(port) = remote_debugging_port() {
        args.push_str(&format!(" --remote-debugging-port={port}"));
    }
    args
}

/// Arguments WebView2 des fenetres distantes et de site : sans --disable-web-security pour que
/// Cloudflare Turnstile puisse se valider. Le port de debogage reste reserve a l'environnement
/// principal : deux processus WebView2 ne peuvent pas ecouter le meme port.
fn aux_browser_args() -> String {
    String::from(
        "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --disable-blink-features=AutomationControlled",
    )
}

pub fn create_main_window(
    app: &AppHandle,
    url: &str,
    webview_data: &std::path::Path,
) -> tauri::Result<WebviewWindow> {
    let parsed = url.parse::<Url>().expect("URL locale valide");
    let app_handle = app.clone();
    WebviewWindowBuilder::new(app, "main", WebviewUrl::External(parsed))
        .title(format!("ChainsmokerNeko {VERSION} (Rust prototype)"))
        .inner_size(1280.0, 800.0)
        .center()
        .decorations(false)
        .transparent(true)
        .visible(false)
        .data_directory(webview_data.to_path_buf())
        .additional_browser_args(&main_browser_args())
        .initialization_script(IPC_SHIM)
        .on_new_window(move |url, features| {
            use tauri::webview::NewWindowResponse;
            // WebView2 impose que la fenetre cible de window.open soit dans le meme environnement
            // que l'ouvrant. Pour garder --disable-web-security confine a la fenetre principale,
            // la fenetre de site est creee dans l'environnement auxiliaire puis window.open est
            // refuse ; le front la retrouve ensuite via FocusWebsiteWindow.
            let _ = open_website_window(&app_handle, &url, features);
            NewWindowResponse::Deny
        })
        .on_page_load(|_window, payload| {
            if matches!(payload.event(), PageLoadEvent::Finished) {
                log(&format!("[startup] main page loaded: {}", payload.url()));
            }
        })
        .build()
}

fn open_website_window(
    app: &AppHandle,
    url: &Url,
    features: tauri::webview::NewWindowFeatures,
) -> Option<WebviewWindow> {
    let label = format!(
        "website-{}",
        WEBSITE_WINDOW_ID.fetch_add(1, Ordering::SeqCst)
    );
    let initial_url = url.as_str().to_string();
    let requested_size = features.size();
    let requested_position = features.position();
    let log_label = label.clone();
    let data_dir = aux_webview_data_dir();
    let _ = fs::create_dir_all(&data_dir);
    let mut builder = WebviewWindowBuilder::new(
        app,
        &label,
        WebviewUrl::External("about:blank".parse().expect("URL about:blank valide")),
    )
    .title(initial_url.clone())
        .inner_size(1280.0, 800.0)
        .center()
        .data_directory(data_dir)
        .additional_browser_args(&aux_browser_args())
        .visible(true)
        .on_document_title_changed(|window, title| {
            let _ = window.set_title(&title);
        })
        .on_page_load(move |_window, payload| {
            if payload.url().scheme() == "about" {
                return;
            }
            match payload.event() {
                PageLoadEvent::Started => {
                    log(&format!("[WebsiteWindow] {log_label} started {}", payload.url()))
                }
                PageLoadEvent::Finished => {
                    log(&format!("[WebsiteWindow] {log_label} finished {}", payload.url()))
                }
            }
        });
    if let Some(size) = requested_size {
        builder = builder.inner_size(size.width, size.height);
    }
    if let Some(position) = requested_position {
        builder = builder.position(position.x, position.y);
    }
    match builder.build() {
        Ok(window) => {
            remember_website_target(&label, &initial_url);
            log(&format!("[WebsiteWindow] opened {label} url={initial_url}"));
            let _ = window.show();
            let _ = window.set_focus();
            cookie_sync::start_window_cookie_sync(app.clone(), label.clone(), Some(url.clone()));
            Some(window)
        }
        Err(error) => {
            log(&format!(
                "[WebsiteWindow] echec ouverture {label} url={initial_url} dir={} args={} : {error}",
                aux_webview_data_dir().display(),
                aux_browser_args()
            ));
            None
        }
    }
}

pub fn open_splash(app: &AppHandle, url: &str) -> Result<(), String> {
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.hide();
    }
    if let Some(splash) = app.get_webview_window("splash") {
        let _ = splash.show();
        let _ = splash.set_focus();
        return Ok(());
    }
    let parsed = url.parse::<Url>().map_err(|error| error.to_string())?;
    let data_dir = aux_webview_data_dir();
    let _ = fs::create_dir_all(&data_dir);
    let splash = WebviewWindowBuilder::new(app, "splash", WebviewUrl::External(parsed))
        .title(format!("ChainsmokerNeko v{VERSION}"))
        .inner_size(416.0, 520.0)
        .center()
        .decorations(false)
        .transparent(true)
        .resizable(false)
        .skip_taskbar(true)
        .data_directory(data_dir)
        .additional_browser_args(&aux_browser_args())
        .initialization_script(IPC_SHIM)
        .build()
        .map_err(|error| error.to_string())?;
    let _ = splash.set_focus();
    Ok(())
}

pub fn close_splash(app: &AppHandle) {
    if let Some(splash) = app.get_webview_window("splash") {
        let _ = splash.close();
    }
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.show();
        let _ = main.set_focus();
    }
}

pub fn main_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    app.get_webview_window("main")
        .ok_or_else(|| "Fenetre principale introuvable".to_string())
}

pub fn remote_window(app: &AppHandle, id: u64) -> Result<WebviewWindow, String> {
    app.get_webview_window(&format!("remote-{id}"))
        .ok_or_else(|| format!("Fenetre distante {id} introuvable"))
}

pub fn open_remote_window(app: &AppHandle, options_json: &str) -> Result<u64, String> {
    let options: Value = serde_json::from_str(options_json).unwrap_or_else(|_| json!({}));
    let width = options.get("width").and_then(Value::as_u64).unwrap_or(1280) as f64;
    let height = options.get("height").and_then(Value::as_u64).unwrap_or(800) as f64;
    let show = options
        .get("show")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let frame = options
        .get("frame")
        .and_then(Value::as_bool)
        .unwrap_or(true);
    let preload = options
        .pointer("/webPreferences/preload")
        .and_then(Value::as_str)
        .unwrap_or("");

    let id = REMOTE_WINDOW_ID.fetch_add(1, Ordering::SeqCst) as u64;
    let label = format!("remote-{id}");
    let data_dir = aux_webview_data_dir();
    let _ = fs::create_dir_all(&data_dir);

    let app_events = app.clone();
    let event_label = label.clone();
    let mut builder = WebviewWindowBuilder::new(
        app,
        &label,
        WebviewUrl::External("about:blank".parse().expect("URL about:blank valide")),
    )
    .title(format!("ChainsmokerNeko - {label}"))
    .inner_size(width, height)
    .center()
    .decorations(frame)
    .visible(show)
    .data_directory(data_dir.clone())
    .additional_browser_args(&aux_browser_args())
    .on_page_load(move |_window, payload| {
        let url = payload.url();
        if url.scheme() == "about" {
            return;
        }
        match payload.event() {
            PageLoadEvent::Started => {
                log(&format!("[RemoteWindow] {event_label} started {}", url.as_str()));
                let _ = app_events.emit_to(
                    "main",
                    channel::REMOTE_ON_BEFORE_NAVIGATE,
                    json!([id, url.as_str(), true, false]),
                );
            }
            PageLoadEvent::Finished => {
                log(&format!("[RemoteWindow] {event_label} finished {}", url.as_str()));
                let _ = app_events.emit_to("main", channel::REMOTE_ON_DOM_READY, json!([id]));
            }
        }
    });
    if !preload.is_empty() {
        builder = builder.initialization_script_for_all_frames(preload.to_string());
    }
    let window = builder.build().map_err(|error| {
        let message = format!(
            "[RemoteWindow] echec creation {label} dir={} args={} : {error}",
            data_dir.display(),
            aux_browser_args()
        );
        log(&message);
        message
    })?;
    if let Err(error) = fetch_provider::install_remote(&window, id) {
        let _ = window.close();
        return Err(error);
    }
    log(&format!("[RemoteWindow] opened {label} (show={show})"));
    cookie_sync::start_window_cookie_sync(app.clone(), label.clone(), None);
    Ok(id)
}

pub async fn execute_script(window: WebviewWindow, script: String) -> Result<Value, String> {
    let params = json!({
        "expression": script,
        "awaitPromise": true,
        "returnByValue": true,
        "userGesture": true
    });
    let response = fetch_provider::send_debug_command(
        &window,
        "Runtime.evaluate".to_string(),
        Some(params),
    )
    .await?;

    if let Some(exception) = response.get("exceptionDetails") {
        let message = exception
            .pointer("/exception/description")
            .and_then(Value::as_str)
            .or_else(|| exception.get("text").and_then(Value::as_str))
            .unwrap_or("Exception JavaScript dans ExecuteScript");
        return Err(message.to_string());
    }

    let result = response.get("result").cloned().unwrap_or(Value::Null);
    if result.get("type").and_then(Value::as_str) == Some("undefined") {
        return Ok(Value::Null);
    }
    if let Some(value) = result.get("value") {
        return Ok(value.clone());
    }
    if result.get("subtype").and_then(Value::as_str) == Some("null") {
        return Ok(Value::Null);
    }
    if let Some(description) = result.get("description").and_then(Value::as_str) {
        return Ok(Value::String(description.to_string()));
    }
    Ok(Value::Null)
}

pub fn same_origin(left: &Url, right: &Url) -> bool {
    left.scheme() == right.scheme()
        && left.host_str() == right.host_str()
        && left.port_or_known_default() == right.port_or_known_default()
}
