import { describe, it, expect, vi, afterEach } from 'vitest';
import { MangaPlugin } from '../../../engine/providers/MangaPlugin';
import { OpenWebsiteWindow, OpenWebsiteWindowForPlugin, OpenWebsiteWindowForURL } from './websiteWindow';
import type { Bookmark } from '../../../engine/providers/Bookmark';

const mangaURL = 'https://www.japscan.foo/manga/one-piece/';

let websiteCount = 0;

/** A website whose connector is reduced to the fields the rule and the dialog read. */
function websiteOf(requiresWindow: boolean, title = 'JapScan'): MangaPlugin {
    const website = Object.create(MangaPlugin.prototype);
    Object.defineProperties(website, {
        Identifier: { value: `website-${++websiteCount}` },
        Scraper: { value: { RequiresVisibleBrowserWindow: requiresWindow } },
        Title: { value: title },
        URI: { value: new URL('https://www.japscan.foo/') },
    });
    return website;
}

/** A bookmark whose parent is the engine's website object, with only the read fields filled. */
function bookmarkOf(requiresWindow: boolean, parent?: unknown): Bookmark {
    return { Parent: parent ?? websiteOf(requiresWindow) } as unknown as Bookmark;
}

/** The subset of WindowProxy the helper keeps: liveness, focus and the address it opens. */
function windowOf(): Window {
    return {
        closed: false,
        focus: vi.fn(),
        opener: {},
        location: { href: '' },
    } as unknown as Window;
}

describe('OpenWebsiteWindow', () => {
    const open = vi.fn();

    afterEach(() => {
        vi.unstubAllGlobals();
        open.mockReset();
    });

    it('keeps the default behaviour when the site does not need its own window', async () => {
        vi.stubGlobal('window', { open });

        expect(await OpenWebsiteWindow(bookmarkOf(false))).toBeUndefined();
        expect(open).not.toHaveBeenCalled();
    });

    it('opens the website window when the connector requires it and returns what the dialog shows', async () => {
        const opened = windowOf();
        open.mockReturnValue(opened);
        vi.stubGlobal('window', { open });

        expect(await OpenWebsiteWindow(bookmarkOf(true))).toEqual({
            name: 'JapScan',
            url: 'https://www.japscan.foo/',
            reused: false,
            opened: true,
        });
        expect(open).toHaveBeenCalledWith('https://www.japscan.foo/', '_blank');
        expect(opened.focus).toHaveBeenCalledTimes(1);
    });

    it('focuses the window already open for the site instead of opening another one', async () => {
        const opened = windowOf();
        open.mockReturnValue(opened);
        vi.stubGlobal('window', { open });
        const website = websiteOf(true);

        const first = await OpenWebsiteWindow(bookmarkOf(true, website));
        const second = await OpenWebsiteWindow(bookmarkOf(true, website));

        expect(first).toEqual({ name: 'JapScan', url: 'https://www.japscan.foo/', reused: false, opened: true });
        expect(second).toEqual({ name: 'JapScan', url: 'https://www.japscan.foo/', reused: true, opened: true });
        expect(open).toHaveBeenCalledTimes(1);
        expect(opened.opener).toBeNull();
        expect(opened.focus).toHaveBeenCalledTimes(2);
    });

    it('reuses a window found by the main process before opening one', async () => {
        const invoke = vi.fn().mockResolvedValue(true);
        vi.stubGlobal('window', { open });
        vi.stubGlobal('ipcRenderer', { invoke });

        expect(await OpenWebsiteWindow(bookmarkOf(true))).toEqual({
            name: 'JapScan',
            url: 'https://www.japscan.foo/',
            reused: true,
            opened: true,
        });
        expect(open).not.toHaveBeenCalled();
        expect(invoke).toHaveBeenCalledWith('ApplicationWindow::FocusWebsiteWindow', 'https://www.japscan.foo/', false);
    });

    it('opens a replacement once the website window was closed', async () => {
        const firstWindow = windowOf();
        const secondWindow = windowOf();
        open.mockReturnValueOnce(firstWindow).mockReturnValueOnce(secondWindow);
        vi.stubGlobal('window', { open });
        const website = websiteOf(true);

        await OpenWebsiteWindow(bookmarkOf(true, website));
        (firstWindow as unknown as { closed: boolean }).closed = true;
        const replacement = await OpenWebsiteWindow(bookmarkOf(true, website));

        expect(replacement.reused).toBe(false);
        expect(open).toHaveBeenCalledTimes(2);
        expect(open).toHaveBeenLastCalledWith('https://www.japscan.foo/', '_blank');
    });

    it('uses the same window for different sites independently', async () => {
        const firstWindow = windowOf();
        const secondWindow = windowOf();
        open.mockReturnValueOnce(firstWindow).mockReturnValueOnce(secondWindow);
        vi.stubGlobal('window', { open });

        await OpenWebsiteWindow(bookmarkOf(true, websiteOf(true)));
        await OpenWebsiteWindow(bookmarkOf(true, websiteOf(true)));

        expect(open).toHaveBeenCalledTimes(2);
    });

    it('shares one opening between two fast clicks', async () => {
        const opened = windowOf();
        open.mockReturnValue(opened);
        vi.stubGlobal('window', { open });
        const website = websiteOf(true);

        const [first, second] = await Promise.all([
            OpenWebsiteWindow(bookmarkOf(true, website)),
            OpenWebsiteWindow(bookmarkOf(true, website)),
        ]);

        expect(first).toEqual({ name: 'JapScan', url: 'https://www.japscan.foo/', reused: false, opened: true });
        expect(second).toEqual(first);
        expect(open).toHaveBeenCalledTimes(1);
    });

    it('tries again when the browser refused to open a window', async () => {
        open.mockReturnValue(undefined);
        vi.stubGlobal('window', { open });
        const website = websiteOf(true);

        expect((await OpenWebsiteWindow(bookmarkOf(true, website))).opened).toBe(false);
        expect((await OpenWebsiteWindow(bookmarkOf(true, website))).opened).toBe(false);

        expect(open).toHaveBeenCalledTimes(2);
    });

    it('registers the window opened by a globe button for later clicks', async () => {
        const opened = windowOf();
        open.mockReturnValue(opened);
        vi.stubGlobal('window', { open });
        const website = websiteOf(true);

        const first = await OpenWebsiteWindowForPlugin(website);
        const second = await OpenWebsiteWindow(bookmarkOf(true, website));

        expect(first.reused).toBe(false);
        expect(second.reused).toBe(true);
        expect(open).toHaveBeenCalledTimes(1);
        expect(opened.focus).toHaveBeenCalledTimes(2);
    });

    it('does nothing when the bookmark is orphaned (its website is unknown)', async () => {
        vi.stubGlobal('window', { open });

        expect(await OpenWebsiteWindow(bookmarkOf(true, { Identifier: 'japscan' }))).toBeUndefined();
        expect(open).not.toHaveBeenCalled();
    });
});

