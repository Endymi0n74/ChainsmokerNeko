import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Manga } from '../providers/MangaPlugin';
import type * as FetchProviderModule from '../platform/FetchProvider';

/**
 * Watches the request the bookmark path performs for the warm-up: it must be the very request
 * the plugin list makes (a plain catalogue fetch, whose Cloudflare rejection the engine recovers
 * from), so the favourite path and the plugin path cannot diverge again. `vi.hoisted` is
 * required: the module mock below is hoisted above every other statement of this file.
 */
const probe = vi.hoisted(() => ({
    requests: [] as string[],
    /** The served document is the catalogue (`true`) or still the Cloudflare interstitial. */
    usable: true,
    /** Reject the catalogue request next time, the way a challenged fetch does. */
    failNext: false,
}));

vi.mock('../platform/FetchProvider', async importOriginal => {
    const actual = await importOriginal<typeof FetchProviderModule>();
    return {
        ...actual,
        FetchHTML: async (request: Request) => {
            probe.requests.push(request.url);
            if (probe.failNext) {
                probe.failNext = false;
                throw new Error('Exception<FetchProvider_Fetch_CloudFlareChallenge>');
            }
            const document = { querySelector: () => probe.usable ? {} : null };
            return document as unknown as Document;
        }
    };
});

vi.mock('./JapScan.DRM', () => ({
    DRMProvider: class {
        public async Initialize(): Promise<void> {
            // The prebuilt provider only bootstraps its module here; nothing to load for a chapter list.
        }
        public async CreateChapterList(): Promise<{ id: string, title: string }[]> {
            return [ { id: '/manga/demo/1/', title: 'Chapitre 1' } ];
        }
        public async CreateImageLinks(): Promise<string[]> {
            return [];
        }
    }
}));

import JapScan, { SESSION_WARMUP_RETRY_MS, SESSION_WARMUP_TTL_MS, ShouldWarmUp } from './JapScan';

/** A bookmark only keeps the identifier: `FetchChapters` derives the URL from it. */
const manga = { Identifier: '/manga/demo/' } as Manga;

describe('JapScan session warm-up schedule', () => {

    const now = 1_700_000_000_000;

    it('Should warm up a session which was never resolved', () => {
        expect(ShouldWarmUp(undefined, undefined, now)).toBe(true);
    });

    it('Should reuse a resolved session for its whole validity window', () => {
        expect(ShouldWarmUp(now, undefined, now)).toBe(false);
        expect(ShouldWarmUp(now, undefined, now + SESSION_WARMUP_TTL_MS - 1)).toBe(false);
        expect(ShouldWarmUp(now, undefined, now + SESSION_WARMUP_TTL_MS)).toBe(true);
    });

    it('Should wait before retrying a failed warm-up', () => {
        expect(ShouldWarmUp(undefined, now, now + SESSION_WARMUP_RETRY_MS - 1)).toBe(false);
        expect(ShouldWarmUp(undefined, now, now + SESSION_WARMUP_RETRY_MS)).toBe(true);
    });

    it('Should keep honouring the resolution window once the retry delay elapsed', () => {
        // A clearance can be revoked server-side while the local resolution is still fresh: the
        // failure delays the next attempt (no request storm) but does not extend nor cancel the
        // validity window the previous resolution opened.
        expect(ShouldWarmUp(now, now + 1_000, now + 1_000 + SESSION_WARMUP_RETRY_MS)).toBe(false);
        expect(ShouldWarmUp(now, now + 1_000, now + SESSION_WARMUP_TTL_MS)).toBe(true);
    });
});

describe('JapScan challenge warm-up from a bookmark', () => {

    beforeEach(() => {
        probe.requests.length = 0;
        probe.usable = true;
        probe.failNext = false;
    });

    it('Should warm up with the catalogue request the plugin list uses', async () => {
        const connector = new JapScan();
        const chapters = await connector.FetchChapters(manga);
        expect(chapters.map(chapter => chapter.Identifier)).toEqual([ '/manga/demo/1/' ]);
        expect(probe.requests).toHaveLength(1);
        const requested = new URL(probe.requests[0]);
        expect(requested.pathname).toBe('/mangas/');
        expect(requested.searchParams.get('p')).toBe('1');
    });

    it('Should warm up during initialization, the first step of every bookmark click', async () => {
        const connector = new JapScan();
        await connector.Initialize();
        expect(probe.requests).toHaveLength(1);
        // The chapter list which follows reuses that resolution instead of requesting again.
        await connector.FetchChapters(manga);
        expect(probe.requests).toHaveLength(1);
    });

    it('Should not request the catalogue again while the resolution is still valid', async () => {
        const connector = new JapScan();
        await connector.FetchChapters(manga);
        await connector.FetchChapters(manga);
        expect(probe.requests).toHaveLength(1);
    });

    it('Should still deliver the chapters when the warm-up fails, without retrying at once', async () => {
        probe.failNext = true;
        const connector = new JapScan();
        const chapters = await connector.FetchChapters(manga);
        expect(chapters.map(chapter => chapter.Identifier)).toEqual([ '/manga/demo/1/' ]);
        await connector.FetchChapters(manga);
        expect(probe.requests).toHaveLength(1);
    });

    it('Should not treat an interstitial as a resolution', async () => {
        // The request came back with the challenge page: the session is NOT validated, so the
        // next attempt must be allowed to request again (and therefore to reopen the window).
        probe.usable = false;
        const connector = new JapScan();
        const chapters = await connector.FetchChapters(manga);
        expect(chapters.map(chapter => chapter.Identifier)).toEqual([ '/manga/demo/1/' ]);
        expect(probe.requests).toHaveLength(1);

        // Past the retry guard, but far inside the 30 min validity window: a wrongly recorded
        // resolution would keep the catalogue untouched here.
        const realNow = Date.now;
        const spy = vi.spyOn(Date, 'now').mockReturnValue(realNow() + SESSION_WARMUP_RETRY_MS + 1);
        try {
            await connector.FetchChapters(manga);
        } finally {
            spy.mockRestore();
        }
        expect(probe.requests).toHaveLength(2);
    });

    it('Should share a single warm-up between concurrent chapter lists', async () => {
        const connector = new JapScan();
        await Promise.all([ connector.FetchChapters(manga), connector.FetchChapters(manga) ]);
        expect(probe.requests).toHaveLength(1);
    });
});
