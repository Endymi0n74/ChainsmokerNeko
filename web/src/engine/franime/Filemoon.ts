import type { ExtractedStream, StreamVariant } from './Types';
import { NormalizeStreamVariants } from './Hls';
import { ErrorMessage, FranimeError } from './Types';
import { Base64UrlEncode, Base64UrlToBytes, TextToBytes, ToArrayBuffer } from './Bytes';
import { SolveFilemoonPow } from './FilemoonPow';
import { FilemoonDomains, HostMatches } from './HostRules';

interface FilemoonIdentity {
    privateKey: CryptoKey;
    publicJwk: JsonWebKey;
}

export interface FilemoonFingerprint {
    token: string;
    viewer_id: string;
    device_id: string;
    confidence: number;
}

interface FilemoonPlayback {
    algorithm?: string;
    iv?: string;
    payload?: string;
    key_parts?: string[];
    version?: string | number;
    expires_at?: string;
}

interface FilemoonSource {
    quality?: string;
    label?: string;
    mime_type?: string;
    url?: string;
    bitrate_kbps?: number;
    height?: number;
    size_bytes?: number;
}

function SourceKind(source: FilemoonSource): 'hls' | 'mp4' {
    const mimeType = typeof source.mime_type === 'string' ? source.mime_type : '';
    const url = typeof source.url === 'string' ? source.url : '';
    return /mpegurl/i.test(mimeType) || /\.m3u8(?:\?|$)/i.test(url) ? 'hls' : 'mp4';
}

interface FilemoonDecryptedPayload {
    sources?: FilemoonSource[];
}

export interface FilemoonBundleInfo {
    scripts: string[];
    chunks: string[];
}

export interface FilemoonEmbedInfo {
    baseUrl: string;
    code: string;
}

