import fs from 'node:fs';
import path from 'node:path';
import { createHmac, webcrypto } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

/**
 * Capture the MangaFire API v2 credentials from the live site and verify them against the
 * live API.
 *
 * MangaFire signs every API v2 request with an HMAC key and encrypts the responses with an
 * AES-GCM key; both keys and the `vrf` token prefix change without notice (the API then
 * answers 403 key_retired). This local maintenance helper opens Microsoft Edge headless,
 * hooks the WebCrypto calls of the title page to read the keys currently shipped to the
 * browser, replays the API calls (title, listing, chapters, chapter pages, first image) with
 * the captured keys and prints the three constants to paste into
 * web/src/engine/websites/MangaFire.ts.
 *
 * Requirements: Microsoft Edge installed (or MANGAFIRE_EDGE_PATH pointing to msedge.exe; when
 * set, the variable must name an existing file) and the root devDependencies installed
 * (puppeteer-core). The temporary Edge profile lives under the ignored .tmp/ folder and is
 * removed afterwards.
 *
 * Usage:
 *   node scripts/mangafire-keys.mjs
 *
 * Exit code 0 only when the keys were captured and every live API check passed.
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceFile = path.join(root, 'web/src/engine/websites/MangaFire.ts');
const profileDir = path.join(root, '.tmp', 'mangafire-keys-profile');

const apiOrigin = 'https://mangafire.to';
const titlePage = `${apiOrigin}/title/gl3-gun-x-clover`;
const userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 Edg/138.0.0.0';
const defaultEdgePaths = [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];

const captureTimeoutMs = 60_000;

function FindEdge() {
    const configured = process.env.MANGAFIRE_EDGE_PATH;
    if(configured) {
        if(!fs.existsSync(configured)) {
            throw new Error(`MANGAFIRE_EDGE_PATH does not point to an existing file: ${configured}`);
        }
        return configured;
    }
    const edge = defaultEdgePaths.find(candidate => fs.existsSync(candidate));
    if(!edge) {
        throw new Error('Microsoft Edge not found. Set MANGAFIRE_EDGE_PATH to the msedge.exe path.');
    }
    return edge;
}

function InstallCaptureHook() {
    const hex = bytes => [ ...bytes ].map(byte => byte.toString(16).padStart(2, '0')).join('');
    const toBytes = data => {
        if(data instanceof ArrayBuffer) return new Uint8Array(data);
        if(ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        return null;
    };
    const state = window.__mangafireCapture = { imports: [], signs: [], decrypts: [], requests: [] };
    // Raw bytes of every imported CryptoKey, so a sign/decrypt call can be tied to its key.
    const importedKeys = new WeakMap();

    const originalImportKey = SubtleCrypto.prototype.importKey;
    SubtleCrypto.prototype.importKey = function(format, keyData, ...rest) {
        const promise = originalImportKey.call(this, format, keyData, ...rest);
        try {
            const bytes = toBytes(keyData);
            if(bytes?.length === 32) {
                const rawHex = hex(bytes);
                state.imports.push({
                    algorithm: rest[0]?.name ?? null,
                    usages: Array.isArray(rest[2]) ? rest[2] : [],
                    hex: rawHex,
                });
                promise.then(key => importedKeys.set(key, rawHex)).catch(() => {});
            }
        } catch {
            // Never break the page because of the capture hook.
        }
        return promise;
    };

    const originalSign = SubtleCrypto.prototype.sign;
    SubtleCrypto.prototype.sign = function(algorithm, key, data) {
        try {
            const bytes = toBytes(data);
            state.signs.push({
                data: bytes ? new TextDecoder().decode(bytes) : '',
                keyHex: importedKeys.get(key) ?? null,
            });
        } catch {
            // Ignore undecodable inputs.
        }
        return originalSign.call(this, algorithm, key, data);
    };

    const originalDecrypt = SubtleCrypto.prototype.decrypt;
    SubtleCrypto.prototype.decrypt = function(algorithm, key, data) {
        try {
            state.decrypts.push({ keyHex: importedKeys.get(key) ?? null });
        } catch {
            // Ignore unreadable keys.
        }
        return originalDecrypt.call(this, algorithm, key, data);
    };

    const rememberRequest = url => {
        try {
            if(String(url).includes('/api/v2/')) state.requests.push(String(url));
        } catch {
            // Ignore malformed URLs.
        }
    };
    const originalOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function(method, url, ...rest) {
        rememberRequest(url);
        return originalOpen.call(this, method, url, ...rest);
    };
    const originalFetch = window.fetch;
    window.fetch = function(...args) {
        rememberRequest(typeof args[0] === 'string' ? args[0] : args[0]?.url);
        return originalFetch.apply(this, args);
    };
}

function ReadCapturedCredentials() {
    const state = window.__mangafireCapture;
    if(!state) return null;
    const apiSign = state.signs.find(entry => /\n\/api\/v2\//.test(entry.data));
    const signKey = apiSign?.keyHex
        ?? state.imports.find(entry => entry.algorithm === 'HMAC' && entry.usages.includes('sign'))?.hex;
    const dataKey = state.decrypts.map(entry => entry.keyHex).find(Boolean)
        ?? state.imports.find(entry => entry.algorithm === 'AES-GCM' && entry.usages.includes('decrypt'))?.hex;
    const vrfURL = state.requests.find(url => /[?&]vrf=/.test(url));
    const vrf = vrfURL ? new URL(vrfURL, location.origin).searchParams.get('vrf') : null;
    const prefix = vrf?.split('.')[0] ?? null;
    if(!signKey || !dataKey || !prefix) return null;
    return { signKey, dataKey, prefix };
}

async function CaptureCredentials(edgePath) {
    fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
    fs.mkdirSync(profileDir, { recursive: true });
    let browser;
    try {
        browser = await puppeteer.launch({
            executablePath: edgePath,
            headless: true,
            userDataDir: profileDir,
            args: [ '--no-first-run', '--no-default-browser-check', '--disable-blink-features=AutomationControlled' ],
        });
        const page = await browser.newPage();
        await page.setViewport({ width: 1280, height: 900 });
        await page.setUserAgent(userAgent);
        await page.evaluateOnNewDocument(InstallCaptureHook);
        await page.goto(titlePage, { waitUntil: 'domcontentloaded', timeout: 90_000 });

        const deadline = Date.now() + captureTimeoutMs;
        let credentials = null;
        while(Date.now() < deadline) {
            credentials = await page.evaluate(ReadCapturedCredentials);
            if(credentials) break;
            await new Promise(resolve => setTimeout(resolve, 500));
        }
        if(!credentials) {
            const title = await page.title().catch(() => 'unknown');
            throw new Error(`No API v2 credentials captured within ${captureTimeoutMs / 1000} s (page title: "${title}").`);
        }
        if(!/^[0-9a-f]{64}$/.test(credentials.signKey) || !/^[0-9a-f]{64}$/.test(credentials.dataKey) || !/^[^.\s]+$/.test(credentials.prefix)) {
            throw new Error('Captured credentials have an unexpected format.');
        }
        return credentials;
    } finally {
        if(browser) {
            await browser.close().catch(() => {});
        }
        try {
            fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
        } catch(error) {
            console.warn(`Could not remove the temporary browser profile ${profileDir}: ${error.message}`);
        }
        try {
            fs.rmdirSync(path.dirname(profileDir));
        } catch {
            // The .tmp folder is shared and ignored: keep it when it still holds other files.
        }
    }
}

function ComputeVrf(signKeyHex, prefix, target, timestamp = Date.now()) {
    const period = Math.floor(timestamp / 1000 / 600).toString(36);
    const mac = createHmac('sha256', Buffer.from(signKeyHex, 'hex'))
        .update(`${period}\n${target}`)
        .digest('base64url')
        .slice(0, 16);
    return `${prefix}.${period}.${mac}`;
}

async function RequestAPI(endpoint, credentials) {
    const url = new URL(endpoint.replace(/^\/+/, ''), `${apiOrigin}/api/v2/`);
    const target = `${url.pathname}${url.search}`;
    const vrf = ComputeVrf(credentials.signKey, credentials.prefix, target);
    const requestURL = `${url.origin}${target}${url.search ? '&' : '?'}vrf=${vrf}`;
    const response = await fetch(requestURL, {
        headers: { Accept: 'application/json', 'User-Agent': userAgent },
        signal: AbortSignal.timeout(30_000),
    });
    const body = new Uint8Array(await response.arrayBuffer());
    if(!response.ok) {
        const detail = new TextDecoder().decode(body).slice(0, 200);
        throw new Error(`${endpoint}: HTTP ${response.status} ${detail}`);
    }
    let text;
    if(response.headers.get('x-enc') === '1' && body.length > 12) {
        const key = await webcrypto.subtle.importKey('raw', Buffer.from(credentials.dataKey, 'hex'), 'AES-GCM', false, [ 'decrypt' ]);
        const plain = new Uint8Array(await webcrypto.subtle.decrypt({ name: 'AES-GCM', iv: body.subarray(0, 12) }, key, body.subarray(12)));
        text = inflateRawSync(plain).toString('utf8');
    } else {
        text = new TextDecoder().decode(body);
    }
    return JSON.parse(text);
}

async function VerifyAPI(credentials) {
    const record = line => console.log(`[ok] ${line}`);

    const title = await RequestAPI('/titles/gl3', credentials);
    if(!title?.data?.title) throw new Error('Unexpected title payload: missing data.title.');
    record(`title gl3: "${title.data.title}"`);

    const listing = await RequestAPI('/titles?page=1&limit=50', credentials);
    const titles = listing?.data ?? [];
    if(titles.length === 0) throw new Error('Unexpected listing payload: no titles.');
    record(`title listing: ${titles.length} entries on page 1`);

    const chapterList = await RequestAPI('/titles/gl3/chapters?language=all&order=desc&page=1&limit=200&with_total=1', credentials);
    const chapters = chapterList?.data ?? [];
    if(chapters.length === 0) throw new Error('Unexpected chapters payload: no chapters.');
    const chapter = chapters.find(entry => entry.id === '849vl') ?? chapters[0];
    record(`chapter list: ${chapters.length} chapters for gl3 (using chapter ${chapter.id})`);

    const chapterDetails = await RequestAPI(`/chapters/${chapter.id}`, credentials);
    const pages = chapterDetails?.data?.pages?.items ?? [];
    if(pages.length === 0 || typeof pages[0]?.url !== 'string') throw new Error('Unexpected chapter payload: no pages.');
    record(`chapter pages: ${pages.length} pages for chapter ${chapter.id}`);

    const imageResponse = await fetch(pages[0].url, {
        headers: {
            Accept: 'image/avif,image/webp,image/*,*/*;q=0.8',
            Referer: `${apiOrigin}/`,
            'User-Agent': userAgent,
        },
        signal: AbortSignal.timeout(30_000),
    });
    const imageBytes = new Uint8Array(await imageResponse.arrayBuffer());
    const imageType = imageResponse.headers.get('content-type') ?? 'unknown';
    if(imageResponse.status !== 200 || !imageType.startsWith('image/') || imageBytes.length === 0) {
        throw new Error(`First image: HTTP ${imageResponse.status} ${imageType} (${imageBytes.length} bytes).`);
    }
    record(`first image: ${imageType}, ${imageBytes.length} bytes`);
}

