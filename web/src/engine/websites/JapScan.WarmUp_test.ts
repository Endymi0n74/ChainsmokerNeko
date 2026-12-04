import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Manga } from '../providers/MangaPlugin';
import type * as FetchProviderModule from '../platform/FetchProvider';

/**
 * Records the challenge windows the connector asks for, so the bookmark path (a chapter list
 * request) can be asserted without a real browser. `vi.hoisted` is required: the module mock
 * below is hoisted above every other statement of this file.
 */
const probe = vi.hoisted(() => ({
    windows: [] as { url: string, script: string, show: boolean }[],
    failNext: false,
}));

vi.mock('../platform/FetchProvider', async importOriginal => {
    const actual = await importOriginal<typeof FetchProviderModule>();
    return {
        ...actual,
        FetchWindowScript: async (request: Request, script: string, _delay?: number, _timeout?: number, show = false) => {
            probe.windows.push({ url: request.url, script: script, show: show });
            if (probe.failNext) {
                probe.failNext = false;
                throw new Error('interactive timeout (150s)');
            }
            return 'true';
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
        // failure delays the next attempt (no window storm) but does not extend nor cancel the
        // validity window the previous resolution opened.
        expect(ShouldWarmUp(now, now + 1_000, now + 1_000 + SESSION_WARMUP_RETRY_MS)).toBe(false);
        expect(ShouldWarmUp(now, now + 1_000, now + SESSION_WARMUP_TTL_MS)).toBe(true);
    });
});

describe('JapScan challenge warm-up from a bookmark', () => {

    /** A bookmark only keeps the identifier: `FetchChapters` derives the URL from it. */
    const manga = { Identifier: '/manga/demo/' } as Manga;

    beforeEach(() => {
        probe.windows.length = 0;
        probe.failNext = false;
    });

    it('Should open the visible challenge window before the first chapter list', async () => {
        const connector = new JapScan();
        const chapters = await connector.FetchChapters(manga);
        expect(chapters.map(chapter => chapter.Identifier)).toEqual([ '/manga/demo/1/' ]);
        expect(probe.windows).toHaveLength(1);
        expect(new URL(probe.windows[0].url).pathname).toBe('/mangas/');
        expect(probe.windows[0].script).toBe('true');
        // Cloudflare only issues `cf_clearance` to a shown window.
        expect(probe.windows[0].show).toBe(true);
    });

    it('Should warm up during initialization, the first step of every bookmark click', async () => {
        const connector = new JapScan();
        await connector.Initialize();
        expect(probe.windows).toHaveLength(1);
        // The chapter list which follows reuses that resolution instead of opening a window again.
        await connector.FetchChapters(manga);
        expect(probe.windows).toHaveLength(1);
    });

    it('Should not reopen the window while the resolution is still valid', async () => {
        const connector = new JapScan();
        await connector.FetchChapters(manga);
        await connector.FetchChapters(manga);
        expect(probe.windows).toHaveLength(1);
    });

    it('Should still deliver the chapters when the warm-up fails, without retrying at once', async () => {
        probe.failNext = true;
        const connector = new JapScan();
        const chapters = await connector.FetchChapters(manga);
        expect(chapters.map(chapter => chapter.Identifier)).toEqual([ '/manga/demo/1/' ]);
        await connector.FetchChapters(manga);
        expect(probe.windows).toHaveLength(1);
    });

    it('Should share a single window between concurrent chapter lists', async () => {
        const connector = new JapScan();
        await Promise.all([ connector.FetchChapters(manga), connector.FetchChapters(manga) ]);
        expect(probe.windows).toHaveLength(1);
    });
});
