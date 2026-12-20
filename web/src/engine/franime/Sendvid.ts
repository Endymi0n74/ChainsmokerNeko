import type { ExtractedStream } from './Types';
import { ErrorMessage, FranimeError } from './Types';
import { HostMatches, SendvidDomains } from './HostRules';

/**
 * Normalizes FRAnime sendvid URLs, including the malformed
 * https://sendvid.com/embed/embed/<id> form seen in the catalog.
 */
export function NormalizeSendvidEmbedURL(input: string): string {
    let url: URL;
    try {
        url = new URL(input);
    } catch {
        throw new FranimeError(`sendvid : URL d'embed invalide (${input}).`, 'EXTRACTION_FAILED');
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        throw new FranimeError(`sendvid : protocole non pris en charge (${url.protocol}).`, 'EXTRACTION_FAILED');
    }
    if (!HostMatches(url.hostname, SendvidDomains)) {
        throw new FranimeError(`sendvid : hôte non reconnu (${url.hostname}).`, 'UNSUPPORTED_HOST');
    }
    const segments = url.pathname.split('/').filter(segment => segment.length > 0 && segment.toLowerCase() !== 'embed');
    const id = segments[0] ?? '';
    if (!/^[A-Za-z0-9_-]+$/.test(id)) {
        throw new FranimeError(`sendvid : identifiant introuvable dans ${input}.`, 'EXTRACTION_FAILED');
    }
    return `${url.origin}/embed/${id}`;
}

export function FindSendvidStreamURL(html: string): string | null {
    const normalized = html.replace(/&amp;/g, '&').replace(/\\u0026/gi, '&').replace(/\\\//g, '/');
    for (const match of normalized.matchAll(/https?:\/\/[^\s"'<>\\]+?\.mp4(?:\?[^\s"'<>\\]*)?/gi)) {
        const candidate = match[0];
        try {
            const url = new URL(candidate);
            const host = url.hostname.toLowerCase();
            if (!host.startsWith('videos') || !host.includes('sendvid')) {
                continue;
            }
            if (!url.searchParams.has('validto') && !url.searchParams.has('hash')) {
                continue;
            }
            return url.href;
        } catch {
            // invalid candidate
        }
    }
    return null;
}

export async function ExtractSendvid(embedUrl: string, fetchImpl: typeof fetch = fetch): Promise<ExtractedStream> {
    const url = NormalizeSendvidEmbedURL(embedUrl);
    let response: Response;
    try {
        response = await fetchImpl(url);
    } catch (error) {
        throw new FranimeError(`sendvid : impossible de charger la page (${ErrorMessage(error)}).`, 'EXTRACTION_FAILED');
    }
    if (!response.ok) {
        throw new FranimeError(`sendvid : HTTP ${response.status}.`, 'EXTRACTION_FAILED', response.status);
    }
    const html = await response.text();
    const streamUrl = FindSendvidStreamURL(html);
    if (!streamUrl) {
        throw new FranimeError('sendvid : URL CDN signée introuvable dans la page embed.', 'EXTRACTION_FAILED');
    }
    return { url: streamUrl, kind: 'mp4', mimeType: 'video/mp4' };
}
