import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createHmac, randomBytes, webcrypto } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const scriptSource = path.join(repoRoot, 'scripts', 'mangafire-check.mjs');
const signKey = '11'.repeat(32);
const dataKey = '22'.repeat(32);

interface RunResult {
    status: number | null;
    stdout: string;
    stderr: string;
}

class Sandbox {

    public readonly dir: string;
    public readonly script: string;
    public readonly servers: http.Server[] = [];

    public constructor() {
        this.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mangafire-check-'));
        const scriptsDir = path.join(this.dir, 'scripts');
        const websiteDir = path.join(this.dir, 'web', 'src', 'engine', 'websites');
        fs.mkdirSync(scriptsDir, { recursive: true });
        fs.mkdirSync(websiteDir, { recursive: true });
        this.script = path.join(scriptsDir, 'mangafire-check.mjs');
        fs.copyFileSync(scriptSource, this.script);
        this.WriteSource([
            "const API_SIGN_KEY = GetBytesFromHex('" + signKey + "');",
            "const API_DATA_KEY = GetBytesFromHex('" + dataKey + "');",
            "const VRF_PREFIX = 'tst';",
            ''
        ]);
    }

    public WriteSource(lines: string[]): void {
        fs.writeFileSync(path.join(this.dir, 'web', 'src', 'engine', 'websites', 'MangaFire.ts'), lines.join('\n'));
    }

    public async StartServer(handler: (request: http.IncomingMessage, response: http.ServerResponse, requestURL: URL) => void): Promise<string> {
        const server = http.createServer((request, response) => {
            handler(request, response, new URL(request.url ?? '/', 'http://127.0.0.1'));
        });
        this.servers.push(server);
        await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
        const address = server.address() as AddressInfo;
        return `http://127.0.0.1:${address.port}`;
    }

    public Run(origin: string): Promise<RunResult> {
        return new Promise((resolve, reject) => {
            const child = spawn(process.execPath, [ this.script ], {
                cwd: this.dir,
                env: { ...process.env, MANGAFIRE_CHECK_ORIGIN: origin }
            });
            let stdout = '';
            let stderr = '';
            child.stdout.on('data', chunk => {
                stdout += String(chunk);
            });
            child.stderr.on('data', chunk => {
                stderr += String(chunk);
            });
            child.on('error', reject);
            child.on('close', code => resolve({ status: code, stdout, stderr }));
        });
    }

    public async Dispose(): Promise<void> {
        for (const server of this.servers) {
            await new Promise<void>(resolve => server.close(() => resolve()));
        }
        fs.rmSync(this.dir, { recursive: true, force: true });
    }
}

function HexBytes(hex: string): Uint8Array<ArrayBuffer> {
    const bytes = new Uint8Array(hex.length / 2);
    for (let index = 0; index < bytes.length; index++) {
        bytes[index] = parseInt(hex.slice(index * 2, index * 2 + 2), 16);
    }
    return bytes;
}

function VrfMatches(requestURL: URL): boolean {
    const vrf = requestURL.searchParams.get('vrf') ?? '';
    const [ prefix, period, mac ] = vrf.split('.');
    const expected = createHmac('sha256', HexBytes(signKey))
        .update(`${period}\n/api/v2/titles/gl3`)
        .digest('base64url')
        .slice(0, 16);
    return requestURL.pathname === '/api/v2/titles/gl3' && prefix === 'tst' && mac === expected;
}

async function EncryptPayload(payload: string): Promise<Buffer> {
    const iv = randomBytes(12);
    const key = await webcrypto.subtle.importKey('raw', HexBytes(dataKey), 'AES-GCM', false, [ 'encrypt' ]);
    const cipher = new Uint8Array(await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, deflateRawSync(new TextEncoder().encode(payload))));
    return Buffer.concat([ iv, cipher ]);
}

