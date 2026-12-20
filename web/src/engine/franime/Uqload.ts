import type { ExtractedStream } from './Types';
import { ErrorMessage, FranimeError } from './Types';
import { UnpackPackerScripts } from './Packer';
import { HostMatches, UqloadDomains } from './HostRules';

export function NormalizeUqloadEmbedURL(input: string): string {
    let url: URL;
    try {
        url = new URL(input);
    } catch {
        throw new FranimeError(`uqload : URL d'embed invalide (${input}).`, 'EXTRACTION_FAILED');
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        throw new FranimeError(`uqload : protocole non pris en charge (${url.protocol}).`, 'EXTRACTION_FAILED');
    }
    if (!HostMatches(url.hostname, UqloadDomains)) {
        throw new FranimeError(`uqload : hôte non reconnu (${url.hostname}).`, 'UNSUPPORTED_HOST');
    }
    return url.href;
}

/**
 * Finds the HLS stream URL in the unpacked script or raw page. The embed code
 * shown in the URL may differ from the stream code: never rebuild the URL from
 * the embed URL, always read it from the page.
 */
export function FindUqloadStreamURL(sources: string[]): string | null {
    const patterns = [
        /sources\s*:\s*\[[\s\S]*?file\s*:\s*["']([^"']+)["']/i,
        /file\s*:\s*["']([^"']+\.m3u8[^"']*)["']/i,
        /["'](https?:\/\/[^"']+\.m3u8[^"']*)["']/i,
        /(https?:\/\/[^\s"'<>\\]+\.m3u8[^\s"'<>\\]*)/i
    ];
    for (const source of sources) {
        const normalized = source.replace(/\\\//g, '/').replace(/&amp;/g, '&');
        for (const pattern of patterns) {
            const match = normalized.match(pattern);
            if (!match) {
                continue;
            }
            const candidate = match[1].trim();
            if (!/^https?:\/\//i.test(candidate)) {
                continue;
            }
            try {
                const url = new URL(candidate);
                if (url.protocol === 'https:' || url.protocol === 'http:') {
                    return url.href;
                }
            } catch {
                // invalid candidate, try next pattern
            }
        }
    }
    return null;
}

export async function ExtractUqload(embedUrl: string, fetchImpl: typeof fetch = fetch): Promise<ExtractedStream> {
    const url = NormalizeUqloadEmbedURL(embedUrl);
    let response: Response;
    try {
        response = await fetchImpl(url);
    } catch (error) {
        throw new FranimeError(`uqload : impossible de charger la page (${ErrorMessage(error)}).`, 'EXTRACTION_FAILED');
    }
    if (!response.ok) {
        throw new FranimeError(`uqload : HTTP ${response.status}.`, 'EXTRACTION_FAILED', response.status);
    }
    const html = await response.text();
    const unpacked = UnpackPackerScripts(html);
    const streamUrl = FindUqloadStreamURL([ ...unpacked, html ]);
    if (!streamUrl) {
        throw new FranimeError('uqload : flux m3u8 introuvable dans la page embed.', 'EXTRACTION_FAILED');
    }
    return { url: streamUrl, kind: 'hls', mimeType: 'application/vnd.apple.mpegurl' };
}
