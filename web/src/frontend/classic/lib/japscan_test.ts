import { describe, it, expect, vi, afterEach } from 'vitest';
import { CHALLENGE_THROUGH_PLUGIN, OpenChallengeWindow } from './japscan';
import type { Bookmark } from '../../../engine/providers/Bookmark';

/** Only the fields the helper reads are needed. */
const bookmarkOf = (identifier: string) => ({ Parent: { Identifier: identifier } } as unknown as Bookmark);

const website = (identifier: string, uri: string) => ({ Identifier: identifier, Title: 'JapScan', URI: new URL(uri) });

describe('OpenChallengeWindow', () => {
    const open = vi.fn();

    afterEach(() => {
        vi.unstubAllGlobals();
        open.mockReset();
    });

    it('keeps the default behaviour for a bookmark of another connector', () => {
        vi.stubGlobal('window', { open });
        vi.stubGlobal('HakuNeko', { PluginController: { WebsitePlugins: [ website(CHALLENGE_THROUGH_PLUGIN, 'https://www.japscan.foo/') ] } });

        expect(OpenChallengeWindow(bookmarkOf('mangadex'))).toBeUndefined();
        expect(open).not.toHaveBeenCalled();
    });

    it('opens the website window of the connector and returns what the dialog shows', () => {
        vi.stubGlobal('window', { open });
        vi.stubGlobal('HakuNeko', { PluginController: { WebsitePlugins: [ website(CHALLENGE_THROUGH_PLUGIN, 'https://www.japscan.foo/') ] } });
        const bookmark = bookmarkOf(CHALLENGE_THROUGH_PLUGIN);

        expect(OpenChallengeWindow(bookmark)).toEqual({ bookmark, name: 'JapScan', url: 'https://www.japscan.foo/' });
        expect(open).toHaveBeenCalledWith('https://www.japscan.foo/', '_blank', 'noopener');
    });

    it('does nothing when the connector is not installed anymore', () => {
        vi.stubGlobal('window', { open });
        vi.stubGlobal('HakuNeko', { PluginController: { WebsitePlugins: [] } });

        expect(OpenChallengeWindow(bookmarkOf(CHALLENGE_THROUGH_PLUGIN))).toBeUndefined();
        expect(open).not.toHaveBeenCalled();
    });
});
