import { Tags } from '../Tags';
import icon from './MangaFire.webp';
import { Fetch, FetchRaw, FetchWindowPreloadScript } from '../platform/FetchProvider';
import { IsCloudFlareChallengePage } from '../platform/FetchProviderCommon';
import { GetBytesFromHex, GetBytesFromUTF8, GetURLBase64FromBytes, GetUTF8FromBytes } from '../BufferEncoder';
import { DecryptAES } from '../Crypto';
import {
    DecoratableMangaScraper,
    Manga,
    Chapter,
    Page,
    type MangaPlugin
} from '../providers/MangaPlugin';
import * as Common from './decorators/Common';
import { AddStalledChallengeReload } from '../platform/ChallengeReload';

const chapterLanguageMap = new Map([
    ['en', Tags.Language.English],
    ['es', Tags.Language.Spanish],
    ['es-la', Tags.Language.Spanish],
    ['fr', Tags.Language.French],
    ['ja', Tags.Language.Japanese],
    ['pt', Tags.Language.Portuguese],
    ['pt-br', Tags.Language.Portuguese]
]);

type APIChapter = {
    id: string;
    number: number;
    name: string;
    language: string;
    type: string;
    created_at: number | null;
};

type APIManga = {
    id: string;
    slug?: string;
    title: string;
};

type APIVolume = {
    id: string;
    number: number;
    name: string;
    language: string;
};

type APIPaged<T> = {
    data?: T[];
    meta?: {
        last_page?: number;
        has_more?: boolean;
    };
};

type APIKeys = {
    prefix: string;
    signKey: string;
    decryptionKey: string;
};

// Fallback keys, used only when the live keys cannot be read from the website (and by the local check scripts).
const API_SIGN_KEY = GetBytesFromHex('58c9e96a4b1b60382292b7f6ab9e199ef52a695b61f1fe7c7ddee57213d40762');
const API_DATA_KEY = GetBytesFromHex('9ac5e4c74d77f3726675720d97ed23e5548246e4ce8d1572b5e12846cb27388e');
const VRF_PREFIX = 'ihs';

class APIError extends Error {
    constructor(public readonly status: number, message: string) {
        super(message);
        this.name = 'APIError';
    }
}

/** A 403 from the API is a real Cloudflare challenge only when it carries the challenge markers. */
export function IsAPIForbiddenChallenge(status: number, cfMitigated: string | null, body: string): boolean {
    return status === 403 && (/challenge/i.test(cfMitigated ?? '') || IsCloudFlareChallengePage(body));
}

/** Explicit API error: a 403 refusal from the site (e.g. retired key) is named as such. */
export function CreateAPIError(status: number, body: string): APIError {
    const detail = body.slice(0, 200);
    return status === 403
        ? new APIError(status, `MangaFire site API refused the request (HTTP 403): ${detail}`)
        : new APIError(status, `MangaFire API error (HTTP ${status}): ${detail}`);
}

function GetHID(identifier: string): string {
    return identifier.split('-', 2)[0];
}

function IsNotFound(error: unknown): boolean {
    return error instanceof APIError && error.status === 404;
}

function Normalize(value: string): string {
    return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

async function InflateRaw(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(stream).text();
}

async function SignHMAC(key: Uint8Array<ArrayBuffer>, data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
    const cryptoKey = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, [ 'sign' ]);
    return new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, data));
}

AddStalledChallengeReload(/^https:\/\/(?:www\.)?mangafire\.to/);

@Common.ImageAjax()
export default class extends DecoratableMangaScraper {

    private readonly apiURL = `${this.URI.origin}/api/v2/`;

    private readonly movedHids = new Map<string, string>();

    private apiKeys?: APIKeys;

    public constructor() {
        super(
            'mangafire',
            'MangaFire',
            'https://mangafire.to',
            Tags.Language.English,
            Tags.Language.French,
            Tags.Language.Japanese,
            Tags.Language.Portuguese,
            Tags.Language.Spanish,
            Tags.Media.Manga,
            Tags.Media.Manhwa,
            Tags.Media.Manhua,
            Tags.Source.Aggregator
        );
    }

