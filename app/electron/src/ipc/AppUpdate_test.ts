import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { app, shell } from 'electron';
import type { IPC } from './InterProcessCommunication';
import { AppUpdate, CompareVersions, CreatePosixUpdateScript, CreateWindowsUpdateScript, EscapeWindowsBatch, QuotePosixArgument, QuoteWindowsArgument, UPDATE_CHECK_INTERVAL_MS, UpdateScriptPath, UpdateTempDirectory, type IUpdateInfo } from './AppUpdate';
import { AppUpdate as Channels } from '../../../src/ipc/Channels';

vi.mock('node:child_process', () => ({
    execFile: vi.fn((_file: string, _args: string[], callback: (error: Error | null, stdout: string, stderr: string) => void) => callback(null, '', '')),
}));

vi.mock('electron', () => ({
    app: {
        getVersion: vi.fn(() => '0.1.10'),
        getAppPath: vi.fn(() => '/tmp/hakuneko-app'),
        getPath: vi.fn(() => '/tmp/hakuneko-temp'),
        quit: vi.fn(),
    },
    shell: {
        openPath: vi.fn(async () => ''),
    },
}));

class TestFixture {

    public readonly mockIPC = {
        Listen: vi.fn(),
    } as unknown as IPC<Channels.Web, Channels.App>;

    public CreateTestee(): AppUpdate {
        return new AppUpdate(this.mockIPC);
    }

    public GetHandler(): () => Promise<IUpdateInfo | null> {
        const call = vi.mocked(this.mockIPC.Listen).mock.calls.find(([channel]) => channel === Channels.App.Check);
        return call?.[1] as () => Promise<IUpdateInfo | null>;
    }

    public GetDownloadHandler(): (version: string) => Promise<string> {
        const call = vi.mocked(this.mockIPC.Listen).mock.calls.find(([channel]) => channel === Channels.App.DownloadAndInstall);
        return call?.[1] as (version: string) => Promise<string>;
    }
}

let userDataDir: string;
let tempRoot: string;

beforeEach(async () => {
    userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'hakuneko-appupdate-'));
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'hakuneko-appupdate-temp-'));
    vi.mocked(app.getAppPath).mockReturnValue(userDataDir);
    vi.mocked(app.getVersion).mockReturnValue('0.1.10');
    vi.mocked(app.getPath).mockReturnValue(tempRoot);
    vi.mocked(app.quit).mockClear();
    vi.mocked(shell.openPath).mockReset();
    vi.mocked(shell.openPath).mockResolvedValue('');
    await fs.writeFile(path.join(userDataDir, 'package.json'), JSON.stringify({ repository: 'Endymi0n74/ChainsmokerNeko' }), 'utf-8');
});

afterEach(async () => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    await fs.rm(userDataDir, { recursive: true, force: true });
    await fs.rm(tempRoot, { recursive: true, force: true });
});

describe('CompareVersions', () => {

    it('Should compare numeric segments', () => {
        expect(CompareVersions('0.1.10', '2.0.0')).toBeLessThan(0);
        expect(CompareVersions('2.0.0', '0.1.10')).toBeGreaterThan(0);
        expect(CompareVersions('2.0.0', '2.0.0')).toBe(0);
    });

    it('Should ignore a leading v', () => {
        expect(CompareVersions('v2.0.0', '2.0.0')).toBe(0);
        expect(CompareVersions('v2.0.1', '2.0.0')).toBeGreaterThan(0);
    });

    it('Should handle different segment counts', () => {
        expect(CompareVersions('2', '1.9.9')).toBeGreaterThan(0);
        expect(CompareVersions('2.0', '2.0.1')).toBeLessThan(0);
    });
});

