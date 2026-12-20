import path from 'path';
import fs from 'fs/promises';
import http from 'http';
import { app } from 'electron';
import { Command } from 'commander';
import { IPC } from './ipc/InterProcessCommunication';
import { ApplicationWindow } from './ipc/ApplicationWindow';
import { FetchProvider } from './ipc/FetchProvider';
import { InitializeMenu } from './Menu';
import { BloatGuard } from './ipc/BloatGuard';
import { RemoteBrowserWindowController } from './ipc/RemoteBrowserWindow';
import { CloudFlareImport } from './ipc/CloudFlareImport';
import { CloudFlareSession } from './ipc/CloudFlareSession';
import { StripProductTokens } from './ipc/UserAgent';
import { CloudFlareRenewal } from './ipc/CloudFlareRenewal';
import { AppUpdate } from './ipc/AppUpdate';
import Diagnostics from './ipc/Diagnostics';
import { MigrateLegacyOriginStorage } from './ipc/OriginStorageMigration';
import { AppendTrace, IsChallengeTrace } from './ipc/DiagnosticsTrace';
import { RPCServer } from '../../src/rpc/Server';
import { RemoteProcedureCallManager } from './ipc/RemoteProcedureCallManager';
import { RemoteProcedureCallContract } from './ipc/RemoteProcedureCallContract';

process.env['ELECTRON_DISABLE_SECURITY_WARNINGS'] = 'true';

type CLIOptions = {
    origin?: string;
}

app.commandLine.appendSwitch('allow-running-insecure-content');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

function ParseCLI(): CLIOptions {
    try {
        const argv = new Command()
            .allowUnknownOption(true)
            .allowExcessArguments(true)
            .option('--origin [url]', 'custom location from which the web-app shall be loaded')
            .parse(process.argv, { from: 'electron' });
        return argv.opts();
    } catch {
        return {};
    }
}

type Manifest = {
    url: string;
    'user-agent': undefined | string;
    'user-data-dir': undefined | string;
};

async function LoadManifest(): Promise<Manifest> {
    const file = path.resolve(app.getAppPath(), 'package.json');
    const content = await fs.readFile(path.normalize(file), { encoding: 'utf-8' });
    return JSON.parse(content) as Manifest;
}

async function SetupUserDataDirectory(manifest: Manifest): Promise<void> {
    const userDataDir = manifest['user-data-dir'];
    if (userDataDir) {
        app.setPath('userData', path.isAbsolute(userDataDir) ? userDataDir : path.resolve(path.dirname(app.getPath('exe')), userDataDir));
    }
}

async function CreateApplicationWindow(): Promise<ApplicationWindow> {
    const win = new ApplicationWindow({
        show: false,
        width: 1280,
        height: 800,
        center: true,
        frame: false,
        transparent: true,
        webPreferences: {
            sandbox: false,
            webSecurity: false,
            contextIsolation: true,
            nodeIntegration: false,
            nodeIntegrationInWorker: false,
            nodeIntegrationInSubFrames: false,
            disableBlinkFeatures: 'AutomationControlled',
            preload: path.resolve(app.getAppPath(), 'preload.js'),
        },
    });

    win.setMenuBarVisibility(false);
    win.on('closed', () => app.quit());

    // The engine (challenge poller, connector warm-up) runs in THIS renderer: without this
    // hook its `[JapScan]` / `[KUMO]` lines only ever live in the DevTools console and vanish
    // with the window, which leaves a challenge that never resolved undiagnosable. The remote
    // challenge windows write through the same helper, so one file holds the whole attempt.
    win.webContents.on('console-message', details => {
        if (IsChallengeTrace(details.message, details.level)) {
            void AppendTrace('App', details.message, details.level);
        }
    });

    return win;
}

function CheckHostPermission(url: string, appURI: URL) {
    try {
        return new URL(url).hostname === appURI.hostname;
    } catch {
        return false;
    }
}

function UpdatePermissions(session: Electron.Session, appURI: URL) {
    session.setPermissionCheckHandler((_webContents, _permission, requestingOrigin) => CheckHostPermission(requestingOrigin, appURI));
    session.setPermissionRequestHandler((_webContents, _permission, callback, details) => callback(CheckHostPermission(details.requestingUrl, appURI)));
    session.on('file-system-access-restricted', (_event, details, callback) => callback(CheckHostPermission(details.origin, appURI) ? 'allow' : 'deny'));
}

// FIX: a random port (listen(0)) changes the web-app origin on every launch, which resets
// IndexedDB/localStorage/cookies (settings, bookmarks, cf_clearance) between runs.
// Bind to a stable port so the origin http://127.0.0.1:<port> persists across launches,
// with a small fallback range in case the preferred port is already taken.
// 64211 is the preferred local port: it keeps the origin used when 3.0.51 fell back from
// 64210, and the first-start migration copies the data saved under 64210. If 64211 is busy,
// the next ports of the range are tried, then a system-assigned port remains the last resort.
const LocalServerPort = 64211;
const LocalServerPortRange = 16;