export function NormalizeFilemoonEmbedURL(input: string): FilemoonEmbedInfo {
    let url: URL;
    try {
        url = new URL(input);
    } catch {
        throw new FranimeError(`filemoon : URL d'embed invalide (${input}).`, 'EXTRACTION_FAILED');
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        throw new FranimeError(`filemoon : protocole non pris en charge (${url.protocol}).`, 'EXTRACTION_FAILED');
    }
    if (!HostMatches(url.hostname, FilemoonDomains)) {
        throw new FranimeError(`filemoon : hôte non reconnu (${url.hostname}).`, 'UNSUPPORTED_HOST');
    }
    const match = url.pathname.match(/^\/(?:e|embed|v)\/([^/?#]+)/);
    if (!match || !/^[A-Za-z0-9_-]+$/.test(match[1])) {
        throw new FranimeError(`filemoon : code vidéo introuvable dans ${input}.`, 'EXTRACTION_FAILED');
    }
    return { baseUrl: url.origin, code: match[1] };
}

export function ParseScriptSources(html: string, baseUrl: string): string[] {
    const scripts: string[] = [];
    for (const match of html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) {
        try {
            scripts.push(new URL(match[1], baseUrl).href);
        } catch {
            // invalid script URL
        }
    }
    return scripts;
}

export function ParseChunkNames(scriptText: string): string[] {
    const names = new Set<string>();
    for (const match of scriptText.matchAll(/[A-Za-z0-9_-]+-[A-Za-z0-9_-]{8}\.js/g)) {
        names.add(match[0]);
    }
    return [ ...names ];
}

/**
 * Follows the hashed Vite bundle names exposed by the embed page. Extraction
 * itself only uses the versionless API endpoints (never a hardcoded chunk
 * name); this discovery is used to enrich diagnostics when the API changes.
 */
export async function DiscoverFilemoonBundles(embedUrl: string, fetchImpl: typeof fetch = fetch): Promise<FilemoonBundleInfo> {
    const { baseUrl } = NormalizeFilemoonEmbedURL(embedUrl);
    const response = await fetchImpl(embedUrl);
    if (!response.ok) {
        throw new FranimeError(`filemoon : page embed HTTP ${response.status}.`, 'EXTRACTION_FAILED', response.status);
    }
    const html = await response.text();
    const scripts = ParseScriptSources(html, baseUrl);
    const chunks = new Set<string>();
    for (const script of scripts) {
        try {
            const scriptResponse = await fetchImpl(script);
            if (!scriptResponse.ok) {
                continue;
            }
            const code = await scriptResponse.text();
            for (const chunk of ParseChunkNames(code)) {
                chunks.add(chunk);
            }
        } catch {
            // best effort diagnostics only
        }
    }
    return { scripts, chunks: [ ...chunks ].sort() };
}

export function BuildFilemoonClient(): { client: Record<string, unknown>; entropy: 'low' | 'medium' | 'high' } {
    const nav = typeof navigator === 'undefined' ? null : navigator;
    const win = typeof window === 'undefined' ? null : window;
    const client: Record<string, unknown> = { user_agent: nav?.userAgent ?? '' };
    if (nav) {
        client.languages = Array.isArray(nav.languages)
            ? nav.languages.filter(language => typeof language === 'string' && language.trim().length > 0)
            : nav.language ? [ nav.language ] : [];
        try {
            client.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        } catch {
            // timezone unavailable
        }
        client.hardware_concurrency = nav.hardwareConcurrency || undefined;
        const memory = nav['deviceMemory'];
        client.device_memory = typeof memory === 'number' ? memory : undefined;
        client.touch_points = typeof nav.maxTouchPoints === 'number' ? nav.maxTouchPoints : undefined;
        const extra = { vendor: nav.vendor || undefined, appVersion: nav.appVersion || undefined };
        if (extra.vendor || extra.appVersion) {
            client.extra = extra;
        }
    }
    if (win) {
        client.pixel_ratio = win.devicePixelRatio || 1;
        if (win.screen) {
            client.screen_width = win.screen.width;
            client.screen_height = win.screen.height;
            client.color_depth = win.screen.colorDepth;
        }
    }
    const browserLike = !!nav && 'userAgentData' in nav;
    const signals = [ client.hardware_concurrency, client.device_memory, client.screen_width, client.pixel_ratio, client.color_depth ]
        .filter(value => value !== undefined && value !== null && value !== 0).length;
    let entropy: 'low' | 'medium' | 'high' = 'low';
    if (browserLike) {
        entropy = signals >= 4 ? 'high' : signals >= 2 ? 'medium' : 'low';
    }
    return { client, entropy };
}

export class FilemoonExtractor {

    private readonly fetchImpl: typeof fetch;
    private readonly cryptoImpl: Crypto;
    private readonly now: () => number;
    private identity: FilemoonIdentity | null = null;
    private fingerprint: { value: FilemoonFingerprint; expiresAt: number } | null = null;

    public constructor(fetchImpl: typeof fetch = fetch, cryptoImpl: Crypto = globalThis.crypto, now: () => number = () => Date.now()) {
        this.fetchImpl = fetchImpl;
        this.cryptoImpl = cryptoImpl;
        this.now = now;
    }

    public async Extract(embedUrl: string): Promise<ExtractedStream> {
        const { baseUrl, code } = NormalizeFilemoonEmbedURL(embedUrl);
        try {
            return await this.ExtractOnce(baseUrl, code);
        } catch (error) {
            if (error instanceof FranimeError && error.code === 'FILEMOON_SESSION') {
                this.fingerprint = null;
                return this.ExtractOnce(baseUrl, code);
            }
            throw error;
        }
    }

    private async ExtractOnce(baseUrl: string, code: string): Promise<ExtractedStream> {
        const fingerprint = await this.GetFingerprint(baseUrl);
        const encodedCode = encodeURIComponent(code);
        const captcha = await this.PostJson<{ pow_nonce?: string; pow_difficulty?: number; pow_token?: string }>(
            `${baseUrl}/api/videos/${encodedCode}/embed/captcha`,
            { fingerprint }
        );
        if (typeof captcha.pow_nonce !== 'string' || typeof captcha.pow_token !== 'string' || typeof captcha.pow_difficulty !== 'number') {
            throw new FranimeError('filemoon : réponse du défi anti-bot invalide.', 'FILEMOON_API');
        }
        const solution = await SolveFilemoonPow(captcha.pow_nonce, captcha.pow_difficulty);
        const verify = await this.PostJson<{ status?: string; token?: string; reason?: string }>(
            `${baseUrl}/api/videos/${encodedCode}/embed/captcha/verify`,
            { pow_token: captcha.pow_token, solution, fingerprint }
        );
        if (verify.status !== 'ok' || typeof verify.token !== 'string' || !verify.token) {
            const reason = verify.reason ? ` (${verify.reason})` : '';
            throw new FranimeError(`filemoon : vérification anti-bot refusée${reason}.`, 'EXTRACTION_FAILED');
        }
        const response = await this.PostJson<{ playback?: FilemoonPlayback }>(
            `${baseUrl}/api/videos/${encodedCode}/embed/playback`,
            { fingerprint },
            { 'X-Captcha-Token': verify.token }
        );
        if (!response.playback) {
            throw new FranimeError('filemoon : configuration de lecture absente.', 'FILEMOON_API');
        }
        const payload = await this.DecryptPlayback(response.playback);
        const sources = Array.isArray(payload.sources)
            ? payload.sources.filter((source): source is FilemoonSource => !!source && typeof source.url === 'string' && /^https?:\/\//i.test(source.url))
            : [];
        if (sources.length === 0) {
            throw new FranimeError('filemoon : aucun flux vidéo dans la configuration déchiffrée.', 'EXTRACTION_FAILED');
        }
        sources.sort((left, right) => (right.height ?? 0) - (left.height ?? 0) || (right.bitrate_kbps ?? 0) - (left.bitrate_kbps ?? 0));
        const source = sources[0];
        const mimeType = typeof source.mime_type === 'string' ? source.mime_type : undefined;
        const kind = SourceKind(source);
        const variants: StreamVariant[] = sources.map(item => {
            const height = typeof item.height === 'number' ? item.height : undefined;
            let label = 'flux';
            if (typeof item.label === 'string' && item.label.trim()) {
                label = item.label.trim();
            } else if (height !== undefined) {
                label = `${height}p`;
            }
            return {
                url: item.url,
                kind: SourceKind(item),
                label,
                height,
                bandwidth: typeof item.bitrate_kbps === 'number' ? Math.round(item.bitrate_kbps * 1000) : undefined,
                sizeBytes: typeof item.size_bytes === 'number' ? item.size_bytes : undefined,
                mimeType: typeof item.mime_type === 'string' ? item.mime_type : undefined
            };
        });
        const normalized = NormalizeStreamVariants(variants);
        const stream: ExtractedStream = {
            url: source.url,
            kind,
            label: typeof source.label === 'string' ? source.label : undefined,
            height: typeof source.height === 'number' ? source.height : undefined,
            sizeBytes: typeof source.size_bytes === 'number' ? source.size_bytes : undefined,
            mimeType
        };
        if (normalized.length > 1) {
            stream.variants = normalized;
        }
        return stream;
    }

    private async GetIdentity(): Promise<FilemoonIdentity> {
        if (this.identity) {
            return this.identity;
        }
        const keyPair = await this.cryptoImpl.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [ 'sign', 'verify' ]) as CryptoKeyPair;
        const publicJwk = await this.cryptoImpl.subtle.exportKey('jwk', keyPair.publicKey) as JsonWebKey;
        this.identity = { privateKey: keyPair.privateKey, publicJwk };
        return this.identity;
    }

    private async GetFingerprint(baseUrl: string): Promise<FilemoonFingerprint> {
        const now = this.now();
        if (this.fingerprint && this.fingerprint.expiresAt - 30_000 > now) {
            return this.fingerprint.value;
        }
        const identity = await this.GetIdentity();
        const challenge = await this.PostJson<{ challenge_id?: string; nonce?: string }>(`${baseUrl}/api/videos/access/challenge`, undefined);
        if (typeof challenge.challenge_id !== 'string' || typeof challenge.nonce !== 'string') {
            throw new FranimeError('filemoon : défi d\'appareil invalide.', 'FILEMOON_API');
        }
        const signature = await this.cryptoImpl.subtle.sign(
            { name: 'ECDSA', hash: { name: 'SHA-256' } },
            identity.privateKey,
            ToArrayBuffer(TextToBytes(challenge.nonce))
        );
        const { client, entropy } = BuildFilemoonClient();
        const attestation = await this.PostJson<{ viewer_id?: string; device_id?: string; token?: string; confidence?: number; expires_at?: string }>(
            `${baseUrl}/api/videos/access/attest`,
            {
                viewer_id: '',
                device_id: '',
                challenge_id: challenge.challenge_id,
                nonce: challenge.nonce,
                signature: Base64UrlEncode(new Uint8Array(signature)),
                public_key: identity.publicJwk,
                client,
                storage: {},
                attributes: { entropy }
            }
        );
        if (typeof attestation.token !== 'string' || typeof attestation.viewer_id !== 'string' || typeof attestation.device_id !== 'string') {
            throw new FranimeError('filemoon : attestation d\'appareil invalide.', 'FILEMOON_API');
        }
        const fingerprint: FilemoonFingerprint = {
            token: attestation.token,
            viewer_id: attestation.viewer_id,
            device_id: attestation.device_id,
            confidence: typeof attestation.confidence === 'number' ? attestation.confidence : 0
        };
        const expiresAt = typeof attestation.expires_at === 'string' ? Date.parse(attestation.expires_at) : NaN;
        this.fingerprint = { value: fingerprint, expiresAt: Number.isFinite(expiresAt) ? expiresAt : now + 5 * 60_000 };
        return fingerprint;
    }

    private async DecryptPlayback(playback: FilemoonPlayback): Promise<FilemoonDecryptedPayload> {
        if (playback.algorithm && playback.algorithm !== 'AES-256-GCM' && playback.algorithm !== 'AES-GCM') {
            throw new FranimeError(`filemoon : algorithme de chiffrement non pris en charge (${playback.algorithm}).`, 'EXTRACTION_FAILED');
        }
        if (typeof playback.iv !== 'string' || typeof playback.payload !== 'string' || !Array.isArray(playback.key_parts)) {
            throw new FranimeError('filemoon : données de lecture chiffrées invalides.', 'FILEMOON_API');
        }
        const parts = playback.key_parts;
        const version = Number(playback.version);
        let indices: number[] = [];
        if (Number.isInteger(version) && version >= 1 && version <= 20) {
            const other = 31 - version;
            if (version <= parts.length && other >= 1 && other <= parts.length) {
                indices = [ version, other ];
            }
        }
        if (indices.length === 0) {
            indices = parts.map((_part, index) => index + 1);
        }
        const chunks = indices
            .map(index => parts[index - 1])
            .filter((part): part is string => typeof part === 'string' && part.length > 0)
            .map(part => Base64UrlToBytes(part));
        const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
        const keyBytes = new Uint8Array(total);
        let offset = 0;
        for (const chunk of chunks) {
            keyBytes.set(chunk, offset);
            offset += chunk.length;
        }
        if (keyBytes.length !== 32) {
            throw new FranimeError(`filemoon : clé AES invalide (${keyBytes.length} octets).`, 'EXTRACTION_FAILED');
        }
        try {
            const key = await this.cryptoImpl.subtle.importKey('raw', ToArrayBuffer(keyBytes), { name: 'AES-GCM' }, false, [ 'decrypt' ]);
            const plain = await this.cryptoImpl.subtle.decrypt(
                { name: 'AES-GCM', iv: ToArrayBuffer(Base64UrlToBytes(playback.iv)) },
                key,
                ToArrayBuffer(Base64UrlToBytes(playback.payload))
            );
            return JSON.parse(new TextDecoder().decode(plain)) as FilemoonDecryptedPayload;
        } catch (error) {
            throw new FranimeError(`filemoon : échec du déchiffrement AES-GCM (${ErrorMessage(error)}).`, 'EXTRACTION_FAILED');
        }
    }

    private async PostJson<T>(url: string, body: unknown, headers: Record<string, string> = {}): Promise<T> {
        const init: RequestInit = {
            method: 'POST',
            credentials: 'include',
            headers: body === undefined ? { ...headers } : { 'Content-Type': 'application/json', ...headers }
        };
        if (body !== undefined) {
            init.body = JSON.stringify(body);
        }
        let response: Response;
        try {
            response = await this.fetchImpl(url, init);
        } catch (error) {
            throw new FranimeError(`filemoon : requête impossible (${ErrorMessage(error)}).`, 'NETWORK');
        }
        const text = await response.text();
        if (!response.ok) {
            let detail = '';
            try {
                const parsed = JSON.parse(text) as { error?: unknown };
                if (typeof parsed.error === 'string') {
                    detail = parsed.error;
                }
            } catch {
                // non JSON error body
            }
            const sessionError = response.status === 401 || response.status === 403 || response.status === 405;
            const code = sessionError ? 'FILEMOON_SESSION' : 'FILEMOON_API';
            throw new FranimeError(`filemoon : HTTP ${response.status}${detail ? ` — ${detail}` : ''}.`, code, response.status);
        }
        try {
            return JSON.parse(text) as T;
        } catch {
            throw new FranimeError('filemoon : réponse JSON invalide.', 'FILEMOON_API', response.status);
        }
    }
}

export const DefaultFilemoonExtractor = new FilemoonExtractor();

export async function ExtractFilemoon(embedUrl: string): Promise<ExtractedStream> {
    return DefaultFilemoonExtractor.Extract(embedUrl);
}