describe('OpenWebsiteWindowForURL', () => {
    const open = vi.fn();

    /** The engine's answer to "which site claims this link", which the paste resolution follows too. */
    function stubLookup(website?: MangaPlugin) {
        vi.stubGlobal('HakuNeko', { PluginController: { FindWebsite: () => website } });
    }

    afterEach(() => {
        vi.unstubAllGlobals();
        open.mockReset();
    });

    it('opens the pasted link itself when its site requires the website window', async () => {
        const opened = windowOf();
        open.mockReturnValue(opened);
        vi.stubGlobal('window', { open });
        stubLookup(websiteOf(true));

        expect(await OpenWebsiteWindowForURL(mangaURL)).toEqual({
            name: 'JapScan',
            url: mangaURL,
            reused: false,
            opened: true,
        });
        expect(open).toHaveBeenCalledWith(mangaURL, '_blank');
        expect(opened.focus).toHaveBeenCalledTimes(1);
    });

    it('opens a separate window for another pasted link, leaving the validated one alone', async () => {
        const validated = windowOf();
        const pasted = windowOf();
        open.mockReturnValueOnce(validated).mockReturnValueOnce(pasted);
        vi.stubGlobal('window', { open });
        const website = websiteOf(true);
        stubLookup(website);

        await OpenWebsiteWindow(bookmarkOf(true, website));
        const request = await OpenWebsiteWindowForURL(mangaURL);
        const later = await OpenWebsiteWindow(bookmarkOf(true, website));

        expect(request).toEqual({ name: 'JapScan', url: mangaURL, reused: false, opened: true });
        expect(later.reused).toBe(true);
        expect(open).toHaveBeenCalledTimes(2);
        expect((validated as unknown as { location: { href: string } }).location.href).toBe('');
        expect(validated.focus).toHaveBeenCalledTimes(2);
    });

    it('refocuses the same secondary window when the same pasted link is repeated', async () => {
        const validated = windowOf();
        const pasted = windowOf();
        open.mockReturnValueOnce(validated).mockReturnValueOnce(pasted);
        vi.stubGlobal('window', { open });
        const website = websiteOf(true);
        stubLookup(website);

        await OpenWebsiteWindow(bookmarkOf(true, website));
        const first = await OpenWebsiteWindowForURL(mangaURL);
        const second = await OpenWebsiteWindowForURL(mangaURL);

        expect(first).toEqual({ name: 'JapScan', url: mangaURL, reused: false, opened: true });
        expect(second).toEqual({ name: 'JapScan', url: mangaURL, reused: true, opened: true });
        expect(open).toHaveBeenCalledTimes(2);
        expect(pasted.focus).toHaveBeenCalledTimes(2);
        expect(validated.focus).toHaveBeenCalledTimes(1);
    });

    it('recovers an exact secondary window through the main process after a renderer reload', async () => {
        const invoke = vi.fn().mockResolvedValue(true);
        vi.stubGlobal('window', { open });
        vi.stubGlobal('ipcRenderer', { invoke });
        stubLookup(websiteOf(true));

        const request = await OpenWebsiteWindowForURL(mangaURL);

        expect(request).toEqual({ name: 'JapScan', url: mangaURL, reused: true, opened: true });
        expect(open).not.toHaveBeenCalled();
        expect(invoke).toHaveBeenCalledWith('ApplicationWindow::FocusWebsiteWindow', mangaURL, true);
    });

    it('opens a replacement when the secondary window was closed', async () => {
        const validated = windowOf();
        const firstPaste = windowOf();
        const secondPaste = windowOf();
        open.mockReturnValueOnce(validated).mockReturnValueOnce(firstPaste).mockReturnValueOnce(secondPaste);
        vi.stubGlobal('window', { open });
        const website = websiteOf(true);
        stubLookup(website);

        await OpenWebsiteWindow(bookmarkOf(true, website));
        await OpenWebsiteWindowForURL(mangaURL);
        (firstPaste as unknown as { closed: boolean }).closed = true;
        const replacement = await OpenWebsiteWindowForURL(mangaURL);

        expect(replacement.reused).toBe(false);
        expect(open).toHaveBeenCalledTimes(3);
        expect(secondPaste.focus).toHaveBeenCalledTimes(1);
    });

    it('does not reload the window when the pasted link is already its page', async () => {
        const opened = windowOf();
        open.mockReturnValue(opened);
        vi.stubGlobal('window', { open });
        stubLookup(websiteOf(true));

        await OpenWebsiteWindowForURL(mangaURL);
        const request = await OpenWebsiteWindowForURL(mangaURL);

        expect(request).toEqual({ name: 'JapScan', url: mangaURL, reused: true, opened: true });
        expect(open).toHaveBeenCalledTimes(1);
        expect((opened as unknown as { location: { href: string } }).location.href).toBe('');
    });

    it('keeps the default resolution when the site does not need its window', async () => {
        vi.stubGlobal('window', { open });
        stubLookup(websiteOf(false));

        expect(await OpenWebsiteWindowForURL(mangaURL)).toBeUndefined();
        expect(open).not.toHaveBeenCalled();
    });

    it('keeps the default resolution when no site claims the link', async () => {
        vi.stubGlobal('window', { open });
        stubLookup(undefined);

        expect(await OpenWebsiteWindowForURL(mangaURL)).toBeUndefined();
        expect(open).not.toHaveBeenCalled();
    });

    it('asks the engine which site claims the link, instead of matching it itself', async () => {
        vi.stubGlobal('window', { open });
        const find = vi.fn(() => undefined);
        vi.stubGlobal('HakuNeko', { PluginController: { FindWebsite: find } });

        await OpenWebsiteWindowForURL(mangaURL);

        expect(find).toHaveBeenCalledWith(mangaURL);
    });
});