async function startLocalServer(webRoot: string): Promise<string> {
    const mimeTypes: Record<string, string> = {
        '.html': 'text/html; charset=utf-8',
        '.js': 'application/javascript; charset=utf-8',
        '.mjs': 'application/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.json': 'application/json',
        '.webp': 'image/webp',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.svg': 'image/svg+xml',
        '.woff2': 'font/woff2',
        '.ico': 'image/x-icon',
    };

    const server = http.createServer(async (req, res) => {
        try {
            let reqPath = decodeURIComponent(req.url || '/');
            if (reqPath.includes('..')) {
                res.writeHead(403);
                res.end();
                return;
            }

            let filePath = path.join(webRoot, reqPath);
            const stat = await fs.stat(filePath).catch(() => null);
            if (stat?.isDirectory()) {
                filePath = path.join(filePath, 'index.html');
            }

            const data = await fs.readFile(filePath);
            const ext = path.extname(filePath).toLowerCase();

            res.writeHead(200, {
                'Content-Type': mimeTypes[ext] || 'application/octet-stream',
                'Access-Control-Allow-Origin': '*',
                'Service-Worker-Allowed': '/',
            });
            res.end(data);
        } catch {
            res.writeHead(404);
            res.end();
        }
    });

    for (let attempt = 0; attempt <= LocalServerPortRange; attempt++) {
        const port = attempt < LocalServerPortRange ? LocalServerPort + attempt : 0;
        try {
            const url = await new Promise<string>((resolve, reject) => {
                const onError = (error: NodeJS.ErrnoException) => {
                    server.off('listening', onListening);
                    reject(error);
                };
                const onListening = () => {
                    server.off('error', onError);
                    const addr = server.address();
                    if (addr && typeof addr === 'object') {
                        resolve(`http://127.0.0.1:${addr.port}`);
                    } else {
                        reject(new Error('failed to resolve local server address'));
                    }
                };
                server.once('error', onError);
                server.once('listening', onListening);
                server.listen(port, '127.0.0.1');
            });
            console.log(`[LocalServer] ${webRoot} → ${url}`);
            return url;
        } catch (error) {
            // Windows reports EACCES (not EADDRINUSE) when another process already bound the port on
            // 0.0.0.0 or reserved it: treat it as a busy port and try the next one instead of aborting.
            const code = (error as NodeJS.ErrnoException).code;
            const busy = code === 'EADDRINUSE' || code === 'EACCES';
            if (attempt >= LocalServerPortRange || !busy) {
                throw error;
            }
            console.warn(`[LocalServer] port ${port} unavailable (${code}), trying next`);
        }
    }
    throw new Error('unable to start local server');
}

async function OpenWindow(): Promise<void> {
    try {
        InitializeMenu();
        const argv = ParseCLI();
        const manifest = await LoadManifest();
        await SetupUserDataDirectory(manifest);
        // Chromium's UA announces this application and `Electron/<version>`; no browser sends
        // either, and Cloudflare's bot management answers such a client with an endless managed
        // challenge: the clearance is issued, the challenge page reloads itself, and the reload is
        // challenged again - the reported "I validate and it comes back" (see UserAgent.ts).
        const productTokens = [ `${app.getName()}/${app.getVersion()}`, `Electron/${process.versions.electron}` ];
        app.userAgentFallback = manifest['user-agent'] ?? StripProductTokens(app.userAgentFallback, productTokens);
        await app.whenReady();
        // Restore cf_clearance cookies persisted by the previous session so Cloudflare-
        // protected sites are already warm on the first listing after a restart.
        await CloudFlareSession.Install();
        // Keep the main window alive before the migration creates and destroys its hidden window:
        // Electron quits when the last window closes, so the migration must never run with zero windows.
        const win = await CreateApplicationWindow();

        let rawUrl = argv.origin ?? manifest.url ?? 'about:blank';

        // Si c'est un chemin local (./web/...), lancer un serveur HTTP
        if (!rawUrl.match(/^(https?|file|about):/i)) {
            const webRoot = path.resolve(app.getAppPath(), rawUrl.replace(/\/index\.html$/, '').replace(/^\.\//, ''));
            rawUrl = await startLocalServer(webRoot);
        }

        const uri = new URL(rawUrl);
        let migration: Awaited<ReturnType<typeof MigrateLegacyOriginStorage>> = undefined;
        try {
            migration = await MigrateLegacyOriginStorage(uri.origin);
        } catch(error) {
            console.warn('[OriginMigration] unexpected failure:', error);
        }
        // Identify the running build in the persisted trace: a reported symptom can only be
        // matched to a build when its version is written down (the UI shows it too, but only
        // the log survives the session). Diagnostics must never break the boot.
        const startupTrace = `[${new Date().toISOString()}] [startup] ChainsmokerNeko ${app.getVersion()}\n`
            + (migration ? `[${new Date().toISOString()}] [startup] origin migration ${migration.status}: ${migration.sources.join(', ')} -> ${migration.target} ${JSON.stringify(migration.summary)}\n` : '');
        void fs.appendFile(path.join(app.getPath('userData'), 'diagnostics.log'), startupTrace, 'utf-8').catch(() => undefined);
        // Periodically re-validate the restored clearances in the background and
        // silently re-warm the ones Cloudflare has revoked (no window flashes).
        CloudFlareRenewal.Install();
        UpdatePermissions(win.webContents.session, uri);
        const ipc = new IPC(win.webContents);
        const rpc = new RPCServer('/hakuneko', new RemoteProcedureCallContract(ipc, win.webContents));
        new RemoteProcedureCallManager(rpc, ipc);
        new FetchProvider(ipc, win.webContents);
        new RemoteBrowserWindowController(ipc);
        new CloudFlareImport(ipc);
        new AppUpdate(ipc);
        new BloatGuard(ipc, win.webContents);
        new Diagnostics(ipc);
        win.RegisterChannels(ipc);
        // Announce the capture in the trace itself: a reported run without a single [JapScan] /
        // [KUMO] line next to this one means the failure happened before any challenge work.
        void AppendTrace('App', `renderer console capture armed for ${ app.getVersion() }`, 'info');
        await win.loadURL(uri.href).catch(error => console.warn(error));
    } catch(error) {
        console.error(error);
        app.quit();
    }
}

OpenWindow();
