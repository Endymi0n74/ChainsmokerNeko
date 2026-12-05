import type { Bookmark } from '../../../engine/providers/Bookmark';

/**
 * The connector whose Cloudflare challenge is only validated through the website window
 * (`Plugins` -> `JapScan` -> the globe button); the engine's own challenge flow times out there.
 */
export const CHALLENGE_THROUGH_PLUGIN = 'japscan';

/** What the info dialog has to show once the website window was opened. */
export interface ChallengeNotice {
    bookmark: Bookmark;
    name: string;
    url: string;
}

/**
 * Opens the website window for a bookmark which needs it, and returns what the dialog must show.
 * Returns `undefined` for anything else, so the caller keeps its own behaviour.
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
    return { bookmark, name: website.Title, url };
}
