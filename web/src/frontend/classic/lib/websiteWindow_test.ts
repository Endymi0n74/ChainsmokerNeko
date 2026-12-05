import { describe, it, expect, vi, afterEach } from 'vitest';
import { MangaPlugin } from '../../../engine/providers/MangaPlugin';
import { OpenWebsiteWindow } from './websiteWindow';
import type { Bookmark } from '../../../engine/providers/Bookmark';

/** A bookmark whose parent is the engine's website object, with only the read fields filled. */
function bookmarkOf(requiresWindow: boolean, parent?: unknown): Bookmark {
    const website = Object.create(MangaPlugin.prototype);
    Object.defineProperties(website, {
        Scraper: { value: { RequiresVisibleBrowserWindow: requiresWindow } },
        Title: { value: 'JapScan' },
        URI: { value: new URL('https://www.japscan.foo/') },
    });
    return { Parent: parent ?? website } as unknown as Bookmark;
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
        const bookmark = bookmarkOf(true);

        expect(OpenWebsiteWindow(bookmark)).toEqual({ bookmark, name: 'JapScan', url: 'https://www.japscan.foo/' });
        expect(open).toHaveBeenCalledWith('https://www.japscan.foo/', '_blank', 'noopener');
    });

    it('does nothing when the bookmark is orphaned (its website is unknown)', () => {
        vi.stubGlobal('window', { open });

        expect(OpenWebsiteWindow(bookmarkOf(true, { Identifier: 'japscan' }))).toBeUndefined();
        expect(open).not.toHaveBeenCalled();
    });
});
