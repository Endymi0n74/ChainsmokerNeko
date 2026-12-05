import type { Bookmark } from '../../../engine/providers/Bookmark';

/**
 * The connector whose Cloudflare challenge is only validated through the website window.
 *
 * On this site the challenge document - and its control - stay displayed after the tick, so the
 * engine's own challenge flow ends on its timeout and the challenge comes back. The path that
 * works is the plugin list one: `Plugins` -> `JapScan` -> "Open website URL", which opens a real
 * window on the site where the challenge is validated; the `cf_clearance` cookie stays in the
 * shared session, and the extraction then works.
 */
export const CHALLENGE_THROUGH_PLUGIN = 'japscan';

/** What the info dialog has to show once the website window was opened. */
export interface ChallengeNotice {
    bookmark: Bookmark;
    url: string;
}

/**
 * Opens the same website window the plugin list opens for a bookmark of a connector which needs
 * it, and returns what the dialog must display.
 *
 * @param bookmark - The bookmark which is being opened from a tile.
 * @returns The dialog payload, or `undefined` when this bookmark keeps the default behaviour
 * (another connector, or the connector is not installed anymore).
 */
export function OpenChallengeWindow(bookmark: Bookmark): ChallengeNotice | undefined {
    if (String(bookmark.Parent?.Identifier) !== CHALLENGE_THROUGH_PLUGIN) {
        return undefined;
    }
    const website = HakuNeko.PluginController.WebsitePlugins
        .find(candidate => String(candidate?.Identifier) === CHALLENGE_THROUGH_PLUGIN);
    if (!website) {
        return undefined;
    }
    // `URI` is a URL object: `window.open` wants its href.
    const url = new URL(website.URI).href;
    window.open(url, '_blank', 'noopener');
    return { bookmark, url };
}
