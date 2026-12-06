import { vi, describe, it, expect } from 'vitest';
import { app } from 'electron';
import type { IPC, Callback } from './InterProcessCommunication';
import { ApplicationWindow as Channels } from '../../../src/ipc/Channels';
import { ApplicationWindow } from './ApplicationWindow';

vi.mock('electron', () => {
    return {
        app: {
            getVersion: vi.fn(() => '0.1.0'),
        },
        BrowserWindow: class {
            public static allWindows: unknown[] = [];
            public static getAllWindows() { return this.allWindows; }
            public show() { /* mock */ }
            public hide() { /* mock */ }
            public minimize() { /* mock */ }
            public maximize() { /* mock */ }
            public restore() { /* mock */ }
            public close() { /* mock */ }
            public isMinimized() { return false; }
            public isMaximized() { return false; }
            public isDestroyed() { return false; }
            public isVisible() { return true; }
            public unmaximize() { /* mock */ }
            public removeMenu() { /* mock */ }
            public setMenu() { /* mock */ }
            public setMenuBarVisibility() { /* mock */ }
            public loadURL() { return Promise.resolve(); }
            public on() { /* mock */ }
        },
    };
});

class TestFixture {

    public readonly mockIPC = {
        Listen: vi.fn(),
    } as unknown as IPC<never, never>;

    public CreatTestee(): ApplicationWindow {
        return new ApplicationWindow({} as never);
    }
}

