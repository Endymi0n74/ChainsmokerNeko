import type { ExtractedStream } from './Types';
import { ErrorMessage, FranimeError } from './Types';
import { HostMatches, IsStrictSubdomain, VidmolyDomains, VidmolyStreamDomain } from './HostRules';

/**
 * Normalizes a FRAnime vidmoly embed URL. Only the allowlisted vidmoly embed
 * domains are accepted, with the canonical /embed-<id>.html path.
 */
export function NormalizeVidmolyEmbedURL(input: string): string {
    let url: URL;
    try {
        url = new URL(input);
    } catch {
        throw new FranimeError(`vidmoly : URL d'embed invalide (${input}).`, 'EXTRACTION_FAILED');
    }
    if (url.protocol !== 'https:') {
        throw new FranimeError(`vidmoly : l'URL d'embed doit utiliser HTTPS (${url.protocol}).`, 'EXTRACTION_FAILED');
    }
    if (url.username || url.password || url.port) {
        throw new FranimeError('vidmoly : identifiants ou port interdits dans l\'URL d\'embed.', 'EXTRACTION_FAILED');
    }
    if (!HostMatches(url.hostname, VidmolyDomains)) {
        throw new FranimeError(`vidmoly : hôte non reconnu (${url.hostname}).`, 'UNSUPPORTED_HOST');
    }
    const match = url.pathname.match(/^\/embed-([A-Za-z0-9_-]+)\.html$/);
    if (!match) {
        throw new FranimeError(`vidmoly : identifiant introuvable dans ${input}.`, 'EXTRACTION_FAILED');
    }
    return `${url.origin}/embed-${match[1]}.html`;
}

/**
 * Accepts only HTTPS master.m3u8 URLs hosted on a real subdomain of
 * vmptp.online (never the bare domain, a look-alike suffix, another host,
 * credentials or a custom port).
 */
export function NormalizeVidmolyStreamURL(input: string): string {
    let url: URL;
    try {
        url = new URL(input);
    } catch {
        throw new FranimeError(`vidmoly : URL de flux invalide (${input}).`, 'EXTRACTION_FAILED');
    }
    if (url.protocol !== 'https:') {
        throw new FranimeError(`vidmoly : le flux doit utiliser HTTPS (${url.protocol}).`, 'EXTRACTION_FAILED');
    }
    if (url.username || url.password || url.port) {
        throw new FranimeError('vidmoly : identifiants ou port interdits dans l\'URL de flux.', 'EXTRACTION_FAILED');
    }
    if (!IsStrictSubdomain(url.hostname, VidmolyStreamDomain)) {
        throw new FranimeError(`vidmoly : hôte de flux non reconnu (${url.hostname}).`, 'UNSUPPORTED_HOST');
    }
    if (!url.pathname.endsWith('/master.m3u8')) {
        throw new FranimeError('vidmoly : le flux doit pointer vers master.m3u8.', 'EXTRACTION_FAILED');
    }
    return url.href;
}

/**
 * Finds the master playlist URL in the embed page. Every candidate URL is
 * validated with NormalizeVidmolyStreamURL, so thumbnails, helper endpoints
 * and foreign hosts are ignored.
 */
export function FindVidmolyStreamURL(html: string): string | null {
    const normalized = html
        .replace(/\\u0026/gi, '&')
        .replace(/&amp;/g, '&')
        .replace(/\\\//g, '/');
    let hasDeclaredSource = false;
    for (const match of normalized.matchAll(/sources\s*:\s*\[\s*\{[\s\S]{0,300}?file\s*:\s*['"]([^'"]+)['"]/gi)) {
        hasDeclaredSource = true;
        try {
            return NormalizeVidmolyStreamURL(match[1]);
        } catch {
            // declared source is not the allowed master playlist, keep looking
        }
    }
    if (hasDeclaredSource) {
        return null;
    }
    for (const match of normalized.matchAll(/https?:\/\/[^\s"'<>\\]+/gi)) {
        const candidate = match[0].replace(/[),;]+$/g, '');
        try {
            return NormalizeVidmolyStreamURL(candidate);
        } catch {
            // not the allowed master playlist, keep looking
        }
    }
    return null;
}

export async function ExtractVidmoly(embedUrl: string, fetchImpl: typeof fetch = fetch): Promise<ExtractedStream> {
    const url = NormalizeVidmolyEmbedURL(embedUrl);
    let response: Response;
    try {
        response = await fetchImpl(url);
    } catch (error) {
        throw new FranimeError(`vidmoly : impossible de charger la page (${ErrorMessage(error)}).`, 'EXTRACTION_FAILED');
    }
    if (!response.ok) {
        throw new FranimeError(`vidmoly : HTTP ${response.status}.`, 'EXTRACTION_FAILED', response.status);
    }
    const html = await response.text();
    const streamUrl = FindVidmolyStreamURL(html);
    if (!streamUrl) {
        throw new FranimeError('vidmoly : flux master.m3u8 introuvable dans la page embed.', 'EXTRACTION_FAILED');
    }
    return { url: streamUrl, kind: 'hls', mimeType: 'application/vnd.apple.mpegurl' };
}
