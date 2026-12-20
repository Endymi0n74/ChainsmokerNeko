import { describe, expect, it } from 'vitest';
import { EnrichStreamVariants, ParseHlsMasterPlaylist, SelectStreamVariant, SumHlsDuration } from './Hls';
import { ExtractEmbedStream } from './FranimeService';
import type { ExtractedStream } from './Types';

const Master = [
    '#EXTM3U',
    '#EXT-X-STREAM-INF:PROGRAM-ID=1,BANDWIDTH=431449,RESOLUTION=640x360,CODECS="avc1.64001e,mp4a.40.2"',
    'https://cdn.example/hls/low/index.m3u8?t=1',
    '#EXT-X-STREAM-INF:PROGRAM-ID=1,BANDWIDTH=1311794,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2"',
    'https://cdn.example/hls/mid/index.m3u8?t=1',
    '#EXT-X-STREAM-INF:PROGRAM-ID=1,BANDWIDTH=2500000,RESOLUTION=1280x720,CODECS="avc1.640020,mp4a.40.2"',
    'https://cdn.example/hls/mid-high/index.m3u8?t=1',
    '#EXT-X-STREAM-INF:PROGRAM-ID=1,BANDWIDTH=5000000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2"',
    'https://cdn.example/hls/high/index.m3u8?t=1',
    '#EXT-X-I-FRAME-STREAM-INF:BANDWIDTH=132023,RESOLUTION=1280x720,URI="https://cdn.example/hls/iframes.m3u8"'
].join('\n');