describe('Update scripts', () => {

    it('Should keep the update script outside the directory it removes', () => {
        const tempRoot = path.resolve('/tmp');
        const tmpDir = UpdateTempDirectory(tempRoot, '2.0.0');
        const windowsScript = UpdateScriptPath(tempRoot, '2.0.0', 'win32');
        const posixScript = UpdateScriptPath(tempRoot, '2.0.0', 'linux');
        expect(windowsScript).toBe(path.join(tempRoot, 'chainsmokerneko-update-2.0.0.bat'));
        expect(posixScript).toBe(path.join(tempRoot, 'chainsmokerneko-update-2.0.0.sh'));
        expect(path.relative(tmpDir, windowsScript).startsWith('..'), 'cmd.exe aborts a batch deleted with its directory').toBe(true);
        expect(path.relative(tmpDir, posixScript).startsWith('..')).toBe(true);
    });

    it('Should remove the temp directory before restarting the application', () => {
        const script = CreateWindowsUpdateScript('C:\\temp\\u\\extracted', 'D:\\app', 'C:\\temp\\u', 'D:\\app\\ChainsmokerNeko.exe', []);
        const lines = script.split('\r\n');
        const rmdir = lines.findIndex(line => line.startsWith('rmdir /S /Q'));
        const start = lines.findIndex(line => line.startsWith('start ""'));
        const selfDelete = lines.findIndex(line => line === '(goto) 2>nul & del "%~f0"');
        expect(rmdir).toBeGreaterThan(-1);
        expect(start).toBeGreaterThan(rmdir);
        expect(selfDelete).toBeGreaterThan(start);
        expect(lines[start]).toBe('start "" "D:\\app\\ChainsmokerNeko.exe"');
        expect(script.endsWith('\r\n')).toBe(true);
    });

    it('Should pass the original arguments to the restarted instance', () => {
        const script = CreateWindowsUpdateScript('C:\\tmp\\e', 'D:\\app', 'C:\\tmp\\u', 'D:\\app\\ChainsmokerNeko.exe', ['--user-data-dir=D:\\test profile', '--remote-debugging-port=9333']);
        expect(script).toContain('start "" "D:\\app\\ChainsmokerNeko.exe" "--user-data-dir=D:\\test profile" "--remote-debugging-port=9333"\r\n');
        const posix = CreatePosixUpdateScript('/tmp/e', '/app', '/tmp/u', '/app/ChainsmokerNeko', ['--origin=https://example.org']);
        expect(posix).toContain('"/app/ChainsmokerNeko" \'--origin=https://example.org\' &\n');
        expect(posix.endsWith('rm -- "$0"\n')).toBe(true);
    });

    it('Should quote arguments for the restarted command line', () => {
        expect(QuoteWindowsArgument('--plain=1')).toBe('"--plain=1"');
        expect(QuoteWindowsArgument('')).toBe('""');
        expect(QuoteWindowsArgument('--user-data-dir=C:\\test profile')).toBe('"--user-data-dir=C:\\test profile"');
        expect(QuoteWindowsArgument('a"b')).toBe('"a\\"b"');
        expect(QuoteWindowsArgument('C:\\dir with space\\')).toBe('"C:\\dir with space\\\\"');
        expect(QuotePosixArgument("it's")).toBe("'it'\\''s'");
        expect(QuotePosixArgument('plain')).toBe("'plain'");
    });

    it('Should escape percent signs so cmd.exe does not expand variables', () => {
        expect(EscapeWindowsBatch('100%TEMP%value')).toBe('100%%TEMP%%value');
        const script = CreateWindowsUpdateScript('C:\\tmp\\100%\\e', 'D:\\app', 'C:\\tmp\\u', 'D:\\app\\Smoke%TEMP%.exe', ['--odd=100%TEMP%value', '--quoted=50% off']);
        expect(script).toContain('xcopy /E /I /Y "C:\\tmp\\100%%\\e" "D:\\app"\r\n');
        expect(script).toContain('start "" "D:\\app\\Smoke%%TEMP%%.exe" "--odd=100%%TEMP%%value" "--quoted=50%% off"\r\n');
    });

    it('Should quote arguments with cmd.exe metacharacters', () => {
        expect(QuoteWindowsArgument('--foo=a&b')).toBe('"--foo=a&b"');
        expect(QuoteWindowsArgument('x|y')).toBe('"x|y"');
        expect(QuoteWindowsArgument('--x=a<b>c^d')).toBe('"--x=a<b>c^d"');
        const script = CreateWindowsUpdateScript('C:\\tmp\\e', 'D:\\app', 'C:\\tmp\\u', 'D:\\app\\ChainsmokerNeko.exe', ['--foo=a&b', 'x|y', '--plain=1', '--x=50%&a|b']);
        expect(script).toContain('start "" "D:\\app\\ChainsmokerNeko.exe" "--foo=a&b" "x|y" "--plain=1" "--x=50%%&a|b"\r\n');
    });
});

