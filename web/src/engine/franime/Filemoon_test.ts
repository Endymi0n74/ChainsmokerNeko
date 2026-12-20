import { describe, expect, it } from 'vitest';
import { DiscoverFilemoonBundles, FilemoonExtractor, NormalizeFilemoonEmbedURL, ParseChunkNames, ParseScriptSources } from './Filemoon';
import { Base64UrlEncode, Base64UrlToBytes, TextToBytes, ToArrayBuffer } from './Bytes';
import { HashGrString, LeadingZeroBits } from './FilemoonPow';

const CryptoImpl = globalThis.crypto;
const PowNonce = '012ef09c8410bd8b27a51004d21b8787';

function Json(value: unknown, status = 200): Response {
    return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
}

interface EncryptedPlayback {
    algorithm: string;
    iv: string;
    payload: string;
    key_parts: string[];
    version: string;
}

async function EncryptPlayback(payload: unknown, version = 12): Promise<EncryptedPlayback> {
    const key = CryptoImpl.getRandomValues(new Uint8Array(32));
    const iv = CryptoImpl.getRandomValues(new Uint8Array(12));
    const parts = Array.from({ length: 30 }, () => Base64UrlEncode(CryptoImpl.getRandomValues(new Uint8Array(1))));
    const split = 16;
    parts[version - 1] = Base64UrlEncode(key.subarray(0, split));
    parts[31 - version - 1] = Base64UrlEncode(key.subarray(split));
    const cryptoKey = await CryptoImpl.subtle.importKey('raw', ToArrayBuffer(key), { name: 'AES-GCM' }, false, [ 'encrypt' ]);
    const cipher = await CryptoImpl.subtle.encrypt(
        { name: 'AES-GCM', iv: ToArrayBuffer(iv) },
        cryptoKey,
        ToArrayBuffer(TextToBytes(JSON.stringify(payload)))
    );
    return {
        algorithm: 'AES-256-GCM',
        iv: Base64UrlEncode(iv),
        payload: Base64UrlEncode(new Uint8Array(cipher)),
        key_parts: parts,
        version: String(version)
    };
}

function CreateFetchMock(options: { difficulty?: number; failPlaybackOnce?: boolean; payload?: unknown } = {}) {
    const calls: { url: string; body: Record<string, unknown>; headers: Headers }[] = [];
    let attestCount = 0;
    let playbackCount = 0;
    let captureToken = '';
    let playback: EncryptedPlayback | null = null;
    let lastFingerprint: unknown;
    const difficulty = options.difficulty ?? 8;
    const sources = options.payload ?? {
        sources: [
            { label: '480p', mime_type: 'video/mp4', url: 'https://cdn.filemoon.example/480.mp4', height: 480, bitrate_kbps: 800, size_bytes: 1111 },
            { label: '1080p', mime_type: 'video/mp4', url: 'https://cdn.filemoon.example/1080.mp4?token=abc', height: 1080, bitrate_kbps: 3500, size_bytes: 4567 },
            { label: '720p', mime_type: 'video/mp4', url: 'https://cdn.filemoon.example/720.mp4', height: 720, bitrate_kbps: 1800, size_bytes: 2222 }
        ]
    };
    const fetchMock = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        const headers = new Headers(init?.headers ?? undefined);
        const body = typeof init?.body === 'string' ? JSON.parse(init.body) as Record<string, unknown> : {};
        calls.push({ url, body, headers });
        if (url.endsWith('/api/videos/access/challenge')) {
            expect(init?.method).toBe('POST');
            return Json({ challenge_id: 'challenge-1', nonce: 'attestation-nonce' });
        }
        if (url.endsWith('/api/videos/access/attest')) {
            attestCount++;
            expect(body.viewer_id).toBe('');
            expect(body.device_id).toBe('');
            expect(body.challenge_id).toBe('challenge-1');
            expect(body.nonce).toBe('attestation-nonce');
            expect(body.storage).toEqual({});
            expect(body.attributes).toEqual({ entropy: expect.any(String) });
            const publicKey = await CryptoImpl.subtle.importKey('jwk', body.public_key as JsonWebKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, [ 'verify' ]);
            const valid = await CryptoImpl.subtle.verify(
                { name: 'ECDSA', hash: { name: 'SHA-256' } },
                publicKey,
                ToArrayBuffer(Base64UrlToBytes(body.signature as string)),
                ToArrayBuffer(TextToBytes(body.nonce as string))
            );
            expect(valid).toBe(true);
            return Json({
                viewer_id: `viewer-${attestCount}`,
                device_id: `device-${attestCount}`,
                token: `fingerprint-token-${attestCount}`,
                confidence: 0.92,
                expires_at: new Date(Date.now() + 5 * 60_000).toISOString()
            });
        }
        if (url.endsWith('/embed/captcha')) {
            lastFingerprint = body.fingerprint;
            expect(body.fingerprint).toMatchObject({ token: expect.stringContaining('fingerprint-token-'), viewer_id: expect.any(String), device_id: expect.any(String), confidence: expect.any(Number) });
            return Json({ pow_nonce: PowNonce, pow_difficulty: difficulty, pow_token: 'pow-token-1' });
        }
        if (url.endsWith('/embed/captcha/verify')) {
            expect(body.pow_token).toBe('pow-token-1');
            expect(typeof body.solution).toBe('string');
            expect(body.fingerprint).toEqual(lastFingerprint);
            const bits = LeadingZeroBits(HashGrString(`${PowNonce}:${body.solution as string}`));
            expect(bits).toBeGreaterThanOrEqual(difficulty);
            captureToken = 'captcha-token-1';
            return Json({ status: 'ok', token: captureToken });
        }
        if (url.endsWith('/embed/playback')) {
            playbackCount++;
            expect(headers.get('x-captcha-token')).toBe(captureToken);
            expect(body.fingerprint).toEqual(lastFingerprint);
            if (options.failPlaybackOnce && playbackCount === 1) {
                return Json({ error: 'session expired' }, 401);
            }
            if (!playback) {
                playback = await EncryptPlayback(sources);
            }
            return Json({ playback });
        }
        return new Response('not found', { status: 404 });
    };
    return {
        fetchMock: fetchMock as typeof fetch,
        calls,
        GetAttestCount: () => attestCount,
        GetPlaybackCount: () => playbackCount
    };
}