function CompareWithSource(credentials) {
    let source;
    try {
        source = fs.readFileSync(sourceFile, 'utf8');
    } catch(error) {
        return `unreadable: ${error.message}`;
    }
    const matches = source.includes(`GetBytesFromHex('${credentials.signKey}')`)
        && source.includes(`GetBytesFromHex('${credentials.dataKey}')`)
        && source.includes(`VRF_PREFIX = '${credentials.prefix}'`);
    return matches ? 'current' : 'different';
}

async function main() {
    const edgePath = FindEdge();
    console.log(`Opening ${titlePage} in headless Edge (${edgePath})...`);
    const credentials = await CaptureCredentials(edgePath);
    console.log(`Captured credentials: sign key ${credentials.signKey.slice(0, 8)}..., data key ${credentials.dataKey.slice(0, 8)}..., vrf prefix "${credentials.prefix}".`);
    await VerifyAPI(credentials);

    console.log('');
    console.log('MangaFire API v2 credentials (verified against the live API):');
    console.log(`const API_SIGN_KEY = GetBytesFromHex('${credentials.signKey}');`);
    console.log(`const API_DATA_KEY = GetBytesFromHex('${credentials.dataKey}');`);
    console.log(`const VRF_PREFIX = '${credentials.prefix}';`);
    console.log('');

    const comparison = CompareWithSource(credentials);
    if(comparison === 'current') {
        console.log('web/src/engine/websites/MangaFire.ts already holds these three constants.');
    } else if(comparison === 'different') {
        console.log('web/src/engine/websites/MangaFire.ts differs: paste the three constants above into it.');
    } else {
        console.log(`Could not compare with web/src/engine/websites/MangaFire.ts (${comparison.replace(/^unreadable: /, '')}).`);
    }
}

main().catch(error => {
    console.error(`Failed: ${error.message}`);
    process.exitCode = 1;
});
