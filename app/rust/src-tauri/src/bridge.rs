pub const IPC_SHIM: &str = r#"
(() => {
    if (window.ipcRenderer) {
        return;
    }
    // Avec --disable-web-security, Chromium omet l'en-tete Origin des requetes
    // vers ipc.localhost et Tauri refuse l'invocation. On force le repli sur
    // window.ipc.postMessage, qui ne depend pas de cet en-tete.
    const nativeFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        if (url.startsWith('http://ipc.localhost') || url.startsWith('ipc://localhost')) {
            return Promise.reject(new Error('IPC custom protocol disabled'));
        }
        return nativeFetch(input, init);
    };
    const invoke = (channel, params = []) => window.__TAURI_INTERNALS__.invoke('ipc_invoke', { channel, args: params });
    const listen = (channel, callback) => {
        try {
            const handler = window.__TAURI_INTERNALS__.transformCallback((event) => {
                const payload = event && event.payload;
                const args = Array.isArray(payload) ? payload : [payload];
                try {
                    callback({}, ...args);
                } catch (error) {
                    console.error('[ipcRenderer]', channel, error);
                }
            });
            window.__TAURI_INTERNALS__.invoke('plugin:event|listen', {
                event: channel,
                target: { kind: 'Any' },
                handler
            }).catch((error) => console.warn('[ipcRenderer] listen failed', channel, error));
        } catch (error) {
            console.warn('[ipcRenderer] listen unavailable', channel, error);
        }
    };
    Object.defineProperty(window, 'ipcRenderer', {
        value: {
            invoke: (channel, ...params) => invoke(channel, params),
            on: (channel, callback) => listen(channel, callback)
        },
        configurable: false,
        writable: false
    });
})();
"#;

pub mod channel {
    pub const SHOW_WINDOW: &str = "ApplicationWindow::ShowWindow";
    pub const HIDE_WINDOW: &str = "ApplicationWindow::HideWindow";
    pub const MINIMIZE: &str = "ApplicationWindow::Minimize";
    pub const MAXIMIZE: &str = "ApplicationWindow::Maximize";
    pub const RESTORE: &str = "ApplicationWindow::Restore";
    pub const CLOSE: &str = "ApplicationWindow::Close";
    pub const OPEN_SPLASH: &str = "ApplicationWindow::OpenSplash";
    pub const CLOSE_SPLASH: &str = "ApplicationWindow::CloseSplash";
    pub const GET_VERSION: &str = "ApplicationWindow::GetVersion";
    pub const FOCUS_WEBSITE_WINDOW: &str = "ApplicationWindow::FocusWebsiteWindow";

    pub const FETCH_PROVIDER_INITIALIZE: &str = "FetchProvider::Initialize";
    pub const BLOAT_GUARD_INITIALIZE: &str = "BloatGuard::Initialize";

    pub const REMOTE_OPEN_WINDOW: &str = "RemoteBrowserWindowController::OpenWindow";
    pub const REMOTE_CLOSE_WINDOW: &str = "RemoteBrowserWindowController::CloseWindow";
    pub const REMOTE_SET_VISIBILITY: &str = "RemoteBrowserWindowController::SetVisibility";
    pub const REMOTE_EXECUTE_SCRIPT: &str = "RemoteBrowserWindowController::ExecuteScript";
    pub const REMOTE_SEND_DEBUG_COMMAND: &str = "RemoteBrowserWindowController::SendDebugCommand";
    pub const REMOTE_LOAD_URL: &str = "RemoteBrowserWindowController::LoadURL";
    pub const REMOTE_ON_DOM_READY: &str = "RemoteBrowserWindowController::OnDomReady";
    pub const REMOTE_ON_BEFORE_NAVIGATE: &str = "RemoteBrowserWindowController::OnBeforeNavigate";

    pub const RPC_STOP: &str = "RemoteProcedureCallManager::Stop";
    pub const RPC_RESTART: &str = "RemoteProcedureCallManager::Restart";

    pub const CLOUDFLARE_IMPORT_FROM_BROWSER: &str = "CloudFlareImport::ImportFromBrowser";
    pub const CLOUDFLARE_SET_CLEARANCE: &str = "CloudFlareImport::SetClearance";
    pub const CLOUDFLARE_TEST_CLEARANCE: &str = "CloudFlareImport::TestClearance";

    pub const UPDATE_CHECK: &str = "AppUpdate::Check";
    pub const UPDATE_DOWNLOAD_AND_INSTALL: &str = "AppUpdate::DownloadAndInstall";

    pub const DIAGNOSTICS_WRITE_LOG: &str = "Diagnostics::WriteLog";