describe('mangafire-check.mjs', () => {

    let sandbox: Sandbox;

    afterEach(async () => {
        await sandbox?.Dispose();
    });

    it('reports success when the API accepts the keys in place', async () => {
        sandbox = new Sandbox();
        const seen: boolean[] = [];
        const origin = await sandbox.StartServer((_request, response, requestURL) => {
            seen.push(VrfMatches(requestURL));
            response.writeHead(200, { 'content-type': 'application/json' });
            response.end(JSON.stringify({ data: { title: 'Gun Clover' } }));
        });
        const result = await sandbox.Run(origin);
        expect(result.status).toBe(0);
        expect(seen).toEqual([ true ]);
        expect(result.stdout).toContain('[ok] MangaFire API accepts the keys in place');
        expect(result.stdout).toContain('Gun Clover');
    });

    it('decodes an encrypted response with the data key in place', async () => {
        sandbox = new Sandbox();
        const body = await EncryptPayload(JSON.stringify({ data: { title: 'Gun Clover' } }));
        const origin = await sandbox.StartServer((_request, response) => {
            response.writeHead(200, { 'content-type': 'application/octet-stream', 'x-enc': '1' });
            response.end(body);
        });
        const result = await sandbox.Run(origin);
        expect(result.status).toBe(0);
        expect(result.stdout).toContain('[ok]');
        expect(result.stdout).toContain('Gun Clover');
    });

    it('exits with code 2 on a 403 key_retired refusal', async () => {
        sandbox = new Sandbox();
        const origin = await sandbox.StartServer((_request, response) => {
            response.writeHead(403, { 'content-type': 'application/json' });
            response.end(JSON.stringify({ message: 'This page is out of date. Reload it.', code: 'key_retired' }));
        });
        const result = await sandbox.Run(origin);
        expect(result.status).toBe(2);
        expect(result.stderr).toContain('::error::');
        expect(result.stderr).toContain('key_retired');
    });

    it('exits with code 3 on a Cloudflare challenge page', async () => {
        sandbox = new Sandbox();
        const origin = await sandbox.StartServer((_request, response) => {
            response.writeHead(403, { 'content-type': 'text/html' });
            response.end('<html><body>Just a moment...</body></html>');
        });
        const result = await sandbox.Run(origin);
        expect(result.status).toBe(3);
        expect(result.stderr).toContain('Cloudflare challenge');
        expect(result.stderr).toContain('inconclusive');
        expect(result.stderr).not.toContain('key_retired');
    });

    it('exits with code 3 when Cloudflare answers a challenge with HTTP 200', async () => {
        sandbox = new Sandbox();
        const origin = await sandbox.StartServer((_request, response) => {
            response.writeHead(200, { 'content-type': 'text/html', 'cf-mitigated': 'challenge' });
            response.end('<html><body>Checking your browser...</body></html>');
        });
        const result = await sandbox.Run(origin);
        expect(result.status).toBe(3);
        expect(result.stderr).toContain('inconclusive');
    });

    it('exits with code 1 on another JSON refusal', async () => {
        sandbox = new Sandbox();
        const origin = await sandbox.StartServer((_request, response) => {
            response.writeHead(403, { 'content-type': 'application/json' });
            response.end(JSON.stringify({ message: 'Forbidden' }));
        });
        const result = await sandbox.Run(origin);
        expect(result.status).toBe(1);
        expect(result.stderr).toContain('HTTP 403');
        expect(result.stderr).not.toContain('key_retired');
    });

    it('exits with code 1 when the response cannot be decoded with the data key', async () => {
        sandbox = new Sandbox();
        const origin = await sandbox.StartServer((_request, response) => {
            response.writeHead(200, { 'content-type': 'application/octet-stream', 'x-enc': '1' });
            response.end(Buffer.concat([ randomBytes(12), randomBytes(48) ]));
        });
        const result = await sandbox.Run(origin);
        expect(result.status).toBe(1);
        expect(result.stderr).toContain('could not be decoded');
    });

    it('exits with code 1 without calling the API when the keys are missing from the source', async () => {
        sandbox = new Sandbox();
        sandbox.WriteSource([ 'const VRF_PREFIX = \'tst\';', '' ]);
        let called = false;
        const origin = await sandbox.StartServer((_request, response) => {
            called = true;
            response.writeHead(500);
            response.end();
        });
        const result = await sandbox.Run(origin);
        expect(result.status).toBe(1);
        expect(result.stderr).toContain('Cannot read API_SIGN_KEY');
        expect(called).toBe(false);
    });
});
