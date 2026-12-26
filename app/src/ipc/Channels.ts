// This file contains all channel definitions used by app(s) and web

/** Supported IPC Channels for interacting with the main application window. */
export namespace ApplicationWindow {

    /** Send from the Main process and received in the Render process. */
    export type Web = never;

    /** Send from the Render process and received in the Main process. */
    export enum App {
        /** Channel for IPC callback with signature: `() => Promise<void>` */
        ShowWindow = 'ApplicationWindow::ShowWindow',
        /** Channel for IPC callback with signature: `() => Promise<void>` */
        HideWindow = 'ApplicationWindow::HideWindow',
        /** Channel for IPC callback with signature: `() => Promise<void>` */
        Minimize = 'ApplicationWindow::Minimize',
        /** Channel for IPC callback with signature: `() => Promise<void>` */
        Maximize = 'ApplicationWindow::Maximize',
        /** Channel for IPC callback with signature: `() => Promise<void>` */
        Restore = 'ApplicationWindow::Restore',
        /** Channel for IPC callback with signature: `() => Promise<void>` */
        Close = 'ApplicationWindow::Close',
        /** Channel for IPC callback with signature: `(url: string) => Promise<void>` */
        OpenSplash = 'ApplicationWindow::OpenSplash',
        /** Channel for IPC callback with signature: `() => Promise<void>` */
        CloseSplash = 'ApplicationWindow::CloseSplash',
        /** Channel for IPC callback with signature: `() => Promise<string>` */
        GetVersion = 'ApplicationWindow::GetVersion',
        /** Channel for IPC callback with signature: `(url: string, exact?: boolean) => Promise<boolean>` */
        FocusWebsiteWindow = 'ApplicationWindow::FocusWebsiteWindow',
    };
}

/** Supported IPC Channels for interacting with the fetch provider. */
export namespace FetchProvider {

    /** Send from the Main process and received/processsed in the Render process. */
    export type Web = never;

    /** Send from the Render process and received/processsed in the Main process. */
    export enum App {
        /** Channel for IPC callback with signature: `(fetchApiSupportedPrefix: string) => Promise<void>` */
        Initialize = 'FetchProvider::Initialize',
    };
}

/** Supported IPC Channels for interacting with browser windows. */
export namespace RemoteBrowserWindowController {

    /** Send from the Main process and received in the Render process. */
    export enum Web {
        /** Channel for IPC callback with signature: `(windowID: number) => Promise<void>` */
        OnDomReady = 'RemoteBrowserWindowController::OnDomReady',
        /** Channel for IPC callback with signature: `(windowID: number, url: string, isMainFrame: boolean, isSameDocument: boolean) => Promise<void>` */
        OnBeforeNavigate = 'RemoteBrowserWindowController::OnBeforeNavigate',
        /** Channel for IPC callback with signature: `(windowID: number, level: string, message: string) => Promise<void>` */
        OnConsoleMessage = 'RemoteBrowserWindowController::OnConsoleMessage',
    };

    /** Send from the Render process and received in the Main process. */
    export enum App {
        /** Channel for IPC callback with signature: `(options: string) => Promise<number>` */
        OpenWindow = 'RemoteBrowserWindowController::OpenWindow',
        /** Channel for IPC callback with signature: `(windowID: number) => Promise<void>` */
        CloseWindow = 'RemoteBrowserWindowController::CloseWindow',
        /** Channel for IPC callback with signature: `(windowID: number, show: boolean) => Promise<void>` */
        SetVisibility = 'RemoteBrowserWindowController::SetVisibility',
        /** Channel for IPC callback with signature: `<T extends JSONElement>(windowID: number, script: string) => Promise<T>` */
        ExecuteScript = 'RemoteBrowserWindowController::ExecuteScript',
        /** Channel for IPC callback with signature: `<T extends void | JSONElement>(windowID: number, method: string, parameters?: JSONObject) => Promise<T>` */
        SendDebugCommand = 'RemoteBrowserWindowController::SendDebugCommand',
        /** Channel for IPC callback with signature: `(windowID: number, url: string, options: string) => Promise<void>` */
        LoadURL = 'RemoteBrowserWindowController::LoadURL',
    };
}

/** Supported IPC Channels for interacting with the RPC manager. */
export namespace RemoteProcedureCallManager {

    /**
     * Send from the Main process and received/processed in the Render process.
     * Send from the Background script and received/processsed in the Content script.
     */
    export type Web = never;

    /**
     * Send from the Render process and received/processed in the Main process.
     * Send from the Content script and received/processed in the Background script.
     */
    export const enum App {
        /** Channel for IPC callback with signature: `() => Promise<void>` */
        Stop = 'RemoteProcedureCallManager::Stop',
        /** Channel for IPC callback with signature: `(port: number, secret: string) => Promise<void>` */
        Restart = 'RemoteProcedureCallManager::Restart',
    };
}

