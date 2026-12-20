import { describe, expect, it } from 'vitest';
import { ExtractVidmoly, FindVidmolyStreamURL, NormalizeVidmolyEmbedURL, NormalizeVidmolyStreamURL } from './Vidmoly';

const ValidMaster = 'https://prx-1316-ant.vmptp.online/hls2/03/02214/l6azg82twp0d_n/master.m3u8?t=abc123&s=1797776950&e=43200&srv=box-1548-d';

describe('vidmoly extractor', () => {

    it('normalizes embed URLs on the two allowed vidmoly domains', () => {
        expect(NormalizeVidmolyEmbedURL('https://vidmoly.live/embed-l6azg82twp0d.html')).toBe('https://vidmoly.live/embed-l6azg82twp0d.html');
        expect(NormalizeVidmolyEmbedURL('https://ansembed.net/embed-abc_123.html?autoplay=1')).toBe('https://ansembed.net/embed-abc_123.html');
        expect(() => NormalizeVidmolyEmbedURL('not a url')).toThrow('vidmoly');
        expect(() => NormalizeVidmolyEmbedURL('http://vidmoly.live/embed-abc.html')).toThrow(/HTTPS/);
        expect(() => NormalizeVidmolyEmbedURL('ftp://vidmoly.live/embed-abc.html')).toThrow(/HTTPS/);
    });

    it('rejects look-alike embed hosts and non-canonical paths', () => {
        expect(() => NormalizeVidmolyEmbedURL('https://evil-vidmoly.live/embed-abc.html')).toThrow(/hôte non reconnu/);
        expect(() => NormalizeVidmolyEmbedURL('https://vidmoly.live.evil.example/embed-abc.html')).toThrow(/hôte non reconnu/);
        expect(() => NormalizeVidmolyEmbedURL('https://notvidmoly.live/embed-abc.html')).toThrow(/hôte non reconnu/);
        expect(() => NormalizeVidmolyEmbedURL('https://ansembed.net.evil.example/embed-abc.html')).toThrow(/hôte non reconnu/);
        expect(() => NormalizeVidmolyEmbedURL('https://evil-ansembed.net/embed-abc.html')).toThrow(/hôte non reconnu/);
        expect(() => NormalizeVidmolyEmbedURL('https://vmptp.online/embed-abc.html')).toThrow(/hôte non reconnu/);
        expect(() => NormalizeVidmolyEmbedURL('https://vidmoly.live/watch-abc.html')).toThrow(/identifiant introuvable/);
        expect(() => NormalizeVidmolyEmbedURL('https://vidmoly.live/embed/abc')).toThrow(/identifiant introuvable/);
        expect(() => NormalizeVidmolyEmbedURL('https://vidmoly.live/embed-.html')).toThrow(/identifiant introuvable/);
        expect(() => NormalizeVidmolyEmbedURL('https://user@vidmoly.live/embed-abc.html')).toThrow(/identifiants/);
        expect(() => NormalizeVidmolyEmbedURL('https://vidmoly.live:8443/embed-abc.html')).toThrow(/identifiants ou port/);
    });

    it('accepts only HTTPS master.m3u8 URLs on strict vmptp.online subdomains', () => {
        expect(NormalizeVidmolyStreamURL(ValidMaster)).toBe(ValidMaster);
        expect(NormalizeVidmolyStreamURL('https://a.b.vmptp.online/master.m3u8')).toBe('https://a.b.vmptp.online/master.m3u8');
        expect(() => NormalizeVidmolyStreamURL('http://prx-1316-ant.vmptp.online/hls/master.m3u8')).toThrow(/HTTPS/);
        expect(() => NormalizeVidmolyStreamURL('https://vmptp.online/hls/master.m3u8')).toThrow(/hôte de flux non reconnu/);
        expect(() => NormalizeVidmolyStreamURL('https://evilvmptp.online/hls/master.m3u8')).toThrow(/hôte de flux non reconnu/);
        expect(() => NormalizeVidmolyStreamURL('https://prx.vmptp.online.evil.example/hls/master.m3u8')).toThrow(/hôte de flux non reconnu/);
        expect(() => NormalizeVidmolyStreamURL('https://evil-prx.vmptp.online@evil.example/hls/master.m3u8')).toThrow(/identifiants ou port/);
        expect(() => NormalizeVidmolyStreamURL('https://prx.vmptp.online:8443/hls/master.m3u8')).toThrow(/identifiants ou port/);
        expect(() => NormalizeVidmolyStreamURL('https://prx.vmptp.online/hls/index-v1-a1.m3u8')).toThrow(/master\.m3u8/);
        expect(() => NormalizeVidmolyStreamURL('https://prx.vmptp.online/hls/MASTER.M3U8')).toThrow(/master\.m3u8/);
        expect(() => NormalizeVidmolyStreamURL('https://prx.vmptp.online/hls/master.mp4')).toThrow(/master\.m3u8/);
        expect(() => NormalizeVidmolyStreamURL('https://cdn.example/hls/master.m3u8')).toThrow(/hôte de flux non reconnu/);
    });

    it('finds the master playlist and decodes HTML and JS escapes', () => {
        const html = `
            var baseTracks = [{ file: '/api/v1/slides?length=1430&url=https%3A%2F%2Fbox-1548-d.vmbox.space%2Fi%2F03%2F02214%2Fl6azg82twp0d_p.jpg', kind: 'thumbnails' }];
            player.setup({ sources: [{ file: '${ValidMaster.replace(/&/g, '\\u0026').replace(/\//g, '\\/')}' }] });
        `;
        expect(FindVidmolyStreamURL(html)).toBe(ValidMaster);
        const entityHtml = `<script>sources: [{ file: "https://prx-1.vmptp.online/hls/master.m3u8?t=1&amp;e=43200" }]</script>`;
        expect(FindVidmolyStreamURL(entityHtml)).toBe('https://prx-1.vmptp.online/hls/master.m3u8?t=1&e=43200');
    });

    it('ignores streams on untrusted hosts or with a non-master path', () => {
        const html = `
            <script>sources: [{ file: "https://evil.example/hls/master.m3u8" }]</script>
            <script>sources: [{ file: "https://evilvmptp.online/hls/master.m3u8" }]</script>
            <script>sources: [{ file: "https://vmptp.online/hls/master.m3u8" }]</script>
            <script>sources: [{ file: "https://prx.vmptp.online.evil.example/hls/master.m3u8" }]</script>
            <script>sources: [{ file: "http://prx.vmptp.online/hls/master.m3u8" }]</script>
            <script>sources: [{ file: "https://prx.vmptp.online/hls/index-v1-a1.m3u8" }]</script>
        `;
        expect(FindVidmolyStreamURL(html)).toBeNull();
        expect(FindVidmolyStreamURL('<html>removed</html>')).toBeNull();
    });

    it('prefers the declared sources over unrelated URLs in the page', () => {
        const preload = `<script>preload("https://unrelated.vmptp.online/hls/preload/master.m3u8?stale=1");</script>`;
        const sources = `<script>sources: [{ file: '${ValidMaster.replace(/&/g, '\u0026')}' }];</script>`;
        expect(FindVidmolyStreamURL(preload + sources)).toBe(ValidMaster);
        const evilSource = `<script>sources: [{ file: 'https://evil.example/hls/master.m3u8' }];</script>`;
        expect(FindVidmolyStreamURL(preload + evilSource)).toBeNull();
        const plainFile = `<script>file: '${ValidMaster}';</script>`;
        expect(FindVidmolyStreamURL(plainFile)).toBe(ValidMaster);
    });

    it('extracts an HLS stream from the normalized embed page', async () => {
        const requested: string[] = [];
        const html = `<script>var player = jwplayer("vplayer").setup({ sources: [{ file: '${ValidMaster}' }] });</script>`;
        const fetchMock = async (input: RequestInfo | URL): Promise<Response> => {
            requested.push(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
            return new Response(html, { status: 200 });
        };
        const stream = await ExtractVidmoly('https://vidmoly.live/embed-l6azg82twp0d.html?foo=bar', fetchMock as typeof fetch);
        expect(requested).toEqual([ 'https://vidmoly.live/embed-l6azg82twp0d.html' ]);
        expect(stream).toEqual({
            url: ValidMaster,
            kind: 'hls',
            mimeType: 'application/vnd.apple.mpegurl'
        });
    });

    it('reads the same stream through the ansembed mirror', async () => {
        const requested: string[] = [];
        const html = `<script>sources: [{ file: "${ValidMaster}" }]</script>`;
        const fetchMock = async (input: RequestInfo | URL): Promise<Response> => {
            requested.push(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
            return new Response(html, { status: 200 });
        };
        const stream = await ExtractVidmoly('https://ansembed.net/embed-l6azg82twp0d.html', fetchMock as typeof fetch);
        expect(requested).toEqual([ 'https://ansembed.net/embed-l6azg82twp0d.html' ]);
        expect(stream.url).toBe(ValidMaster);
    });

    it('fails before fetching on an untrusted host, and after fetching on HTTP errors or missing streams', async () => {
        let calls = 0;
        const countingFetch = async (): Promise<Response> => {
            calls += 1;
            return new Response('', { status: 200 });
        };
        await expect(ExtractVidmoly('https://evil-vidmoly.live/embed-abc.html', countingFetch as typeof fetch)).rejects.toMatchObject({ code: 'UNSUPPORTED_HOST' });
        expect(calls).toBe(0);
        const httpError = async (): Promise<Response> => new Response('', { status: 503 });
        await expect(ExtractVidmoly('https://vidmoly.live/embed-abc.html', httpError as typeof fetch)).rejects.toMatchObject({ code: 'EXTRACTION_FAILED', status: 503 });
        const emptyPage = async (): Promise<Response> => new Response('<html>blocked</html>', { status: 200 });
        await expect(ExtractVidmoly('https://vidmoly.live/embed-abc.html', emptyPage as typeof fetch)).rejects.toMatchObject({ code: 'EXTRACTION_FAILED' });
        const networkError = async (): Promise<Response> => {
            throw new Error('offline');
        };
        await expect(ExtractVidmoly('https://vidmoly.live/embed-abc.html', networkError as typeof fetch)).rejects.toMatchObject({ code: 'EXTRACTION_FAILED' });
    });
});
