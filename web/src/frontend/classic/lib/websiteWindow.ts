import { MangaPlugin } from '../../../engine/providers/MangaPlugin';
import type { Bookmark } from '../../../engine/providers/Bookmark';

/** What the dialog has to show once the website window was opened. */
export interface WebsiteWindowRequest {
    /** The site whose window was opened. */
    name: string;
    /** Address the window was opened on. */
    url: string;
}

/**
 * Opens the window of a site whose connector only works through it, and returns what the dialog
 * must show. The rule is the engine's own (`RequiresVisibleBrowserWindow`, the flag the silent
 * new-content check already honours), so every such connector is covered, not just JapScan.
 * Returns `undefined` for anything else: the caller keeps its own behaviour.
 */
function OpenVisibleWindow(website: MangaPlugin, url: string): WebsiteWindowRequest | undefined {
    if (!website.Scraper.RequiresVisibleBrowserWindow) {
        return undefined;
    }
    window.open(url, '_blank', 'noopener');
    return { name: website.Title, url };
}

/**
 * Opens the website window for a bookmark which is about to be opened. A bookmark only knows its
 * website, so the site's own address is opened.
 */
export function OpenWebsiteWindow(bookmark: Bookmark): WebsiteWindowRequest | undefined {
    const website = bookmark.Parent;
    if (!(website instanceof MangaPlugin)) {
        return undefined;
    }
    return OpenVisibleWindow(website, new URL(website.URI).href);
}

/**
 * Opens the website window for a pasted link, before the engine is asked to resolve it. Resolving
 * the link straight away hands it to the engine, which meets the site's challenge on its own and
 * falls back on it; opening the window first makes a pasted link follow the same flow as a
 * bookmark. The pasted link itself is opened, so the challenge is validated on the page the user
 * pasted. Which site claims the link is the engine's own answer (`FindWebsite`, the rule the
 * paste resolution follows as well), so both cannot diverge.
 * @param url - The link pasted into the media list.
 */
export function OpenWebsiteWindowForURL(url: string): WebsiteWindowRequest | undefined {
    const website = HakuNeko.PluginController.FindWebsite(url);
    return website ? OpenVisibleWindow(website, url) : undefined;
}