describe('HLS variants', () => {

    it('parses master playlists, sorts by height, dedupes heights and ignores I-frame playlists', () => {
        const variants = ParseHlsMasterPlaylist(Master, 'https://cdn.example/hls/master.m3u8');
        expect(variants.map(variant => variant.label)).toEqual([ '1080p', '720p', '360p' ]);
        expect(variants[0]).toMatchObject({
            url: 'https://cdn.example/hls/high/index.m3u8?t=1',
            height: 1080,
            width: 1920,
            bandwidth: 5000000,
            mimeType: 'application/vnd.apple.mpegurl'
        });
        expect(variants[1]).toMatchObject({
            url: 'https://cdn.example/hls/mid-high/index.m3u8?t=1',
            height: 720,
            bandwidth: 2500000
        });
        expect(variants[2]).toMatchObject({ height: 360, bandwidth: 431449 });
        const relative = ParseHlsMasterPlaylist('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000\nmedia/index.m3u8', 'https://cdn.example/a/master.m3u8');
        expect(relative).toEqual([
            {
                url: 'https://cdn.example/a/media/index.m3u8',
                kind: 'hls',
                label: '800 kbps',
                height: undefined,
                width: undefined,
                bandwidth: 800000,
                mimeType: 'application/vnd.apple.mpegurl'
            }
        ]);
        expect(ParseHlsMasterPlaylist('#EXTM3U\n#EXTINF:5.0,\nseg.ts', 'https://cdn.example/')).toEqual([]);
    });

    it('sums segment durations from a media playlist', () => {
        expect(SumHlsDuration('#EXTM3U\n#EXTINF:20.000,\nseg1.ts\n#EXTINF:5.292,\nseg2.ts\n#EXTINF:0.5,\nseg3.ts')).toBeCloseTo(25.792);
        expect(SumHlsDuration('#EXTM3U\n#EXT-X-ENDLIST')).toBe(0);
    });

    it('estimates the size of every variant and selects the best one by default', async () => {
        const requested: string[] = [];
        const fetchMock = async (input: RequestInfo | URL): Promise<Response> => {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
            requested.push(url);
            if (url === 'https://cdn.example/master.m3u8') {
                const master = [
                    '#EXTM3U',
                    '#EXT-X-STREAM-INF:BANDWIDTH=4000000,RESOLUTION=1920x1080',
                    'https://cdn.example/1080.m3u8',
                    '#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1280x720',
                    'https://cdn.example/720.m3u8',
                    '#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=854x480',
                    'https://cdn.example/480.m3u8'
                ].join('\n');
                return new Response(master, { status: 200 });
            }
            if (url.endsWith('.m3u8')) {
                return new Response('#EXTM3U\n#EXTINF:10.0,\na.ts\n#EXTINF:20.000,\nb.ts', { status: 200 });
            }
            return new Response('', { status: 404 });
        };
        const stream: ExtractedStream = { url: 'https://cdn.example/master.m3u8', kind: 'hls', mimeType: 'application/vnd.apple.mpegurl' };
        const enriched = await EnrichStreamVariants(stream, fetchMock as typeof fetch);
        expect(requested).toEqual([
            'https://cdn.example/master.m3u8',
            'https://cdn.example/1080.m3u8',
            'https://cdn.example/720.m3u8',
            'https://cdn.example/480.m3u8'
        ]);
        expect(enriched).toMatchObject({
            url: 'https://cdn.example/1080.m3u8',
            kind: 'hls',
            label: '1080p',
            height: 1080,
            sizeBytes: 15000000,
            estimatedSize: true
        });
        expect(enriched.variants).toEqual([
            { url: 'https://cdn.example/1080.m3u8', kind: 'hls', label: '1080p', height: 1080, width: 1920, bandwidth: 4000000, sizeBytes: 15000000, estimatedSize: true, mimeType: 'application/vnd.apple.mpegurl' },
            { url: 'https://cdn.example/720.m3u8', kind: 'hls', label: '720p', height: 720, width: 1280, bandwidth: 2000000, sizeBytes: 7500000, estimatedSize: true, mimeType: 'application/vnd.apple.mpegurl' },
            { url: 'https://cdn.example/480.m3u8', kind: 'hls', label: '480p', height: 480, width: 854, bandwidth: 800000, sizeBytes: 3000000, estimatedSize: true, mimeType: 'application/vnd.apple.mpegurl' }
        ]);
    });

    it('keeps streams without a readable master playlist unchanged', async () => {
        let calls = 0;
        const countingFetch = async (): Promise<Response> => {
            calls += 1;
            return new Response('', { status: 200 });
        };
        const mp4: ExtractedStream = { url: 'https://cdn.example/video.mp4', kind: 'mp4', sizeBytes: 1234 };
        expect(await EnrichStreamVariants(mp4, countingFetch as typeof fetch)).toEqual(mp4);
        expect(calls).toBe(0);
        const hls: ExtractedStream = { url: 'https://cdn.example/master.m3u8', kind: 'hls' };
        const notFound = async (): Promise<Response> => new Response('', { status: 404 });
        expect(await EnrichStreamVariants(hls, notFound as typeof fetch)).toEqual(hls);
        const html = async (): Promise<Response> => new Response('<html>blocked</html>', { status: 200 });
        expect(await EnrichStreamVariants(hls, html as typeof fetch)).toEqual(hls);
        const networkError = async (): Promise<Response> => {
            throw new Error('offline');
        };
        expect(await EnrichStreamVariants(hls, networkError as typeof fetch)).toEqual(hls);
    });

    it('keeps a variant selectable when its media playlist cannot be read', async () => {
        const fetchMock = async (input: RequestInfo | URL): Promise<Response> => {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
            if (url === 'https://cdn.example/master.m3u8') {
                return new Response('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=4000000,RESOLUTION=1920x1080\nhttps://cdn.example/1080.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=854x480\nhttps://cdn.example/480.m3u8', { status: 200 });
            }
            if (url === 'https://cdn.example/1080.m3u8') {
                return new Response('#EXTM3U\n#EXTINF:10,\na.ts', { status: 200 });
            }
            return new Response('', { status: 403 });
        };
        const hls: ExtractedStream = { url: 'https://cdn.example/master.m3u8', kind: 'hls' };
        const enriched = await EnrichStreamVariants(hls, fetchMock as typeof fetch);
        expect(enriched.variants?.[0]).toMatchObject({ label: '1080p', sizeBytes: 5000000, estimatedSize: true });
        expect(enriched.variants?.[1]).toMatchObject({ label: '480p' });
        expect(enriched.variants?.[1].sizeBytes).toBeUndefined();
        expect(enriched.variants?.[1].estimatedSize).toBeUndefined();
    });

    it('selects a variant by height or label with a closest-height fallback', async () => {
        const fetchMock = async (input: RequestInfo | URL): Promise<Response> => {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
            if (url.endsWith('master.m3u8')) {
                return new Response('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=4000000,RESOLUTION=1920x1080\nhttps://cdn.example/1080.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=854x480\nhttps://cdn.example/480.m3u8', { status: 200 });
            }
            return new Response('#EXTM3U\n#EXTINF:10,\na.ts', { status: 200 });
        };
        const hls: ExtractedStream = { url: 'https://cdn.example/master.m3u8', kind: 'hls' };
        const enriched = await EnrichStreamVariants(hls, fetchMock as typeof fetch);
        expect(SelectStreamVariant(enriched, 480)).toMatchObject({ url: 'https://cdn.example/480.m3u8', height: 480, label: '480p', sizeBytes: 1000000 });
        expect(SelectStreamVariant(enriched, undefined, '480p')).toMatchObject({ url: 'https://cdn.example/480.m3u8', height: 480 });
        expect(SelectStreamVariant(enriched, 720)).toMatchObject({ url: 'https://cdn.example/480.m3u8', height: 480 });
        expect(SelectStreamVariant(enriched)).toMatchObject({ url: 'https://cdn.example/1080.m3u8', height: 1080 });
        expect(SelectStreamVariant(enriched, 2160)).toMatchObject({ url: 'https://cdn.example/1080.m3u8', height: 1080 });
        const plain: ExtractedStream = { url: 'https://cdn.example/video.mp4', kind: 'mp4' };
        expect(SelectStreamVariant(plain, 720)).toEqual(plain);
    });

    it('resolves relative variants against the redirected master URL', async () => {
        const fetchMock = async (): Promise<Response> => ({
            ok: true,
            url: 'https://mirror.example/redirect/master.m3u8',
            text: async () => '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000000,RESOLUTION=1280x720\nmedia/index.m3u8'
        }) as Response;
        const hls: ExtractedStream = { url: 'https://origin.example/master.m3u8', kind: 'hls' };
        const enriched = await EnrichStreamVariants(hls, fetchMock as typeof fetch);
        expect(enriched.variants?.[0].url).toBe('https://mirror.example/redirect/media/index.m3u8');
        expect(enriched.variants?.[0].sizeBytes).toBeUndefined();
    });

    it('enriches a resolved vidmoly stream with its master variants', async () => {
        const fetchMock = async (input: RequestInfo | URL): Promise<Response> => {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
            if (url === 'https://vidmoly.live/embed-l6azg82twp0d.html') {
                return new Response(`<script>sources: [{ file: 'https://prx-1.vmptp.online/hls/master.m3u8?t=1' }]</script>`, { status: 200 });
            }
            if (url === 'https://prx-1.vmptp.online/hls/master.m3u8?t=1') {
                return new Response('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=3000000,RESOLUTION=1920x1080\nhttps://prx-1.vmptp.online/hls/1080.m3u8?t=1\n#EXT-X-STREAM-INF:BANDWIDTH=1000000,RESOLUTION=854x480\nhttps://prx-1.vmptp.online/hls/480.m3u8?t=1', { status: 200 });
            }
            if (url.includes('.m3u8')) {
                return new Response('#EXTM3U\n#EXTINF:30,\na.ts', { status: 200 });
            }
            return new Response('', { status: 404 });
        };
        const stream = await ExtractEmbedStream('https://vidmoly.live/embed-l6azg82twp0d.html', fetchMock as typeof fetch);
        expect(stream.host).toBe('vidmoly');
        expect(stream.kind).toBe('hls');
        expect(stream.variants?.map(variant => variant.label)).toEqual([ '1080p', '480p' ]);
        expect(stream).toMatchObject({
            url: 'https://prx-1.vmptp.online/hls/1080.m3u8?t=1',
            height: 1080,
            sizeBytes: 11250000,
            estimatedSize: true
        });
        const chosen = SelectStreamVariant(stream, 480);
        expect(chosen).toMatchObject({
            url: 'https://prx-1.vmptp.online/hls/480.m3u8?t=1',
            height: 480,
            sizeBytes: 3750000,
            estimatedSize: true
        });
    });
});