describe('ApplicationWindow', () => {

    describe('RegisterChannels', () => {

        it('Should register the GetVersion channel', () => {
            const fixture = new TestFixture();
            const testee = fixture.CreatTestee();
            testee.RegisterChannels(fixture.mockIPC);
            expect(fixture.mockIPC.Listen).toHaveBeenCalledWith(Channels.App.GetVersion, expect.anything());
        });

        it('GetVersion should resolve to the app version from the manifest', async () => {
            const fixture = new TestFixture();
            const testee = fixture.CreatTestee();
            testee.RegisterChannels(fixture.mockIPC);

            const call = vi.mocked(fixture.mockIPC.Listen).mock.calls.find(([channel]) => channel === Channels.App.GetVersion);
            expect(call).toBeDefined();
            const callback = call![1] as Callback<string>;

            await expect(callback()).resolves.toBe('0.1.0');
            expect(app.getVersion).toHaveBeenCalled();
        });

        it('focuses a visible window of the requested website', async () => {
            const fixture = new TestFixture();
            const testee = fixture.CreatTestee();
            const site = {
                isDestroyed: () => false,
                isVisible: () => true,
                isMinimized: () => false,
                show: vi.fn(),
                focus: vi.fn(),
                webContents: { getURL: () => 'https://www.japscan.foo/challenge' },
            };
            const { BrowserWindow } = await import('electron');
            (BrowserWindow as unknown as { allWindows: unknown[] }).allWindows = [testee, site];

            testee.RegisterChannels(fixture.mockIPC);
            const call = vi.mocked(fixture.mockIPC.Listen).mock.calls.find(([channel]) => channel === Channels.App.FocusWebsiteWindow);
            expect(call).toBeDefined();

            await expect((call![1] as Callback<boolean>)('https://www.japscan.foo/')).resolves.toBe(true);
            expect(site.show).toHaveBeenCalled();
            expect(site.focus).toHaveBeenCalled();
        });

        it('restores a minimized website window which reports itself hidden', async () => {
            const fixture = new TestFixture();
            const testee = fixture.CreatTestee();
            const site = {
                isDestroyed: () => false,
                isVisible: () => false,
                isMinimized: () => true,
                restore: vi.fn(),
                show: vi.fn(),
                focus: vi.fn(),
                webContents: { getURL: () => 'https://www.japscan.foo/challenge' },
            };
            const { BrowserWindow } = await import('electron');
            (BrowserWindow as unknown as { allWindows: unknown[] }).allWindows = [testee, site];
            testee.RegisterChannels(fixture.mockIPC);
            const call = vi.mocked(fixture.mockIPC.Listen).mock.calls.find(([channel]) => channel === Channels.App.FocusWebsiteWindow);

            await expect((call![1] as Callback<boolean>)('https://www.japscan.foo/')).resolves.toBe(true);
            expect(site.restore).toHaveBeenCalled();
            expect(site.show).toHaveBeenCalled();
            expect(site.focus).toHaveBeenCalled();
        });

        it('focuses the exact page when another window shares its origin', async () => {
            const fixture = new TestFixture();
            const testee = fixture.CreatTestee();
            const first = {
                isDestroyed: () => false,
                isVisible: () => true,
                isMinimized: () => false,
                show: vi.fn(),
                focus: vi.fn(),
                webContents: { getURL: () => 'https://www.japscan.foo/challenge-a' },
            };
            const second = {
                isDestroyed: () => false,
                isVisible: () => true,
                isMinimized: () => false,
                show: vi.fn(),
                focus: vi.fn(),
                webContents: { getURL: () => 'https://www.japscan.foo/challenge-b' },
            };
            const { BrowserWindow } = await import('electron');
            (BrowserWindow as unknown as { allWindows: unknown[] }).allWindows = [testee, first, second];
            testee.RegisterChannels(fixture.mockIPC);
            const call = vi.mocked(fixture.mockIPC.Listen).mock.calls.find(([channel]) => channel === Channels.App.FocusWebsiteWindow);

            await expect((call![1] as (url: string, exact: boolean) => Promise<boolean>)('https://www.japscan.foo/challenge-b', true)).resolves.toBe(true);
            expect(second.focus).toHaveBeenCalled();
            expect(first.focus).not.toHaveBeenCalled();
        });

        it('does not fall back to the origin when an exact URL is requested', async () => {
            const fixture = new TestFixture();
            const testee = fixture.CreatTestee();
            const site = {
                isDestroyed: () => false,
                isVisible: () => true,
                isMinimized: () => false,
                show: vi.fn(),
                focus: vi.fn(),
                webContents: { getURL: () => 'https://www.japscan.foo/challenge-a' },
            };
            const { BrowserWindow } = await import('electron');
            (BrowserWindow as unknown as { allWindows: unknown[] }).allWindows = [testee, site];
            testee.RegisterChannels(fixture.mockIPC);
            const call = vi.mocked(fixture.mockIPC.Listen).mock.calls.find(([channel]) => channel === Channels.App.FocusWebsiteWindow);

            await expect((call![1] as (url: string, exact: boolean) => Promise<boolean>)('https://www.japscan.foo/challenge-b', true)).resolves.toBe(false);
            expect(site.focus).not.toHaveBeenCalled();
        });

        it('prefers the exact page when several windows share the website origin', async () => {
            const fixture = new TestFixture();
            const testee = fixture.CreatTestee();
            const first = {
                isDestroyed: () => false,
                isVisible: () => true,
                isMinimized: () => false,
                show: vi.fn(),
                focus: vi.fn(),
                webContents: { getURL: () => 'https://www.japscan.foo/challenge-a' },
            };
            const second = {
                isDestroyed: () => false,
                isVisible: () => true,
                isMinimized: () => false,
                show: vi.fn(),
                focus: vi.fn(),
                webContents: { getURL: () => 'https://www.japscan.foo/challenge-b' },
            };
            const { BrowserWindow } = await import('electron');
            (BrowserWindow as unknown as { allWindows: unknown[] }).allWindows = [testee, first, second];
            testee.RegisterChannels(fixture.mockIPC);
            const call = vi.mocked(fixture.mockIPC.Listen).mock.calls.find(([channel]) => channel === Channels.App.FocusWebsiteWindow);

            await expect((call![1] as Callback<boolean>)('https://www.japscan.foo/challenge-b')).resolves.toBe(true);
            expect(second.focus).toHaveBeenCalled();
            expect(first.focus).not.toHaveBeenCalled();
        });
    });
});
