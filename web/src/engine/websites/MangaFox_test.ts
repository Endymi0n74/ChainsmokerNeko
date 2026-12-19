import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as FetchProviderModule from '../platform/FetchProvider';

/** Captures the site-window script requested by the connector without opening a real window. */
const probe = vi.hoisted(() => ({
    windows: [] as { url: string, script: string, extra: unknown[] }[],
}));

vi.mock('../platform/FetchProvider', async importOriginal => {
    const actual = await importOriginal<typeof FetchProviderModule>();
    return {
        ...actual,
        FetchWindowScript: async (request: Request, script: string, ...extra: unknown[]) => {
            probe.windows.push({ url: request.url, script, extra });
            return undefined;
        }
    };
});

import MangaFox from './MangaFox';

describe('MangaFox initialization', () => {

    beforeEach(() => {
        probe.windows.length = 0;
    });

    it('Should set the isAdult cookie through the Cookie Store in the site window', async () => {
        const connector = new MangaFox();

        await connector.Initialize();

        expect(probe.windows).toHaveLength(1);
        const [ { url, script, extra } ] = probe.windows;
        expect(url).toBe('https://fanfox.net/');
        expect(script).toBe(`window.cookieStore.set('isAdult', '1')`);
        expect(extra).toEqual([]);

        // Run the injected script as the site window does: WebView2/Chromium has no
        // `window.cookie` API, so only `window.cookieStore.set` may be used.
        const set = vi.fn();
        new Function('window', script)({ cookieStore: { set } });
        expect(set).toHaveBeenCalledWith('isAdult', '1');
    });
});
