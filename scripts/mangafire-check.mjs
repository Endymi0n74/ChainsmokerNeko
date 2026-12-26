import fs from 'node:fs';
import path from 'node:path';
import { createHmac, webcrypto } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

/**
 * MangaFire API v2 watch: calls the API with the keys currently stored in
 * web/src/engine/websites/MangaFire.ts (the default branch state) and reports whether the
 * site still accepts them. The scheduled CI workflow runs it every day and turns a
 * key_retired refusal into an alert.
 *
 * Exit codes:
 *   0  the API answered and the response was decoded with the keys in place
 *   2  the API refused the keys with HTTP 403 key_retired (rotated keys)
 *   1  any other failure (network, unexpected payload, undecodable response, missing keys)
 *   3  Cloudflare answered with a challenge: check inconclusive, keys not reported as retired
 *
 * The API origin can be overridden with MANGAFIRE_CHECK_ORIGIN (used by tests with a local
 * HTTP server).
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceFile = path.join(root, 'web/src/engine/websites/MangaFire.ts');
const apiOrigin = (process.env.MANGAFIRE_CHECK_ORIGIN || 'https://mangafire.to').replace(/\/+$/, '');
const endpoint = '/api/v2/titles/gl3';
const userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 Edg/138.0.0.0';

function ReadKeys() {
    let source;
    try {
        source = fs.readFileSync(sourceFile, 'utf8');
    } catch (error) {
        throw new Error(`Cannot read ${path.relative(root, sourceFile)}: ${error.message}`);
    }
    const signKey = source.match(/API_SIGN_KEY\s*=\s*GetBytesFromHex\(\s*['"]([0-9a-fA-F]{64})['"]\s*\)/)?.[1];
    const dataKey = source.match(/API_DATA_KEY\s*=\s*GetBytesFromHex\(\s*['"]([0-9a-fA-F]{64})['"]\s*\)/)?.[1];
    const prefix = source.match(/VRF_PREFIX\s*=\s*['"]([^'"\s]+)['"]/)?.[1];
    if(!signKey || !dataKey || !prefix) {
        throw new Error(`Cannot read API_SIGN_KEY, API_DATA_KEY and VRF_PREFIX from ${path.relative(root, sourceFile)}.`);
    }
    return { signKey, dataKey, prefix };
}

function ComputeVrf(signKeyHex, prefix, target, timestamp = Date.now()) {
    const period = Math.floor(timestamp / 1000 / 600).toString(36);
    const mac = createHmac('sha256', Buffer.from(signKeyHex, 'hex'))
        .update(`${period}\n${target}`)
        .digest('base64url')
        .slice(0, 16);
    return `${prefix}.${period}.${mac}`;
}

function IsKeyRetired(status, body) {
    return status === 403 && body.includes('key_retired');
}

function IsCloudflareChallenge(status, body, headers) {
    if(headers.get('cf-mitigated') === 'challenge') {
        return true;
    }
    if(![ 200, 403, 429, 503 ].includes(status)) {
        return false;
    }
    const trimmed = body.trimStart();
    if(trimmed.startsWith('{')) {
        return false;
    }
    return /<html|<!doctype|just a moment|attention required|cf_chl|challenge-platform|__cf_chl/i.test(trimmed);
}

async function main() {
    const keys = ReadKeys();
    const vrf = ComputeVrf(keys.signKey, keys.prefix, endpoint);
    console.log(`Checking ${apiOrigin}${endpoint} with the keys from web/src/engine/websites/MangaFire.ts (vrf prefix "${keys.prefix}").`);
    let response;
    try {
        response = await fetch(`${apiOrigin}${endpoint}?vrf=${vrf}`, {
            headers: { Accept: 'application/json', 'User-Agent': userAgent },
            signal: AbortSignal.timeout(30_000),
        });
    } catch (error) {
        console.error(`MangaFire API request failed: ${error.message}`);
        process.exitCode = 1;
        return;
    }
    const body = new Uint8Array(await response.arrayBuffer());
    const text = new TextDecoder().decode(body);
    if(!response.ok) {
        if(IsKeyRetired(response.status, text)) {
            console.error(`::error::MangaFire API refused the keys in place: HTTP ${response.status} key_retired (${text.slice(0, 200)}).`);
            process.exitCode = 2;
            return;
        }
        if(IsCloudflareChallenge(response.status, text, response.headers)) {
            console.error(`::warning::MangaFire API returned a Cloudflare challenge (HTTP ${response.status}): check inconclusive, keys not reported as retired.`);
            process.exitCode = 3;
            return;
        }
        console.error(`MangaFire API error: HTTP ${response.status} ${text.slice(0, 200)}`);
        process.exitCode = 1;
        return;
    }
    if(IsCloudflareChallenge(response.status, text, response.headers)) {
        console.error(`::warning::MangaFire API returned a Cloudflare challenge (HTTP ${response.status}): check inconclusive, keys not reported as retired.`);
        process.exitCode = 3;
        return;
    }
    let payload;
    try {
        let payloadText = text;
        if(response.headers.get('x-enc') === '1' && body.length > 12) {
            const key = await webcrypto.subtle.importKey('raw', Buffer.from(keys.dataKey, 'hex'), 'AES-GCM', false, [ 'decrypt' ]);
            const plain = new Uint8Array(await webcrypto.subtle.decrypt({ name: 'AES-GCM', iv: body.subarray(0, 12) }, key, body.subarray(12)));
            payloadText = inflateRawSync(plain).toString('utf8');
        }
        payload = JSON.parse(payloadText);
    } catch (error) {
        console.error(`MangaFire API response could not be decoded with the keys in place: ${error.message}`);
        process.exitCode = 1;
        return;
    }
    const title = payload?.data?.title;
    if(typeof title !== 'string' || title.length === 0) {
        console.error('MangaFire API response decoded but has no data.title.');
        process.exitCode = 1;
        return;
    }
    console.log(`[ok] MangaFire API accepts the keys in place: HTTP ${response.status}, title "${title}".`);
}

main().catch(error => {
    console.error(`MangaFire API check failed: ${error.message}`);
    process.exitCode = 1;
});