describe('AppUpdate', () => {

    it('Should register the Check channel', () => {
        const fixture = new TestFixture();
        const testee = fixture.CreateTestee();
        expect(testee).toBeDefined();
        expect(fixture.mockIPC.Listen).toHaveBeenCalledWith(Channels.App.Check, expect.any(Function));
    });

    it('Should return the update when the latest release is newer', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => ({
            ok: true,
            json: async () => ({ tag_name: '2.0.0', html_url: 'https://github.com/Endymi0n74/ChainsmokerNeko/releases/tag/2.0.0', body: 'notes' }),
        })));
        const fixture = new TestFixture();
        fixture.CreateTestee();

        await expect(fixture.GetHandler()()).resolves.toEqual({
            version: '2.0.0',
            url: 'https://github.com/Endymi0n74/ChainsmokerNeko/releases/tag/2.0.0',
            notes: 'notes',
        });
    });

    it('Should return null when the latest release is not newer', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => ({
            ok: true,
            json: async () => ({ tag_name: '0.1.10', html_url: 'https://example.org', body: '' }),
        })));
        const fixture = new TestFixture();
        fixture.CreateTestee();

        await expect(fixture.GetHandler()()).resolves.toBeNull();
    });

    it('Should return null on a non-OK response', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, json: async () => ({}) })));
        const fixture = new TestFixture();
        fixture.CreateTestee();

        await expect(fixture.GetHandler()()).resolves.toBeNull();
    });

    it('Should return null on network failure', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
        const fixture = new TestFixture();
        fixture.CreateTestee();

        await expect(fixture.GetHandler()()).resolves.toBeNull();
    });

    it('Should query the update service at most once per hour', async () => {
        vi.useFakeTimers();
        const fetchMock = vi.fn(async () => ({
            ok: true,
            json: async () => ({ tag_name: '2.0.0', html_url: 'https://example.org', body: '' }),
        }));
        vi.stubGlobal('fetch', fetchMock);
        const fixture = new TestFixture();
        fixture.CreateTestee();
        const handler = fixture.GetHandler();

        await expect(handler()).resolves.toMatchObject({ version: '2.0.0' });
        await expect(handler()).resolves.toMatchObject({ version: '2.0.0' });
        expect(fetchMock, 'every trigger inside the hour shares the single request').toHaveBeenCalledTimes(1);

        vi.setSystemTime(Date.now() + UPDATE_CHECK_INTERVAL_MS - 1_000);
        await expect(handler()).resolves.toMatchObject({ version: '2.0.0' });
        expect(fetchMock, 'still inside the hourly window').toHaveBeenCalledTimes(1);

        vi.setSystemTime(Date.now() + 2_000);
        await expect(handler()).resolves.toMatchObject({ version: '2.0.0' });
        expect(fetchMock, 'the window has elapsed, the service is queried again').toHaveBeenCalledTimes(2);
    });

    it('Should let a failed attempt consume the hourly budget instead of inviting a retry storm', async () => {
        vi.useFakeTimers();
        const fetchMock = vi.fn(async () => { throw new Error('offline'); });
        vi.stubGlobal('fetch', fetchMock);
        const fixture = new TestFixture();
        fixture.CreateTestee();
        const handler = fixture.GetHandler();

        await expect(handler()).resolves.toBeNull();
        await expect(handler()).resolves.toBeNull();
        expect(fetchMock, 'a failing service is not hammered').toHaveBeenCalledTimes(1);

        vi.setSystemTime(Date.now() + UPDATE_CHECK_INTERVAL_MS + 1_000);
        await expect(handler()).resolves.toBeNull();
        expect(fetchMock, 'the next attempt is allowed once the hour has elapsed').toHaveBeenCalledTimes(2);
    });

    it('Should serve concurrent callers from one single in-flight request', async () => {
        const fetchMock = vi.fn(async () => ({
            ok: true,
            json: async () => ({ tag_name: '2.0.0', html_url: 'https://example.org', body: '' }),
        }));
        vi.stubGlobal('fetch', fetchMock);
        const fixture = new TestFixture();
        fixture.CreateTestee();
        const handler = fixture.GetHandler();

        const [first, second] = await Promise.all([handler(), handler()]);
        expect(first).toEqual(second);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('Should check the fork even when the manifest points to another repository', async () => {
        await fs.writeFile(path.join(userDataDir, 'package.json'), JSON.stringify({ repository: 'manga-download/haruneko' }), 'utf-8');
        const fetchMock = vi.fn(async () => ({
            ok: true,
            json: async () => ({ tag_name: '2.0.0', html_url: 'https://github.com/Endymi0n74/ChainsmokerNeko/releases/tag/2.0.0', body: '' }),
        }));
        vi.stubGlobal('fetch', fetchMock);
        const fixture = new TestFixture();
        fixture.CreateTestee();

        await expect(fixture.GetHandler()()).resolves.toMatchObject({ version: '2.0.0' });
        expect(fetchMock).toHaveBeenCalledWith(
            'https://api.github.com/repos/Endymi0n74/ChainsmokerNeko/releases/latest',
            expect.anything(),
        );
    });

    it('Should check the fork when the manifest carries no repository', async () => {
        await fs.writeFile(path.join(userDataDir, 'package.json'), JSON.stringify({}), 'utf-8');
        const fetchMock = vi.fn(async () => ({ ok: false, json: async () => ({}) }));
        vi.stubGlobal('fetch', fetchMock);
        const fixture = new TestFixture();
        fixture.CreateTestee();

        await expect(fixture.GetHandler()()).resolves.toBeNull();
        expect(fetchMock).toHaveBeenCalledWith(
            'https://api.github.com/repos/Endymi0n74/ChainsmokerNeko/releases/latest',
            expect.anything(),
        );
    });

    it('Should download the archive from the fork whatever the manifest says', async () => {
        await fs.writeFile(path.join(userDataDir, 'package.json'), JSON.stringify({ repository: 'manga-download/haruneko' }), 'utf-8');
        const fetchMock = vi.fn(async () => ({ ok: false, status: 404 }));
        vi.stubGlobal('fetch', fetchMock);
        const fixture = new TestFixture();
        fixture.CreateTestee();

        await expect(fixture.GetDownloadHandler()('2.0.0')).resolves.toBe('Error: download failed (404)');
        const platformMap: Record<string, string> = { win32: 'win32-x64', darwin: 'darwin-x64', linux: 'linux-x64' };
        const platform = platformMap[process.platform];
        expect(fetchMock).toHaveBeenCalledWith(
            `https://github.com/Endymi0n74/ChainsmokerNeko/releases/download/2.0.0/ChainsmokerNeko-v2.0.0-${platform}.zip`,
            expect.anything(),
        );
    });

    it('Should write the restart script outside the removed temp directory and open it', async () => {
        vi.useFakeTimers();
        const version = '2.0.0';
        const platform = { win32: 'win32-x64', darwin: 'darwin-x64' }[process.platform as string] ?? 'linux-x64';
        const tmpDir = UpdateTempDirectory(tempRoot, version);
        await fs.mkdir(path.join(tmpDir, 'extracted', `ChainsmokerNeko-v${version}-${platform}`), { recursive: true });
        vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) })));
        const fixture = new TestFixture();
        fixture.CreateTestee();

        await expect(fixture.GetDownloadHandler()(version)).resolves.toBe('Updating... The app will restart automatically.');

        const scriptPath = UpdateScriptPath(tempRoot, version);
        expect(path.relative(tmpDir, scriptPath).startsWith('..'), 'the script must survive the removal of tmpDir').toBe(true);
        const content = await fs.readFile(scriptPath, 'utf-8');
        expect(content.length).toBeGreaterThan(0);
        expect(shell.openPath).toHaveBeenCalledWith(scriptPath);
        expect(app.quit).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1000);
        expect(app.quit).toHaveBeenCalledTimes(1);
    });

    it('Should report an error when the restart script cannot be opened', async () => {
        const version = '2.0.0';
        const platform = { win32: 'win32-x64', darwin: 'darwin-x64' }[process.platform as string] ?? 'linux-x64';
        const tmpDir = UpdateTempDirectory(tempRoot, version);
        await fs.mkdir(path.join(tmpDir, 'extracted', `ChainsmokerNeko-v${version}-${platform}`), { recursive: true });
        vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) })));
        vi.mocked(shell.openPath).mockResolvedValue('Access is denied');
        const fixture = new TestFixture();
        fixture.CreateTestee();

        await expect(fixture.GetDownloadHandler()(version)).resolves.toBe('Error: Access is denied');
        expect(app.quit).not.toHaveBeenCalled();
    });
});