describe('filemoon extractor', () => {

    it('normalizes embed URLs and recognizes filemoon hosts', () => {
        expect(NormalizeFilemoonEmbedURL('https://bysedikamoum.com/e/pafakgfnt1u0')).toEqual({ baseUrl: 'https://bysedikamoum.com', code: 'pafakgfnt1u0' });
        expect(NormalizeFilemoonEmbedURL('https://filemoon.sx/embed/abc_123?x=1')).toEqual({ baseUrl: 'https://filemoon.sx', code: 'abc_123' });
        expect(() => NormalizeFilemoonEmbedURL('https://example.test/e/abc')).toThrow(/hôte non reconnu/);
        expect(() => NormalizeFilemoonEmbedURL('https://bysedikamoum.com/watch/abc')).toThrow('filemoon');
        expect(() => NormalizeFilemoonEmbedURL('https://filemoon.evil.example/e/abc')).toThrow(/hôte non reconnu/);
        expect(() => NormalizeFilemoonEmbedURL('https://not-bysedikamoum.com/e/abc')).toThrow(/hôte non reconnu/);
    });

    it('parses script sources and Vite chunk names', () => {
        const html = '<script type="module" src="/assets/index-abc12345.js"></script><script src="https://cdn.example/app.js"></script>';
        expect(ParseScriptSources(html, 'https://bysedikamoum.com')).toEqual([ 'https://bysedikamoum.com/assets/index-abc12345.js', 'https://cdn.example/app.js' ]);
        const script = 'import("./player-DeadBeef.js");const x="e-12345678.js";';
        expect(ParseChunkNames(script).sort()).toEqual([ 'e-12345678.js', 'player-DeadBeef.js' ]);
    });

    it('discovers bundles exposed by the embed page', async () => {
        const fetchMock = async (input: RequestInfo | URL): Promise<Response> => {
            const url = String(input);
            if (url.endsWith('/e/pafakgfnt1u0')) {
                return new Response('<script type="module" src="/assets/index-abc12345.js"></script>', { status: 200 });
            }
            if (url.endsWith('/assets/index-abc12345.js')) {
                return new Response('import("./playback-1234abcd.js");', { status: 200 });
            }
            return new Response('', { status: 404 });
        };
        const bundles = await DiscoverFilemoonBundles('https://bysedikamoum.com/e/pafakgfnt1u0', fetchMock as typeof fetch);
        expect(bundles.scripts).toEqual([ 'https://bysedikamoum.com/assets/index-abc12345.js' ]);
        expect(bundles.chunks).toEqual([ 'playback-1234abcd.js' ]);
    });

    it('runs attestation, PoW, captcha and AES-GCM playback decryption', async () => {
        const mock = CreateFetchMock();
        const extractor = new FilemoonExtractor(mock.fetchMock, CryptoImpl, () => Date.now());
        const stream = await extractor.Extract('https://bysedikamoum.com/e/pafakgfnt1u0');
        expect(stream).toEqual({
            url: 'https://cdn.filemoon.example/1080.mp4?token=abc',
            kind: 'mp4',
            label: '1080p',
            height: 1080,
            sizeBytes: 4567,
            mimeType: 'video/mp4',
            variants: [
                { url: 'https://cdn.filemoon.example/1080.mp4?token=abc', kind: 'mp4', label: '1080p', height: 1080, bandwidth: 3500000, sizeBytes: 4567, mimeType: 'video/mp4' },
                { url: 'https://cdn.filemoon.example/720.mp4', kind: 'mp4', label: '720p', height: 720, bandwidth: 1800000, sizeBytes: 2222, mimeType: 'video/mp4' },
                { url: 'https://cdn.filemoon.example/480.mp4', kind: 'mp4', label: '480p', height: 480, bandwidth: 800000, sizeBytes: 1111, mimeType: 'video/mp4' }
            ]
        });
        const paths = mock.calls.map(call => new URL(call.url).pathname);
        expect(paths).toEqual([
            '/api/videos/access/challenge',
            '/api/videos/access/attest',
            '/api/videos/pafakgfnt1u0/embed/captcha',
            '/api/videos/pafakgfnt1u0/embed/captcha/verify',
            '/api/videos/pafakgfnt1u0/embed/playback'
        ]);
        expect(mock.GetAttestCount()).toBe(1);
        expect(mock.GetPlaybackCount()).toBe(1);
    });

    it('reuses the cached fingerprint across episodes before expiry', async () => {
        const mock = CreateFetchMock();
        let now = Date.now();
        const extractor = new FilemoonExtractor(mock.fetchMock, CryptoImpl, () => now);
        await extractor.Extract('https://bysedikamoum.com/e/pafakgfnt1u0');
        await extractor.Extract('https://bysedikamoum.com/e/othercode1');
        expect(mock.GetAttestCount()).toBe(1);
        now += 6 * 60_000;
        await extractor.Extract('https://bysedikamoum.com/e/othercode2');
        expect(mock.GetAttestCount()).toBe(2);
    });

    it('refreshes the fingerprint and retries once when playback returns 401', async () => {
        const mock = CreateFetchMock({ failPlaybackOnce: true });
        const extractor = new FilemoonExtractor(mock.fetchMock, CryptoImpl, () => Date.now());
        const stream = await extractor.Extract('https://bysedikamoum.com/e/pafakgfnt1u0');
        expect(stream.url).toBe('https://cdn.filemoon.example/1080.mp4?token=abc');
        expect(mock.GetAttestCount()).toBe(2);
        expect(mock.GetPlaybackCount()).toBe(2);
    });

    it('returns HLS kind for m3u8 sources', async () => {
        const mock = CreateFetchMock({
            payload: {
                sources: [
                    { label: 'auto', mime_type: 'application/x-mpegURL', url: 'https://cdn.filemoon.example/master.m3u8', height: 1080 }
                ]
            }
        });
        const extractor = new FilemoonExtractor(mock.fetchMock, CryptoImpl, () => Date.now());
        const stream = await extractor.Extract('https://bysedikamoum.com/e/pafakgfnt1u0');
        expect(stream.kind).toBe('hls');
        expect(stream.url).toBe('https://cdn.filemoon.example/master.m3u8');
    });

    it('reports the API error when playback is locked', async () => {
        const mock = CreateFetchMock();
        const locked: typeof fetch = async (input, init) => {
            const url = String(input);
            if (url.endsWith('/embed/playback')) {
                return Json({ error: 'locked' }, 500);
            }
            return mock.fetchMock(input, init);
        };
        const extractor = new FilemoonExtractor(locked, CryptoImpl, () => Date.now());
        await expect(extractor.Extract('https://bysedikamoum.com/e/pafakgfnt1u0')).rejects.toMatchObject({ code: 'FILEMOON_API', status: 500 });
    });
});
