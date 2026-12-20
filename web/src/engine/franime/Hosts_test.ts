import { afterEach, describe, expect, it, vi } from 'vitest';
import { ExtractStreamFromEmbed, IdentifyHost, IsSupportedPlayer, SupportedPlayers } from './Hosts';
import { ExtractEmbedStream } from './FranimeService';

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('FRAnime hosts', () => {

    it('identifies supported hosts', () => {
        expect(IdentifyHost('https://uqload.vc/embed-abc.html')).toEqual({ id: 'uqload', label: 'uqload' });
        expect(IdentifyHost('https://bysedikamoum.com/e/pafakgfnt1u0')).toEqual({ id: 'filemoon', label: 'filemoon' });
        expect(IdentifyHost('https://filemoon.sx/embed/abc')).toEqual({ id: 'filemoon', label: 'filemoon' });
        expect(IdentifyHost('https://sendvid.com/embed/embed/57t1uwjv')).toEqual({ id: 'sendvid', label: 'sendvid' });
        expect(IdentifyHost('https://cdn.sendvid.com/embed/abc')).toEqual({ id: 'sendvid', label: 'sendvid' });
        expect(IdentifyHost('https://vidmoly.live/embed-l6azg82twp0d.html')).toEqual({ id: 'vidmoly', label: 'vidmoly' });
        expect(IdentifyHost('https://ansembed.net/embed-l6azg82twp0d.html')).toEqual({ id: 'vidmoly', label: 'vidmoly' });
        expect(IdentifyHost('https://sibnet.ru/shell.php?videoid=1')).toBeNull();
        expect(IdentifyHost('https://evil-uqload.vc/embed-abc.html')).toBeNull();
        expect(IdentifyHost('https://not-sendvid.com/embed/abc')).toBeNull();
        expect(IdentifyHost('https://filemoon.evil.example/e/abc')).toBeNull();
        expect(IdentifyHost('https://evil-vidmoly.live/embed-abc.html')).toBeNull();
        expect(IdentifyHost('https://vidmoly.live.evil.example/embed-abc.html')).toBeNull();
        expect(IdentifyHost('https://notvidmoly.live/embed-abc.html')).toBeNull();
        expect(IdentifyHost('https://ansembed.net.evil.example/embed-abc.html')).toBeNull();
        expect(IdentifyHost('https://vmptp.online/hls/master.m3u8')).toBeNull();
        expect(IdentifyHost('not a url')).toBeNull();
    });

    it('lists supported players case-insensitively', () => {
        expect(SupportedPlayers).toEqual([ 'uqload', 'filemoon', 'sendvid', 'vidmoly' ]);
        expect(IsSupportedPlayer('uqload')).toBe(true);
        expect(IsSupportedPlayer(' FileMoon ')).toBe(true);
        expect(IsSupportedPlayer('sendvid')).toBe(true);
        expect(IsSupportedPlayer('vidmoly')).toBe(true);
        expect(IsSupportedPlayer(' VidMoly ')).toBe(true);
        expect(IsSupportedPlayer('sibnet')).toBe(false);
        expect(IsSupportedPlayer('')).toBe(false);
    });

    it('rejects unsupported hosts', async () => {
        await expect(ExtractStreamFromEmbed('https://sibnet.ru/shell.php?videoid=1')).rejects.toMatchObject({ code: 'UNSUPPORTED_HOST' });
        await expect(ExtractStreamFromEmbed('not a url')).rejects.toMatchObject({ code: 'UNSUPPORTED_HOST' });
    });

    it('routes embed URLs to the right extractor and enriches the resolved stream', async () => {
        const html = '<script>sources:[{file:"https://strm14.uqload.vc/hls2/xyz/master.m3u8?t=1"}]</script>';
        vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
            return url === 'https://uqload.vc/embed-qk1ciwdne0yk.html' ? new Response(html, { status: 200 }) : new Response('', { status: 404 });
        });
        const stream = await ExtractEmbedStream('https://uqload.vc/embed-qk1ciwdne0yk.html');
        expect(stream).toEqual({
            url: 'https://strm14.uqload.vc/hls2/xyz/master.m3u8?t=1',
            kind: 'hls',
            mimeType: 'application/vnd.apple.mpegurl',
            host: 'uqload',
            embedUrl: 'https://uqload.vc/embed-qk1ciwdne0yk.html'
        });
    });

    it('routes vidmoly embeds to its extractor', async () => {
        const html = `<script>sources: [{ file: 'https://prx-1316-ant.vmptp.online/hls2/abc/master.m3u8?t=1&e=43200' }]</script>`;
        vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
            return url === 'https://vidmoly.live/embed-l6azg82twp0d.html' ? new Response(html, { status: 200 }) : new Response('', { status: 404 });
        });
        const stream = await ExtractEmbedStream('https://vidmoly.live/embed-l6azg82twp0d.html');
        expect(stream).toEqual({
            url: 'https://prx-1316-ant.vmptp.online/hls2/abc/master.m3u8?t=1&e=43200',
            kind: 'hls',
            mimeType: 'application/vnd.apple.mpegurl',
            host: 'vidmoly',
            embedUrl: 'https://vidmoly.live/embed-l6azg82twp0d.html'
        });
    });
});
