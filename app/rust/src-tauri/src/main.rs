#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod bridge;
mod cloudflare;
mod cookie_sync;
mod diagnostics;
mod fetch_provider;
mod ffmpeg;
mod ipc;
mod paths;
mod server;
mod update;
mod windows;

use std::fs;

use tauri::{Manager, WindowEvent};

pub const VERSION: &str = env!("CARGO_PKG_VERSION");

fn main() {
    let profile = paths::profile_dir();
    let webview_data = paths::webview_data_dir();
    let aux_webview_data = paths::aux_webview_data_dir();
    // Validate the web folder before creating any profile directory: the error is
    // written to the resolved profile (diagnostics.log), and a packaged build run
    // without its web folder leaves no WebView2 folders behind.
    let web_root = paths::web_root();
    if !web_root.join("index.html").is_file() {
        diagnostics::log(&format!(
            "[startup] dossier web introuvable ({}). Place le dossier web a cote de l'executable ou lance: npm run build --workspace=web",
            web_root.display()
        ));
        std::process::exit(1);
    }

    let _ = fs::create_dir_all(&profile);
    if let Err(error) = fs::create_dir_all(&webview_data) {
        eprintln!("[rust] impossible de creer le profil WebView2: {error}");
        std::process::exit(1);
    }
    if let Err(error) = fs::create_dir_all(&aux_webview_data) {
        eprintln!("[rust] impossible de creer le profil WebView2 auxiliaire: {error}");
        std::process::exit(1);
    }
    // Les dossiers et arguments WebView2 sont passes explicitement par fenetre (windows.rs).
    // Ces variables d'environnement forceraient un dossier ou des arguments communs a tous les
    // environnements, ce qui melangerait la fenetre principale et les fenetres auxiliaires.
    std::env::remove_var("WEBVIEW2_USER_DATA_FOLDER");
    std::env::remove_var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS");

    let url = match server::start_local_server(web_root) {
        Ok(url) => url,
        Err(error) => {
            diagnostics::log(&format!("[startup] {error}"));
            std::process::exit(1);
        }
    };

    diagnostics::log(&format!(
        "[startup] ChainsmokerNeko Rust {VERSION} (WebView2/Tauri) mode={} url={url} profile={}",
        paths::build_mode(),
        profile.display()
    ));

    let setup_url = url.clone();
    let setup_data = webview_data.clone();
    let result = tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![ipc::ipc_invoke])
        .setup(move |app| {
            let handle = app.handle().clone();
            windows::create_main_window(&handle, &setup_url, &setup_data)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::Destroyed = event {
                match window.label() {
                    "main" => window.app_handle().exit(0),
                    "splash" => {
                        if let Some(main) = window.app_handle().get_webview_window("main") {
                            let _ = main.show();
                            let _ = main.set_focus();
                        }
                    }
                    label if label.starts_with("website-") => {
                        windows::forget_website_target(label);
                    }
                    _ => {}
                }
            }
        })
        .run(tauri::generate_context!());

    ffmpeg::shutdown();

    if let Err(error) = result {
        diagnostics::log(&format!("[startup] erreur Tauri: {error}"));
        std::process::exit(1);
    }
}
