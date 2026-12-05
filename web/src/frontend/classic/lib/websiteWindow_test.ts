import { describe, it, expect, vi, afterEach } from 'vitest';
import { MangaPlugin } from '../../../engine/providers/MangaPlugin';
import { OpenWebsiteWindow, OpenWebsiteWindowForURL } from './websiteWindow';
import type { Bookmark } from '../../../engine/providers/Bookmark';

const mangaURL = 'https://www.japscan.foo/manga/one-piece/';

/** A website whose connector is reduced to the field the rule reads. */
function websiteOf(requiresWindow: boolean, title = 'JapScan'): MangaPlugin {
    const website = Object.create(MangaPlugin.prototype);
    Object.defineProperties(website, {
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

describe('OpenWebsiteWindow', () => {
    const open = vi.fn();

    afterEach(() => {
        vi.unstubAllGlobals();
        open.mockReset();
    });

    it('keeps the default behaviour when the site does not need its own window', () => {
        vi.stubGlobal('window', { open });

        expect(OpenWebsiteWindow(bookmarkOf(false))).toBeUndefined();
        expect(open).not.toHaveBeenCalled();
    });

    it('opens the website window when the connector requires it and returns what the dialog shows', () => {
        vi.stubGlobal('window', { open });

        expect(OpenWebsiteWindow(bookmarkOf(true))).toEqual({ name: 'JapScan', url: 'https://www.japscan.foo/' });
        expect(open).toHaveBeenCalledWith('https://www.japscan.foo/', '_blank', 'noopener');
    });

    it('does nothing when the bookmark is orphaned (its website is unknown)', () => {
        vi.stubGlobal('window', { open });

        expect(OpenWebsiteWindow(bookmarkOf(true, { Identifier: 'japscan' }))).toBeUndefined();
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

    it('opens the pasted link itself when its site requires the website window', () => {
        vi.stubGlobal('window', { open });
        stubLookup(websiteOf(true));

        expect(OpenWebsiteWindowForURL(mangaURL)).toEqual({ name: 'JapScan', url: mangaURL });
        expect(open).toHaveBeenCalledWith(mangaURL, '_blank', 'noopener');
    });

    it('keeps the default resolution when the site does not need its window', () => {
        vi.stubGlobal('window', { open });
        stubLookup(websiteOf(false));

        expect(OpenWebsiteWindowForURL(mangaURL)).toBeUndefined();
        expect(open).not.toHaveBeenCalled();
    });

    it('keeps the default resolution when no site claims the link', () => {
        vi.stubGlobal('window', { open });
        stubLookup(undefined);

        expect(OpenWebsiteWindowForURL(mangaURL)).toBeUndefined();
        expect(open).not.toHaveBeenCalled();
    });

    it('asks the engine which site claims the link, instead of matching it itself', () => {
        vi.stubGlobal('window', { open });
        const find = vi.fn(() => undefined);
        vi.stubGlobal('HakuNeko', { PluginController: { FindWebsite: find } });

        OpenWebsiteWindowForURL(mangaURL);

        expect(find).toHaveBeenCalledWith(mangaURL);
    });
});