    public override get Icon() {
        return icon;
    }

    public override ValidateMangaURL(url: string): boolean {
        return new RegExpSafe(
            `^${this.URI.origin}/title/[^/]+$`
        ).test(url);
    }

    public override async FetchMangas(provider: MangaPlugin): Promise<Manga[]> {
        const mangas: Manga[] = [];
        for (let page = 1; ; page++) {
            const { data, meta } = await this.FetchAPI<APIPaged<APIManga>>(`./titles?page=${page}&limit=50`);
            const items = data ?? [];
            for (const { id, title } of items) {
                if (!id || !title) continue;
                mangas.push(new Manga(this, provider, id, title));
            }
            if (items.length === 0 || !meta?.has_more) break;
        }
        return mangas;
    }

    public override async FetchManga(provider: MangaPlugin, url: string): Promise<Manga> {
        const match = url.match(/\/title\/([^/?#]+)/);
        const identifier = match?.at(1) ?? '';
        if (!identifier) throw new Error(`Invalid MangaFire title URL: ${url}`);
        const { title } = await this.WithCurrentHid(identifier, undefined, async hid => {
            const { data } = await this.FetchAPI<{ data: { title: string } }>(`./titles/${hid}`);
            return data;
        });
        return new Manga(this, provider, identifier, title);
    }

    public override async FetchChapters(manga: Manga): Promise<Chapter[]> {
        const { chapters: chapterItems, volumes: volumeItems } = await this.WithCurrentHid(manga.Identifier, manga.Title, async hid => {
            const chapterEndpoint = (page: number) => `./titles/${hid}/chapters?language=all&order=desc&page=${page}&limit=200&with_total=1`;
            const first = await this.FetchAPI<APIPaged<APIChapter>>(chapterEndpoint(1));
            const chapters = [...first.data ?? []];
            const lastPage = Math.max(1, Number(first.meta?.last_page) || 1);
            for (let page = 2; page <= lastPage; page += 4) {
                const batch = await Promise.all(Array.from({ length: Math.min(4, lastPage - page + 1) }, (_, index) => {
                    return this.FetchAPI<APIPaged<APIChapter>>(chapterEndpoint(page + index));
                }));
                chapters.push(...batch.flatMap(result => result.data ?? []));
            }
            const volumes: APIVolume[] = [];
            for (let page = 1; ; page++) {
                const result = await this.FetchAPI<APIPaged<APIVolume>>(`./titles/${hid}/volumes?language=all&page=${page}&limit=200`);
                const current = result.data ?? [];
                volumes.push(...current);
                if (current.length === 0 || result.meta?.has_more === false) break;
            }
            return { chapters, volumes };
        });
        const chapterList = chapterItems.map(({ id, number, name, language, type, created_at: createdAt }) => {
            const tag = chapterLanguageMap.get(language);
            return new Chapter(
                this, manga, `chapters/${id}`,
                [`Ch. ${number}`, name, type && `(${type})`, `(${language})`].joinTitleSegments(),
                ...tag ? [tag] : [],
                createdAt ? new Date(createdAt * 1000) : undefined
            );
        });
        const volumeList = volumeItems.map(({ id, number, name, language }) => {
            const tag = chapterLanguageMap.get(language);
            return new Chapter(
                this, manga, `volumes/${id}`,
                [`Vol. ${number}`, name, `(${language})`].joinTitleSegments(),
                ...tag ? [tag] : []
            );
        });
        return [...chapterList, ...volumeList];
    }

    public override async FetchPages(chapter: Chapter): Promise<Page[]> {
        const { data: { pages } } = await this.FetchAPI<{ data: { pages: { items: { url: string }[] } } }>(`./${chapter.Identifier}`);
        return pages.items.map(({ url }) => new Page(this, chapter, new URL(url), { Referer: this.URI.href }));
    }

    private async WithCurrentHid<T>(identifier: string, title: string | undefined, action: (hid: string) => Promise<T>): Promise<T> {
        const hid = GetHID(identifier);
        const remembered = this.movedHids.get(hid);
        if (remembered) {
            try {
                return await action(remembered);
            } catch (error) {
                if (!IsNotFound(error)) throw error;
                this.movedHids.delete(hid);
            }
        }
        try {
            return await action(hid);
        } catch (error) {
            if (!IsNotFound(error)) throw error;
            const moved = await this.FindMovedHid(identifier, title);
            if (!moved || moved === hid) throw error;
            this.movedHids.set(hid, moved);
            return action(moved);
        }
    }

    private async FindMovedHid(identifier: string, title: string | undefined): Promise<string | undefined> {
        const slug = identifier.includes('-') ? identifier.substring(identifier.indexOf('-') + 1) : undefined;
        const keywords: string[] = [];
        const trimmedTitle = title?.trim();
        if (trimmedTitle) keywords.push(trimmedTitle);
        const slugKeyword = slug?.replaceAll('-', ' ');
        if (slugKeyword && !keywords.includes(slugKeyword)) keywords.push(slugKeyword);
        if (keywords.length === 0) return undefined;
        const normalizedSlug = slug ? Normalize(slug) : undefined;
        const normalizedTitle = trimmedTitle ? Normalize(trimmedTitle) : undefined;
        for (const keyword of keywords) {
            const { data } = await this.FetchAPI<APIPaged<APIManga>>(`./titles?keyword=${encodeURIComponent(keyword)}&limit=20`);
            const results = data ?? [];
            const slugMatch = normalizedSlug ? results.find(entry => entry.slug && Normalize(entry.slug) === normalizedSlug) : undefined;
            const titleMatch = normalizedTitle ? results.find(entry => entry.title && Normalize(entry.title) === normalizedTitle) : undefined;
            const match = slugMatch ?? titleMatch;
            if (match?.id) return match.id;
        }
        return undefined;
    }

    private async FetchAPIKeys(): Promise<void> {
        if (this.apiKeys) return;
        try {
            const eventName = crypto.randomUUID();
            const keys = await FetchWindowPreloadScript<APIKeys>(new Request(this.URI), `
                (() => {
                    const keys = { prefix: '', signKey: '', decryptionKey: '' };
                    let publishing = false;
                    const publish = () => {
                        if (publishing || !keys.prefix || !keys.signKey || !keys.decryptionKey) return;
                        publishing = true;
                        setInterval(() => window.dispatchEvent(new CustomEvent('${eventName}', { detail: keys })), 250);
                    };
                    const inspectURL = value => {
                        const url = new URL(value instanceof Request ? value.url : value, location.href);
                        if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return;
                        const token = url.searchParams.get('vrf');
                        if (token) keys.prefix = token.split('.')[0];
                        publish();
                    };

                    XMLHttpRequest.prototype.open = new Proxy(XMLHttpRequest.prototype.open, {
                        apply(target, thisArg, args) {
                            inspectURL(args[1]);
                            return Reflect.apply(target, thisArg, args);
                        }
                    });
                    const subtlePrototype = Object.getPrototypeOf(crypto.subtle);
                    const descriptor = Object.getOwnPropertyDescriptor(subtlePrototype, 'importKey');
                    if (descriptor && typeof descriptor.value === 'function' && descriptor.configurable) {
                        Object.defineProperty(subtlePrototype, 'importKey', {
                            ...descriptor,
                            value: new Proxy(descriptor.value, {
                                apply(target, thisArg, args) {
                                    const [format, keyData, algorithm] = args;
                                    const name = typeof algorithm === 'string' ? algorithm : algorithm?.name;
                                    if (format === 'raw' && (name === 'HMAC' || name === 'AES-GCM')) {
                                        const bytes = keyData instanceof ArrayBuffer ? new Uint8Array(keyData) : ArrayBuffer.isView(keyData) ? new Uint8Array(keyData.buffer, keyData.byteOffset, keyData.byteLength) : null;
                                        if (bytes) keys[name === 'HMAC' ? 'signKey' : 'decryptionKey'] = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
                                        publish();
                                    }
                                    return Reflect.apply(target, thisArg, args);
                                }
                            })
                        });
                    }
                })();
            `, `
                new Promise(resolve => {
                    window.addEventListener('${eventName}', event => resolve(event.detail), { once: true });
                });
            `);
            if(!keys?.prefix || !keys?.signKey || !keys?.decryptionKey) {
                throw new Error('API keys were not captured from the website');
            }
            this.apiKeys = keys;
        } catch (error) {
            console.warn('[MangaFire] Could not read the API keys from the website, using the fallback keys:', error instanceof Error ? error.message : String(error));
            this.apiKeys = {
                prefix: VRF_PREFIX,
                signKey: Array.from(API_SIGN_KEY, byte => byte.toString(16).padStart(2, '0')).join(''),
                decryptionKey: Array.from(API_DATA_KEY, byte => byte.toString(16).padStart(2, '0')).join('')
            };
        }
    }

    private async ComputeVrf(target: string): Promise<string> {
        const keys = this.apiKeys;
        if(!keys) throw new Error('MangaFire API keys are not available');
        const period = Math.floor(Date.now() / 1000 / 600).toString(36);
        const mac = await SignHMAC(GetBytesFromHex(keys.signKey), GetBytesFromUTF8(`${period}\n${target}`));
        return `${keys.prefix}.${period}.${GetURLBase64FromBytes(mac).slice(0, 16)}`;
    }

    private async FetchAPI<T extends JSONElement>(endpoint: string): Promise<T> {
        await this.FetchAPIKeys();
        const url = new URL(endpoint, this.apiURL);
        const target = `${url.pathname}${url.search}`;
        const vrf = await this.ComputeVrf(target);
        const requestURL = new URL(`${target}${url.search ? '&' : '?'}vrf=${vrf}`, url.origin);
        const request = new Request(requestURL, { headers: { Accept: 'application/json' } });
        // Raw fetch: the API returns its own JSON error body on 403 (e.g. a retired key). It must
        // reach the caller as an explicit API refusal, not trigger a Cloudflare challenge window.
        const response = await FetchRaw(request);
        if (response.status === 403) {
            const body = new Uint8Array(await response.arrayBuffer());
            const text = GetUTF8FromBytes(body);
            if (IsAPIForbiddenChallenge(response.status, response.headers.get('CF-Mitigated'), text)) {
                // A real Cloudflare challenge on the API still goes through the normal recovery.
                const recovered = await Fetch(request);
                return this.DecodeAPIResponse<T>(recovered, new Uint8Array(await recovered.arrayBuffer()));
            }
            throw CreateAPIError(response.status, text);
        }
        return this.DecodeAPIResponse<T>(response, new Uint8Array(await response.arrayBuffer()));
    }

    private async DecodeAPIResponse<T extends JSONElement>(response: Response, body: Uint8Array<ArrayBuffer>): Promise<T> {
        if (!response.ok) {
            throw CreateAPIError(response.status, GetUTF8FromBytes(body));
        }
        let text: string;
        if (response.headers.get('x-enc') === '1' && body.length > 12) {
            const decrypted = new Uint8Array(await DecryptAES(body.subarray(12), GetBytesFromHex(this.apiKeys?.decryptionKey ?? ''), {
                name: 'AES-GCM',
                iv: body.subarray(0, 12)
            }));
            text = await InflateRaw(decrypted);
        } else {
            text = GetUTF8FromBytes(body);
        }
        return JSON.parse(text) as T;
    }
}
