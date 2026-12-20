import type { FranimeAnime } from './Types';
import { ErrorMessage, FranimeError } from './Types';
import { Base64UrlToBytes, BytesToBinaryText } from './Bytes';

export const FranimeApiBase = 'https://api.franime.fr';
export const FranimeSiteOrigin = 'https://franime.fr';

const CatalogPath = '/api/animes/';
const CatalogTtlMs = 15 * 60 * 1000;
const DefaultMinIntervalMs = 1500;
const DefaultRetryBaseDelayMs = 2000;
const DefaultMaxAttempts = 4;

type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export interface FranimeApiOptions {
    fetch?: FetchLike;
    minIntervalMs?: number;
    retryBaseDelayMs?: number;
    maxAttempts?: number;
    sleep?: (delayMs: number) => Promise<void>;
    now?: () => number;
}

/**
 * Serializes calls and keeps a minimum delay between their start times, so the
 * FRAnime API (Cloudflare protected, HTTP 429 after bursts) is never hammered.
 */
export class SerialRateLimiter {

    private tail: Promise<void> = Promise.resolve();
    private lastStartedAt = -Infinity;
    private readonly minIntervalMs: number;
    private readonly sleep: (delayMs: number) => Promise<void>;
    private readonly now: () => number;

    public constructor(minIntervalMs: number, sleep: (delayMs: number) => Promise<void>, now: () => number) {
        this.minIntervalMs = minIntervalMs;
        this.sleep = sleep;
        this.now = now;
    }

    public Schedule<T>(task: () => Promise<T>): Promise<T> {
        const run = this.tail.then(async () => {
            const wait = this.lastStartedAt + this.minIntervalMs - this.now();
            if (wait > 0) {
                await this.sleep(wait);
            }
            this.lastStartedAt = this.now();
            return task();
        });
        this.tail = run.then(() => undefined, () => undefined);
        return run;
    }
}

/**
 * Builds a request carrying the browser-like headers the FRAnime API expects.
 * In the Rust variant, the patched Request moves Referer/Origin into
 * X-FetchAPI-* headers which fetch_provider.rs injects as real headers.
 */
export function CreateFranimeRequest(url: string): Request {
    return new Request(url, {
        method: 'GET',
        headers: {
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Origin': FranimeSiteOrigin,
            'Referer': `${FranimeSiteOrigin}/`
        }
    });
}

/**
 * Extracts the player URL from a FRAnime watch2 response. The response carries
 * several decoy parameters; only one decodes as base64url, then hex, then single-byte XOR.
 */
export function DecodeWatch2URL(watch2Text: string): string | null {
    const text = watch2Text.trim();
    if (!text) {
        return null;
    }
    let parsed: URL;
    try {
        parsed = new URL(text);
    } catch {
        return null;
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return null;
    }
    const candidates = [ ...parsed.searchParams.values() ];
    if (candidates.length === 0) {
        candidates.push(text);
    }
    for (const candidate of candidates) {
        const decoded = DecodeWatch2Token(candidate);
        if (decoded) {
            return decoded;
        }
    }
    return null;
}

