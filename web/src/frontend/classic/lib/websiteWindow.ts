import { MangaPlugin } from '../../../engine/providers/MangaPlugin';
import type { Bookmark } from '../../../engine/providers/Bookmark';

/** What the dialog has to show once the website window was opened. */
export interface WebsiteWindowRequest {
    bookmark: Bookmark;
    name: string;
    url: string;
}

/**
 * Opens the website window for a bookmark whose site only works through it, and returns what the
 * dialog must show. The rule is the engine's own (`RequiresVisibleBrowserWindow`, the flag the
 * silent new-content check already honours), so every such connector is covered, not just JapScan.
 * Returns `undefined` for anything else: the caller keeps its own behaviour.
 */
export function OpenWebsiteWindow(bookmark: Bookmark): WebsiteWindowRequest | undefined {
    const website = bookmark.Parent;
    if (!(website instanceof MangaPlugin) || !website.Scraper.RequiresVisibleBrowserWindow) {
        return undefined;
    }
    // `URI` is a URL object: `window.open` wants its href.
    const url = new URL(website.URI).href;
    window.open(url, '_blank', 'noopener');
    return { bookmark, name: website.Title, url };
}