describe('Website window confirmation without a native handle', () => {
    const open = vi.fn();

    afterEach(() => {
        vi.unstubAllGlobals();
        open.mockReset();
    });

    it('confirms in the main process a website window opened without a native handle', async () => {
        const invoke = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
        open.mockReturnValue(undefined);
        vi.stubGlobal('window', { open });
        vi.stubGlobal('ipcRenderer', { invoke });

        const request = await OpenWebsiteWindow(bookmarkOf(true));

        expect(request).toEqual({
            name: 'JapScan',
            url: 'https://www.japscan.foo/',
            reused: false,
            opened: true,
        });
        expect(open).toHaveBeenCalledTimes(1);
        expect(invoke).toHaveBeenCalledTimes(2);
        expect(invoke).toHaveBeenNthCalledWith(2, 'ApplicationWindow::FocusWebsiteWindow', 'https://www.japscan.foo/', false);
    });

    it('keeps the dialog warning when the main process does not confirm the window', async () => {
        const invoke = vi.fn().mockResolvedValue(false);
        open.mockReturnValue(undefined);
        vi.stubGlobal('window', { open });
        vi.stubGlobal('ipcRenderer', { invoke });

        const request = await OpenWebsiteWindow(bookmarkOf(true));

        expect(request.opened).toBe(false);
        expect(invoke).toHaveBeenCalledTimes(2);
        expect(invoke).toHaveBeenLastCalledWith('ApplicationWindow::FocusWebsiteWindow', 'https://www.japscan.foo/', false);
    });

    it('confirms an exact pasted-link window opened without a native handle', async () => {
        const invoke = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
        open.mockReturnValue(undefined);
        vi.stubGlobal('window', { open });
        vi.stubGlobal('ipcRenderer', { invoke });
        vi.stubGlobal('HakuNeko', { PluginController: { FindWebsite: () => websiteOf(true) } });

        const request = await OpenWebsiteWindowForURL(mangaURL);

        expect(request).toEqual({
            name: 'JapScan',
            url: mangaURL,
            reused: false,
            opened: true,
        });
        expect(open).toHaveBeenCalledWith(mangaURL, '_blank');
        expect(invoke).toHaveBeenCalledTimes(2);
        expect(invoke).toHaveBeenNthCalledWith(2, 'ApplicationWindow::FocusWebsiteWindow', mangaURL, true);
    });

    it('does not ask the main process to confirm a window the renderer already holds', async () => {
        const invoke = vi.fn().mockResolvedValue(false);
        const opened = windowOf();
        open.mockReturnValue(opened);
        vi.stubGlobal('window', { open });
        vi.stubGlobal('ipcRenderer', { invoke });

        const request = await OpenWebsiteWindow(bookmarkOf(true));

        expect(request.opened).toBe(true);
        expect(open).toHaveBeenCalledTimes(1);
        expect(invoke).toHaveBeenCalledTimes(1);
    });

    it('confirms a website window opened by the main process after the registered window lost its focus', async () => {
        const invoke = vi.fn().mockResolvedValue(true);
        const opened = windowOf();
        open.mockReturnValueOnce(opened).mockReturnValueOnce(undefined);
        vi.stubGlobal('window', { open });
        const website = websiteOf(true);

        expect((await OpenWebsiteWindow(bookmarkOf(true, website))).opened).toBe(true);

        vi.mocked(opened.focus).mockImplementationOnce(() => { throw new Error('window gone'); });
        vi.stubGlobal('ipcRenderer', { invoke });
        const request = await OpenWebsiteWindow(bookmarkOf(true, website));

        expect(request).toEqual({
            name: 'JapScan',
            url: 'https://www.japscan.foo/',
            reused: false,
            opened: true,
        });
        expect(open).toHaveBeenCalledTimes(2);
        expect(invoke).toHaveBeenCalledTimes(1);
        expect(invoke).toHaveBeenCalledWith('ApplicationWindow::FocusWebsiteWindow', 'https://www.japscan.foo/', false);
    });

    it('confirms an exact pasted-link window opened by the main process after the registered window lost its focus', async () => {
        const invoke = vi.fn().mockResolvedValue(true);
        const opened = windowOf();
        const website = websiteOf(true);
        open.mockReturnValueOnce(opened).mockReturnValueOnce(undefined);
        vi.stubGlobal('window', { open });
        vi.stubGlobal('HakuNeko', { PluginController: { FindWebsite: () => website } });

        expect((await OpenWebsiteWindowForURL(mangaURL)).opened).toBe(true);

        vi.mocked(opened.focus).mockImplementationOnce(() => { throw new Error('window gone'); });
        vi.stubGlobal('ipcRenderer', { invoke });
        const request = await OpenWebsiteWindowForURL(mangaURL);

        expect(request).toEqual({
            name: 'JapScan',
            url: mangaURL,
            reused: false,
            opened: true,
        });
        expect(open).toHaveBeenCalledTimes(2);
        expect(invoke).toHaveBeenCalledTimes(1);
        expect(invoke).toHaveBeenCalledWith('ApplicationWindow::FocusWebsiteWindow', mangaURL, true);
    });
});
