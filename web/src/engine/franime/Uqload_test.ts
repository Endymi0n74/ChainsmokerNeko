import { describe, expect, it } from 'vitest';
import { ExtractUqload, FindUqloadStreamURL, NormalizeUqloadEmbedURL } from './Uqload';
import { UnpackPackerScripts } from './Packer';

describe('uqload extractor', () => {

    it('normalizes embed URLs', () => {
        expect(NormalizeUqloadEmbedURL('https://uqload.vc/embed-qk1ciwdne0yk.html')).toBe('https://uqload.vc/embed-qk1ciwdne0yk.html');
        expect(() => NormalizeUqloadEmbedURL('not a url')).toThrow('uqload');
        expect(() => NormalizeUqloadEmbedURL('https://example.test/embed-abc.html')).toThrow(/hôte non reconnu/);
        expect(() => NormalizeUqloadEmbedURL('https://evil-uqload.example/embed-abc.html')).toThrow(/hôte non reconnu/);
        expect(NormalizeUqloadEmbedURL('https://cdn.uqload.vc/embed-abc.html')).toBe('https://cdn.uqload.vc/embed-abc.html');
    });

    it('finds the m3u8 stream URL in unpacked sources and decodes entities', () => {
        const source = 'sources:[{file:"https://strm14.uqload.vc/hls2/abc/master.m3u8?t=1700&amp;e=99",type:"hls"}]';
        expect(FindUqloadStreamURL([ source ])).toBe('https://strm14.uqload.vc/hls2/abc/master.m3u8?t=1700&e=99');
        expect(FindUqloadStreamURL([ 'var x = 1;' ])).toBeNull();
        expect(FindUqloadStreamURL([ 'sources:[{file:"javascript:alert(1)"}]' ])).toBeNull();
    });

    it('unpacks a packed page and returns an HLS stream', async () => {
        const packed = `eval(function(p,a,c,k,e,d){return p}('0:[{file:"1"}];',36,2,'sources|https://strm14.uqload.vc/hls2/xyz/master.m3u8?t=123&amp;e=456'.split('|')))`;
        const html = `<!doctype html><html><body><script>${packed}</script></body></html>`;
        const requested: string[] = [];
        const fetchMock = async (input: RequestInfo | URL): Promise<Response> => {
            requested.push(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
            return new Response(html, { status: 200 });
        };
        const stream = await ExtractUqload('https://uqload.vc/embed-qk1ciwdne0yk.html', fetchMock as typeof fetch);
        expect(requested).toEqual([ 'https://uqload.vc/embed-qk1ciwdne0yk.html' ]);
        expect(stream).toEqual({
            url: 'https://strm14.uqload.vc/hls2/xyz/master.m3u8?t=123&e=456',
            kind: 'hls',
            mimeType: 'application/vnd.apple.mpegurl'
        });
        expect(UnpackPackerScripts(html)).toHaveLength(1);
    });

    it('fails when the page has no stream URL', async () => {
        const fetchMock = async (): Promise<Response> => new Response('<html>blocked</html>', { status: 200 });
        await expect(ExtractUqload('https://uqload.vc/embed-abc.html', fetchMock as typeof fetch)).rejects.toMatchObject({ code: 'EXTRACTION_FAILED' });
    });

    it('fails on HTTP errors', async () => {
        const fetchMock = async (): Promise<Response> => new Response('', { status: 503 });
        await expect(ExtractUqload('https://uqload.vc/embed-abc.html', fetchMock as typeof fetch)).rejects.toMatchObject({ code: 'EXTRACTION_FAILED', status: 503 });
    });
});