/** Supported IPC Channels for interacting with the RPC contract callbacks. */
export namespace RemoteProcedureCallContract {

    /**
     * Send from the Main process and received/processed in the Render process.
     * Send from the Background script and received/processed in the Content script.
     */
    export const enum Web {
        /** Channel for IPC callback with signature: `(url: string) => Promise<void>` */
        LoadMediaContainerFromURL = 'RemoteProcedureCallContract::LoadMediaContainerFromURL',
    };

    /**
     * Send from the Render process and received/processed in the Main process.
     * Send from the Content script and received/procesed in the Background script.
     */
    export type App = never;
}

export namespace BloatGuard {

    /**
     * Send from the Main process and received/processed in the Render process.
     * Send from the Background script and received/processed in the Content script.
     */
    export type  Web = never;

    /**
     * Send from the Render process and received/processed in the Main process.
     * Send from the Content script and received/procesed in the Background script.
     */
    export const enum App {
        /** Channel for IPC callback with signature: `(patterns: string[]) => Promise<void>` */
        Initialize = 'BloatGuard::Initialize',
    }
}

/** Supported IPC Channels for checking for application updates. */
export namespace AppUpdate {

    /** Send from the Main process and received in the Render process. */
    export type Web = never;

    /** Send from the Render process and received in the Main process. */
    export enum App {
        /** Channel for IPC callback with signature: `() => Promise<{ version: string, url: string, notes: string } | null>` */
        Check = 'AppUpdate::Check',
        /** Channel for IPC callback with signature: `(version: string) => Promise<string>` */
        DownloadAndInstall = 'AppUpdate::DownloadAndInstall',
    }
}

/** Supported IPC Channels for importing a Cloudflare clearance cookie into the app session. */
export namespace CloudFlareImport {

    /** Send from the Main process and received in the Render process. */
    export type Web = never;

    /** Send from the Render process and received in the Main process. */
    export enum App {
        /** Channel for IPC callback with signature: `(host: string) => Promise<string>` */
        ImportFromBrowser = 'CloudFlareImport::ImportFromBrowser',
        /** Channel for IPC callback with signature: `(host: string, value: string) => Promise<string>` */
        SetClearance = 'CloudFlareImport::SetClearance',
        /** Channel for IPC callback with signature: `(host: string) => Promise<string>` */
        TestClearance = 'CloudFlareImport::TestClearance',
    }
}
/** Supported IPC Channels for writing diagnostic log lines into the app's userData directory. */
export namespace Diagnostics {

    /** Send from the Main process and received in the Render process. */
    export type Web = never;

    /** Send from the Render process and received in the Main process. */
    export enum App {
        /** Channel for IPC callback with signature: `(message: string) => Promise<void>` */
        WriteLog = 'Diagnostics::WriteLog',
    }
}

/** Supported IPC Channels for the bundled ffmpeg downloader (Rust variant). */
export namespace Ffmpeg {

    /** Send from the Main process and received in the Render process. */
    export enum Web {
        /** Channel for download progress events, payload: `{ id: string, bytes?: number, timeSeconds?: number, speed?: string }` */
        Progress = 'Ffmpeg::Progress',
        /** Channel for download completion events, payload: `{ id: string, ok: boolean, cancelled: boolean, outputPath?: string, error?: string, retryable?: boolean }` */
        Completed = 'Ffmpeg::Completed',
    }

    /** Send from the Render process and received in the Main process. */
    export enum App {
        /** Channel for IPC callback with signature: `() => Promise<{ available: boolean, path?: string, version?: string, downloadDirectory: string, error?: string }>` */
        Check = 'Ffmpeg::Check',
        /** Channel for IPC callback with signature: `(id: string, url: string, folder: string, fileName: string) => Promise<{ id: string, outputPath: string }>` */
        Download = 'Ffmpeg::Download',
        /** Channel for IPC callback with signature: `(id: string) => Promise<void>` */
        Cancel = 'Ffmpeg::Cancel',
        /** Channel for IPC callback with signature: `(folder: string) => Promise<void>` */
        OpenFolder = 'Ffmpeg::OpenFolder',
        /** Channel for IPC callback with signature: `() => Promise<{ cancelled: boolean, downloadDirectory: string }>` */
        ChooseFolder = 'Ffmpeg::ChooseFolder',
        /** Channel for IPC callback with signature: `() => Promise<{ files: { path: string, name: string, size: number, folder: string }[] }>` */
        ListMedia = 'Ffmpeg::ListMedia',
        /** Channel for IPC callback with signature: `() => Promise<string | null>` */
        LoadQueue = 'Ffmpeg::LoadQueue',
        /** Channel for IPC callback with signature: `(data: string) => Promise<void>` */
        SaveQueue = 'Ffmpeg::SaveQueue',
    }
}