    pub const FFMPEG_CHECK: &str = "Ffmpeg::Check";
    pub const FFMPEG_DOWNLOAD: &str = "Ffmpeg::Download";
    pub const FFMPEG_CANCEL: &str = "Ffmpeg::Cancel";
    pub const FFMPEG_OPEN_FOLDER: &str = "Ffmpeg::OpenFolder";
    pub const FFMPEG_CHOOSE_FOLDER: &str = "Ffmpeg::ChooseFolder";
    pub const FFMPEG_LIST_MEDIA: &str = "Ffmpeg::ListMedia";
    pub const FFMPEG_LOAD_QUEUE: &str = "Ffmpeg::LoadQueue";
    pub const FFMPEG_SAVE_QUEUE: &str = "Ffmpeg::SaveQueue";
    pub const FFMPEG_PROGRESS: &str = "Ffmpeg::Progress";
    pub const FFMPEG_COMPLETED: &str = "Ffmpeg::Completed";
}

#[cfg(test)]
mod tests {
    use super::channel;

    const CHANNELS_CONTRACT: &str = include_str!("../../../../app/src/ipc/Channels.ts");

    #[test]
    fn channels_exist_in_shared_contract() {
        let channels = [
            ("ShowWindow", channel::SHOW_WINDOW),
            ("HideWindow", channel::HIDE_WINDOW),
            ("Minimize", channel::MINIMIZE),
            ("Maximize", channel::MAXIMIZE),
            ("Restore", channel::RESTORE),
            ("Close", channel::CLOSE),
            ("OpenSplash", channel::OPEN_SPLASH),
            ("CloseSplash", channel::CLOSE_SPLASH),
            ("GetVersion", channel::GET_VERSION),
            ("FocusWebsiteWindow", channel::FOCUS_WEBSITE_WINDOW),
            (
                "FetchProvider::Initialize",
                channel::FETCH_PROVIDER_INITIALIZE,
            ),
            ("BloatGuard::Initialize", channel::BLOAT_GUARD_INITIALIZE),
            (
                "RemoteBrowserWindowController::OpenWindow",
                channel::REMOTE_OPEN_WINDOW,
            ),
            (
                "RemoteBrowserWindowController::CloseWindow",
                channel::REMOTE_CLOSE_WINDOW,
            ),
            (
                "RemoteBrowserWindowController::SetVisibility",
                channel::REMOTE_SET_VISIBILITY,
            ),
            (
                "RemoteBrowserWindowController::ExecuteScript",
                channel::REMOTE_EXECUTE_SCRIPT,
            ),
            (
                "RemoteBrowserWindowController::SendDebugCommand",
                channel::REMOTE_SEND_DEBUG_COMMAND,
            ),
            (
                "RemoteBrowserWindowController::LoadURL",
                channel::REMOTE_LOAD_URL,
            ),
            (
                "RemoteBrowserWindowController::OnDomReady",
                channel::REMOTE_ON_DOM_READY,
            ),
            (
                "RemoteBrowserWindowController::OnBeforeNavigate",
                channel::REMOTE_ON_BEFORE_NAVIGATE,
            ),
            ("RemoteProcedureCallManager::Stop", channel::RPC_STOP),
            ("RemoteProcedureCallManager::Restart", channel::RPC_RESTART),
            (
                "CloudFlareImport::ImportFromBrowser",
                channel::CLOUDFLARE_IMPORT_FROM_BROWSER,
            ),
            (
                "CloudFlareImport::SetClearance",
                channel::CLOUDFLARE_SET_CLEARANCE,
            ),
            (
                "CloudFlareImport::TestClearance",
                channel::CLOUDFLARE_TEST_CLEARANCE,
            ),
            ("AppUpdate::Check", channel::UPDATE_CHECK),
            (
                "AppUpdate::DownloadAndInstall",
                channel::UPDATE_DOWNLOAD_AND_INSTALL,
            ),
            ("Diagnostics::WriteLog", channel::DIAGNOSTICS_WRITE_LOG),
            ("Ffmpeg::Check", channel::FFMPEG_CHECK),
            ("Ffmpeg::Download", channel::FFMPEG_DOWNLOAD),
            ("Ffmpeg::Cancel", channel::FFMPEG_CANCEL),
            ("Ffmpeg::OpenFolder", channel::FFMPEG_OPEN_FOLDER),
            ("Ffmpeg::ChooseFolder", channel::FFMPEG_CHOOSE_FOLDER),
            ("Ffmpeg::ListMedia", channel::FFMPEG_LIST_MEDIA),
            ("Ffmpeg::LoadQueue", channel::FFMPEG_LOAD_QUEUE),
            ("Ffmpeg::SaveQueue", channel::FFMPEG_SAVE_QUEUE),
            ("Ffmpeg::Progress", channel::FFMPEG_PROGRESS),
            ("Ffmpeg::Completed", channel::FFMPEG_COMPLETED),
        ];
        for (name, value) in channels {
            assert!(
                CHANNELS_CONTRACT.contains(value),
                "le canal {name} ({value}) est absent de app/src/ipc/Channels.ts"
            );
        }
    }
}
