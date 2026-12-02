import { describe, expect, it } from 'vitest';
import TruyenQQ from './TruyenQQ';
import { ShouldUseForkChallengeHandling } from '../platform/ChallengeReload';

/*
 * The upstream version of this connector took over the file during the 3.0.34
 * upstream pickup, and its fork-only challenge hook had to be re-applied by
 * hand (`AddForkChallengeHandling(/^https:\/\/truyenqqko\.com/)`). A silent
 * omission would only show up as a stalled fetch on the live site, so it is
 * pinned here: without the registration the connector no longer benefits from
 * the fork's recovery window and every request ends on the Cloudflare error.
 */
describe('TruyenQQ challenge registration', () => {

    it('Should register the fork challenge handling for its own host only', () => {
        expect(ShouldUseForkChallengeHandling('https://truyenqqko.com/truyen-tranh/long-phi-bat-bai-322')).toBe(true);
        expect(ShouldUseForkChallengeHandling('https://truyenqqko.com/')).toBe(true);
        expect(ShouldUseForkChallengeHandling('https://example.com/truyen-tranh/demo')).toBe(false);
    });

    it('Should keep the connector identity used by the registry and bookmarks', () => {
        const connector = new TruyenQQ();
        expect(connector.Identifier).toBe('truyenqq');
        expect(connector.Title).toBe('TruyenQQ');
    });
});
