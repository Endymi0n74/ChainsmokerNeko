import path from 'node:path';
import { app, BrowserWindow } from 'electron';
import type { IPC, Callback } from './InterProcessCommunication';
import { ApplicationWindow as Channels } from '../../../src/ipc/Channels';

export class ApplicationWindow extends BrowserWindow {

    private splash?: BrowserWindow = undefined;

    public async RegisterChannels(ipc: IPC<Channels.Web, Channels.App>) {
        // TODO: Prevent duplicate registrations
        ipc.Listen(Channels.App.ShowWindow, super.show.bind(this) as Callback);
        ipc.Listen(Channels.App.HideWindow, super.hide.bind(this) as Callback);
        ipc.Listen(Channels.App.Minimize, super.minimize.bind(this) as Callback);
        ipc.Listen(Channels.App.Maximize, super.maximize.bind(this) as Callback);
        ipc.Listen(Channels.App.Restore, this.Restore.bind(this) as Callback);
        ipc.Listen(Channels.App.Close, super.close.bind(this) as Callback);
        ipc.Listen(Channels.App.OpenSplash, this.OpenSplash.bind(this) as Callback);
        ipc.Listen(Channels.App.CloseSplash, this.CloseSplash.bind(this) as Callback);
        ipc.Listen<string>(Channels.App.GetVersion, async () => app.getVersion());
        ipc.Listen<boolean>(Channels.App.FocusWebsiteWindow, this.FocusWebsiteWindow.bind(this) as Callback<boolean>);
    }

    /**
     * Brings a visible window of the given website to the front. A cross-origin window cannot
     * reliably focus itself from the renderer, so reuse asks the main process; matching on the
     * origin also covers a challenge window opened outside the frontend registry. With `exact`,
     * only the requested address is accepted, which is used to recover a secondary pasted-link window.
     */
    private async FocusWebsiteWindow(url: string, exact = false): Promise<boolean> {
        let target: URL;
        try {
            target = new URL(url);
        } catch {
            return false;
        }
        const candidates = BrowserWindow.getAllWindows()
            // A minimized window may report itself invisible on some platforms; it can still be restored.
            .filter(candidate => candidate !== this && !candidate.isDestroyed() && (candidate.isVisible() || candidate.isMinimized()))
            .map(candidate => {
                try {
                    return { window: candidate, url: new URL(candidate.webContents.getURL()) };
                } catch {
                    return undefined;
                }
            })
            .filter((entry): entry is { window: BrowserWindow; url: URL } => !!entry);
        // Prefer the exact page; the origin is the fallback when the site redirected the window.
        const window = (exact
            ? candidates.find(entry => entry.url.href === target.href)
            : candidates.find(entry => entry.url.href === target.href)
                ?? candidates.find(entry => entry.url.origin === target.origin))?.window;
        if (!window) return false;
        if (window.isMinimized()) window.restore();
        window.show();
        window.focus();
        return true;
    }

    private async Restore() {
        if (super.isMinimized()) super.restore();
        if (super.isMaximized()) super.unmaximize();
    }

    private async OpenSplash(url: string) {
        if(!this.splash || this.splash.isDestroyed()) {
            this.splash = undefined;
            this.splash = new BrowserWindow({
                width: 416,
                height: 520,
                center: true,
                frame: false,
                transparent: true,
                webPreferences: {
                    webSecurity: true,
                    nodeIntegration: false,
                    contextIsolation: true,
                    allowRunningInsecureContent: false,
                    preload: path.resolve(app.getAppPath(), 'preload.js'),
                },
            });
            this.splash.setTitle(`ChainsmokerNeko v${app.getVersion()}`);
            this.splash.removeMenu();
            this.splash.setMenu(null);
            this.splash.setMenuBarVisibility(false);
            this.splash.on('closed', () => {
                this.splash = undefined;
                super.show();
            });
        }
        return this.splash?.loadURL(url);
    }

    private async CloseSplash() {
        this.splash?.close();
    }
}