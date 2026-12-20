import { describe, expect, it } from 'vitest';
import { ExtractSendvid, FindSendvidStreamURL, NormalizeSendvidEmbedURL } from './Sendvid';

describe('sendvid extractor', () => {

    it('normalizes the duplicated embed path found in FRAnime URLs', () => {
        expect(NormalizeSendvidEmbedURL('https://sendvid.com/embed/embed/57t1uwjv')).toBe('https://sendvid.com/embed/57t1uwjv');
        expect(NormalizeSendvidEmbedURL('https://sendvid.com/embed/57t1uwjv')).toBe('https://sendvid.com/embed/57t1uwjv');
        expect(NormalizeSendvidEmbedURL('http://sendvid.com/57t1uwjv?autoplay=1')).toBe('http://sendvid.com/embed/57t1uwjv');
        expect(() => NormalizeSendvidEmbedURL('https://sendvid.com/embed/')).toThrow('sendvid');
        expect(() => NormalizeSendvidEmbedURL('https://example.test/embed/abc')).toThrow(/hôte non reconnu/);
        expect(() => NormalizeSendvidEmbedURL('https://not-sendvid.com/embed/abc')).toThrow(/hôte non reconnu/);
    });

    it('finds the signed CDN URL and decodes HTML entities', () => {
        const html = '<video src="https://videos2.sendvid.com/ab/cd/57t1uwjv.mp4?validto=1700000000&amp;hash=abc123&amp;quality=720"></video>';
        expect(FindSendvidStreamURL(html)).toBe('https://videos2.sendvid.com/ab/cd/57t1uwjv.mp4?validto=1700000000&hash=abc123&quality=720');
    });

    it('ignores unrelated mp4 URLs', () => {
        expect(FindSendvidStreamURL('<video src="https://cdn.example/video.mp4"></video>')).toBeNull();
        expect(FindSendvidStreamURL('<video src="https://videos2.sendvid.com/ab/cd/video.mp4"></video>')).toBeNull();
    });

    it('extracts a stream from the normalized embed page', async () => {
        const requested: string[] = [];
        const html = '<script>player.src = "https://videos2.sendvid.com/ab/cd/57t1uwjv.mp4?validto=1700000000\\u0026hash=abc123";</script>';
        const fetchMock = async (input: RequestInfo | URL): Promise<Response> => {
            requested.push(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
            return new Response(html, { status: 200 });
        };
        const stream = await ExtractSendvid('https://sendvid.com/embed/embed/57t1uwjv', fetchMock as typeof fetch);
        expect(requested).toEqual([ 'https://sendvid.com/embed/57t1uwjv' ]);
        expect(stream).toEqual({
            url: 'https://videos2.sendvid.com/ab/cd/57t1uwjv.mp4?validto=1700000000&hash=abc123',
            kind: 'mp4',
            mimeType: 'video/mp4'
        });
    });

    it('fails when no signed URL is present', async () => {
        const fetchMock = async (): Promise<Response> => new Response('<html>removed</html>', { status: 200 });
        await expect(ExtractSendvid('https://sendvid.com/embed/57t1uwjv', fetchMock as typeof fetch)).rejects.toMatchObject({ code: 'EXTRACTION_FAILED' });
    });
});
