import { describe, expect, it } from 'vitest';
import { CreateFranimeRequest, DecodeWatch2Token, DecodeWatch2URL, FranimeApi, SerialRateLimiter } from './FranimeApi';
import { Base64UrlEncode, TextToBytes } from './Bytes';

function EncodeXorUrl(url: string, key: number): string {
    const bytes = TextToBytes(url);
    const encrypted = new Uint8Array(bytes.length);
    for (let index = 0; index < bytes.length; index++) {
        encrypted[index] = bytes[index] ^ key;
    }
    const hex = Array.from(encrypted, byte => byte.toString(16).padStart(2, '0')).join('');
    return Base64UrlEncode(TextToBytes(hex));
}

describe('Franime API helpers', () => {

    it('builds browser-like requests with Origin and Referer', () => {
        const request = CreateFranimeRequest('https://api.franime.fr/api/animes/');
        expect(request.method).toBe('GET');
        expect(request.headers.get('origin')).toBe('https://franime.fr');
        expect(request.headers.get('referer')).toBe('https://franime.fr/');
        expect(request.headers.get('accept')).toContain('text/html');
    });

    it('decodes base64url, hex and single-byte XOR tokens', () => {
        const url = 'https://uqload.vc/embed-abc123def456.html?foo=1&bar=2';
        for (const key of [ 0x17, 0x5a, 0xa3, 0xff ]) {
            const token = EncodeXorUrl(url, key);
            expect(DecodeWatch2Token(token)).toBe(url);
        }
    });

    it('rejects tokens that do not decode to an http(s) URL', () => {
        expect(DecodeWatch2Token('')).toBeNull();
        expect(DecodeWatch2Token('not-base64!!!')).toBeNull();
        expect(DecodeWatch2Token(Base64UrlEncode(TextToBytes('deadbeef')))).toBeNull();
        const notUrl = EncodeXorUrl('file:///etc/passwd', 0x42);
        expect(DecodeWatch2Token(notUrl)).toBeNull();
    });

    it('scans all watch2 parameters and ignores decoys', () => {
        const valid = EncodeXorUrl('https://filemoon.example/e/abc', 0x33);
        const watch2 = `https://franime.fr/watch2?a=decoy&b=${EncodeXorUrl('not a url at all', 0x11)}&c=${valid}&d=${EncodeXorUrl('https://decoy.example/e/nope', 0x22)}`;
        expect(DecodeWatch2URL(watch2)).toBe('https://filemoon.example/e/abc');
    });

    it('returns null for a plain URL without encoded parameters', () => {
        expect(DecodeWatch2URL('https://franime.fr')).toBeNull();
    });
});

describe('SerialRateLimiter', () => {

    it('serializes tasks and enforces the minimum spacing', async () => {
        let now = 0;
        const starts: number[] = [];
        const sleeps: number[] = [];
        const limiter = new SerialRateLimiter(1500, async delay => {
            sleeps.push(delay);
            now += delay;
        }, () => now);
        const results = await Promise.all([
            limiter.Schedule(async () => {
                starts.push(now);
                return 1;
            }),
            limiter.Schedule(async () => {
                starts.push(now);
                return 2;
            }),
            limiter.Schedule(async () => {
                starts.push(now);
                return 3;
            })
        ]);
        expect(results).toEqual([ 1, 2, 3 ]);
        expect(starts).toEqual([ 0, 1500, 3000 ]);
        expect(sleeps).toEqual([ 1500, 1500 ]);
    });

    it('keeps running after a task failure', async () => {
        const limiter = new SerialRateLimiter(0, async () => undefined, () => 0);
        await expect(limiter.Schedule(async () => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
        await expect(limiter.Schedule(async () => 'ok')).resolves.toBe('ok');
    });
});

describe('FranimeApi', () => {

    it('retries HTTP 429 with exponential backoff and decodes the player URL', async () => {
        const watch2 = `https://franime.fr/watch2?a=decoy&b=${EncodeXorUrl('https://sendvid.com/embed/57t1uwjv', 0x5c)}`;
        const sleeps: number[] = [];
        let calls = 0;
        const api = new FranimeApi({
            minIntervalMs: 0,
            retryBaseDelayMs: 10,
            maxAttempts: 4,
            now: () => 0,
            sleep: async delay => {
                sleeps.push(delay);
            },
            fetch: async () => {
                calls++;
                if (calls < 3) {
                    return new Response('Too Many Requests', { status: 429 });
                }
                return new Response(watch2, { status: 200 });
            }
        });
        await expect(api.ResolvePlayerURL(42, 0, 1, 'VF', 2)).resolves.toBe('https://sendvid.com/embed/57t1uwjv');
        expect(calls).toBe(3);
        expect(sleeps).toEqual([ 10, 20 ]);
    });

    it('reports a 404 API message as NO_PLAYER', async () => {
        const api = new FranimeApi({
            minIntervalMs: 0,
            sleep: async () => undefined,
            now: () => 0,
            fetch: async () => new Response(JSON.stringify({ msg: 'Aucun lecteur disponible pour cette épisode' }), { status: 404 })
        });
        await expect(api.ResolvePlayerURL(1, 0, 0, 'vf', 0)).rejects.toMatchObject({
            code: 'NO_PLAYER',
            message: 'Aucun lecteur disponible pour cette épisode'
        });
    });

    it('rejects invalid resolution arguments without fetching', async () => {
        let calls = 0;
        const api = new FranimeApi({
            fetch: async () => {
                calls++;
                return new Response('', { status: 200 });
            }
        });
        await expect(api.ResolvePlayerURL(1, -1, 0, 'vf', 0)).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
        await expect(api.ResolvePlayerURL(1, 0, 0, '../vf', 0)).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
        expect(calls).toBe(0);
    });

    it('rejects non-JSON or 200 HTML answers from the resolution endpoint', async () => {
        const api = new FranimeApi({
            minIntervalMs: 0,
            sleep: async () => undefined,
            now: () => 0,
            fetch: async () => new Response('https://franime.fr', { status: 200 })
        });
        await expect(api.ResolvePlayerURL(1, 0, 0, 'vf', 0)).rejects.toMatchObject({ code: 'RESOLUTION_FAILED' });
    });

    it('caches the catalog for 15 minutes and refetches on force', async () => {
        let now = 1000;
        let calls = 0;
        const api = new FranimeApi({
            minIntervalMs: 0,
            sleep: async () => undefined,
            now: () => now,
            fetch: async () => {
                calls++;
                return new Response(JSON.stringify([ { id: 1, title: 'Naruto' }, { title: 'invalid' } ]), { status: 200 });
            }
        });
        const first = await api.LoadCatalog();
        expect(first).toEqual([ { id: 1, title: 'Naruto' } ]);
        const cached = await api.LoadCatalog();
        expect(cached).toBe(first);
        expect(calls).toBe(1);
        now += 15 * 60 * 1000;
        await api.LoadCatalog();
        expect(calls).toBe(2);
        await api.LoadCatalog(true);
        expect(calls).toBe(3);
    });

    it('rejects an empty or invalid catalog response', async () => {
        const api = new FranimeApi({
            minIntervalMs: 0,
            sleep: async () => undefined,
            now: () => 0,
            fetch: async () => new Response(JSON.stringify([]), { status: 200 })
        });
        await expect(api.LoadCatalog()).rejects.toMatchObject({ code: 'CATALOG_FAILED' });
    });
});