export function DecodeWatch2Token(token: string): string | null {
    if (!token) {
        return null;
    }
    let bytes: Uint8Array;
    try {
        bytes = Base64UrlToBytes(token);
    } catch {
        return null;
    }
    const hex = BytesToBinaryText(bytes).trim();
    if (hex.length < 2 || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
        return null;
    }
    const encrypted = new Uint8Array(hex.length / 2);
    for (let index = 0; index < encrypted.length; index++) {
        encrypted[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
    }
    for (let key = 0; key < 256; key++) {
        const plainBytes = new Uint8Array(encrypted.length);
        for (let index = 0; index < encrypted.length; index++) {
            plainBytes[index] = encrypted[index] ^ key;
        }
        const candidate = BytesToBinaryText(plainBytes);
        if (!/^https?:\/\/[^\s]+$/i.test(candidate)) {
            continue;
        }
        try {
            const url = new URL(candidate);
            if (url.protocol === 'https:' || url.protocol === 'http:') {
                return candidate;
            }
        } catch {
            // not a valid URL, keep searching
        }
    }
    return null;
}

export class FranimeApi {

    private readonly fetchImpl: FetchLike;
    private readonly retryBaseDelayMs: number;
    private readonly maxAttempts: number;
    private readonly sleep: (delayMs: number) => Promise<void>;
    private readonly now: () => number;
    private readonly limiter: SerialRateLimiter;
    private catalogCache: { data: FranimeAnime[]; fetchedAt: number } | null = null;
    private catalogPromise: Promise<FranimeAnime[]> | null = null;

    public constructor(options: FranimeApiOptions = {}) {
        this.fetchImpl = options.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
        this.retryBaseDelayMs = options.retryBaseDelayMs ?? DefaultRetryBaseDelayMs;
        this.maxAttempts = Math.max(1, options.maxAttempts ?? DefaultMaxAttempts);
        this.sleep = options.sleep ?? (delayMs => new Promise(resolve => setTimeout(resolve, delayMs)));
        this.now = options.now ?? (() => Date.now());
        this.limiter = new SerialRateLimiter(options.minIntervalMs ?? DefaultMinIntervalMs, this.sleep, this.now);
    }

    public ClearCatalogCache(): void {
        this.catalogCache = null;
    }

    public async LoadCatalog(force = false): Promise<FranimeAnime[]> {
        const now = this.now();
        if (!force && this.catalogCache && now - this.catalogCache.fetchedAt < CatalogTtlMs) {
            return this.catalogCache.data;
        }
        if (!force && this.catalogPromise) {
            return this.catalogPromise;
        }
        const request = this.limiter.Schedule(() => this.FetchCatalog()).finally(() => {
            if (this.catalogPromise === request) {
                this.catalogPromise = null;
            }
        });
        this.catalogPromise = request;
        return request;
    }

    public async ResolvePlayerURL(animeId: number, seasonIndex: number, episodeIndex: number, lang: string, playerIndex: number): Promise<string> {
        const normalizedLang = lang.trim().toLowerCase();
        const valid = Number.isInteger(animeId)
            && Number.isInteger(seasonIndex) && seasonIndex >= 0
            && Number.isInteger(episodeIndex) && episodeIndex >= 0
            && Number.isInteger(playerIndex) && playerIndex >= 0
            && /^[a-z0-9_-]+$/.test(normalizedLang);
        if (!valid) {
            throw new FranimeError('Paramètres de résolution FRAnime invalides', 'INVALID_ARGUMENT');
        }
        const url = `${FranimeApiBase}/api/anime/${animeId}/${seasonIndex}/${episodeIndex}/${encodeURIComponent(normalizedLang)}/${playerIndex}`;
        return this.limiter.Schedule(() => this.ResolveWithRetry(url));
    }

    private async FetchCatalog(): Promise<FranimeAnime[]> {
        let response: Response;
        try {
            response = await this.fetchImpl(CreateFranimeRequest(`${FranimeApiBase}${CatalogPath}`));
        } catch (error) {
            throw new FranimeError(`Impossible de joindre le catalogue FRAnime : ${ErrorMessage(error)}`, 'CATALOG_FAILED');
        }
        const text = await response.text();
        if (response.status === 429) {
            throw new FranimeError('Catalogue FRAnime temporairement limité (HTTP 429), réessayez dans quelques minutes.', 'RATE_LIMITED', 429);
        }
        if (!response.ok) {
            throw new FranimeError(`Catalogue FRAnime indisponible (HTTP ${response.status}).`, 'CATALOG_FAILED', response.status);
        }
        let parsed: unknown;
        try {
            parsed = JSON.parse(text);
        } catch {
            throw new FranimeError('Réponse illisible du catalogue FRAnime.', 'CATALOG_FAILED');
        }
        if (!Array.isArray(parsed)) {
            throw new FranimeError('Réponse inattendue du catalogue FRAnime.', 'CATALOG_FAILED');
        }
        const data = parsed.filter((entry): entry is FranimeAnime => {
            if (!entry || typeof entry !== 'object') {
                return false;
            }
            const candidate = entry as Partial<FranimeAnime>;
            return typeof candidate.id === 'number' && typeof candidate.title === 'string';
        });
        if (data.length === 0) {
            throw new FranimeError('Le catalogue FRAnime est vide.', 'CATALOG_FAILED');
        }
        this.catalogCache = { data, fetchedAt: this.now() };
        return data;
    }

    private async ResolveWithRetry(url: string): Promise<string> {
        let lastError: FranimeError | null = null;
        for (let attempt = 0; attempt < this.maxAttempts; attempt++) {
            if (attempt > 0) {
                const delay = this.retryBaseDelayMs * 2 ** (attempt - 1);
                await this.sleep(delay);
            }
            let response: Response;
            try {
                response = await this.fetchImpl(CreateFranimeRequest(url));
            } catch (error) {
                lastError = new FranimeError(`Impossible de joindre l'API FRAnime : ${ErrorMessage(error)}`, 'NETWORK');
                continue;
            }
            const text = (await response.text()).trim();
            if (response.status === 429) {
                lastError = new FranimeError('API FRAnime limitée (HTTP 429).', 'RATE_LIMITED', 429);
                continue;
            }
            if (response.status === 404) {
                throw new FranimeError(ExtractApiMessage(text) ?? 'Aucun lecteur disponible pour cet épisode.', 'NO_PLAYER', 404);
            }
            if (!response.ok) {
                throw new FranimeError(`API FRAnime : HTTP ${response.status}.`, 'RESOLUTION_FAILED', response.status);
            }
            const decoded = DecodeWatch2URL(text);
            if (!decoded) {
                throw new FranimeError('Réponse inattendue de l\'API FRAnime (limite de débit ou en-têtes refusés).', 'RESOLUTION_FAILED', response.status);
            }
            return decoded;
        }
        throw lastError ?? new FranimeError('API FRAnime indisponible après plusieurs tentatives.', 'RATE_LIMITED', 429);
    }
}

function ExtractApiMessage(text: string): string | null {
    try {
        const parsed = JSON.parse(text) as { msg?: unknown };
        if (typeof parsed.msg === 'string' && parsed.msg.trim()) {
            return parsed.msg.trim();
        }
    } catch {
        // not JSON
    }
    return null;
}

export const FranimeApiClient = new FranimeApi();
