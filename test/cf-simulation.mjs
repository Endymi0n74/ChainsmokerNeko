/**
 * Reproduces the reported journey against a LOCAL bench, in the real Electron renderer:
 *
 *   favourite click -> challenge window -> the user ticks the challenge -> the served document
 *   becomes the titles list, and the challenge is NOT served again.
 *
 * The site mechanics are the ones measured on the real site: the protected request is answered
 * with the interstitial (403 + `cf-mitigated: challenge`); the control lives in a CLOSED shadow
 * root (`document.querySelectorAll('iframe')` finds nothing, which is what made the app read the
 * page as "no control rendered"); ticking it writes `cf_clearance` (httpOnly, secure, path `/`)
 * and reloads the document, which is then served the titles list. Each challenge response
 * becomes the ACTIVE instance and supersedes the previous one, so a request to the target while
 * the challenge is displayed invalidates the click which was in progress - exactly the failure
 * the app showed on the real site (a new Ray ID on every probe, the reload re-challenged).
 *
 * Run: node test/cf-simulation.mjs
 * Exits 0 only when the titles appear, one challenge was solved, no stale instance was created
 * and no challenge was served after the click.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import https from 'node:https';
import { execFileSync, spawn } from 'node:child_process';

const REPO = path.resolve(import.meta.dirname, '..');
const APP = path.join(REPO, 'app', 'electron', 'build');
const CLEARANCE = 'clearance-ok';
const PORT = 443;
const CDP_PORT = Number(process.env.CF_SIM_CDP_PORT ?? 9441);
const HOST = 'www.japscan.foo';

/**
 * `CF_SIM_RETAIN_INTERSTITIAL=1` models the stall documented in CLOUDFLARE.md §7: the click
 * issues a valid `cf_clearance`, but the challenge document - and its widget - stay exactly as
 * they are, no navigation ever happens. Nothing in the page then tells the engine the challenge is
 * solved: only the clearance rotation can, and the window must be navigated by the APP once it
 * proved the release.
 */
const RETAIN = process.env.CF_SIM_RETAIN_INTERSTITIAL === '1';

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-sim-'));
const profile = path.join(work, 'profile');
const stats = { challenges: 0, solved: 0, staleSolves: 0, titles: 0, log: [] };
let activeInstance = '';

/* ------------------------------------------------------------------ the simulated site --- */

function challengePage(id) {
    return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Un instant…</title></head>
<body style="background:#0b0b0b;color:#e8e8e8;font-family:sans-serif">
  <h1 style="margin:80px 0 0 190px">${ HOST }</h1>
  <h2 style="margin:8px 0 0 190px;font-size:20px">Vérification de sécurité en cours</h2>
  <p style="margin:12px 0 0 190px;max-width:620px">Ce site utilise un service de sécurité pour se protéger contre les bots malveillants.</p>
  <div id="widget"></div>
  <input type="hidden" name="cf-turnstile-response" value="">
  <footer style="position:fixed;bottom:40px;left:190px;color:#8a8a8a">Ray ID: ${ id }</footer>
  <script>
    const root = document.getElementById('widget').attachShadow({ mode: 'closed' });
    root.innerHTML = '<div style="position:fixed;left:186px;top:300px;width:302px;height:66px;'
        + 'background:#232323;border:1px solid #666;display:flex;align-items:center;gap:14px;padding:0 14px;box-sizing:border-box">'
        + '<input id="cb" type="checkbox" style="width:26px;height:26px">'
        + '<span>Vérifiez que vous êtes humain</span></div>';
    const box = root.getElementById('cb');
    const rect = box.getBoundingClientRect();
    window.__cb = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    box.addEventListener('click', () => {
        fetch('/cdn-cgi/solve', { credentials: 'include', headers: { 'x-challenge-instance': '${ id }' } })
            .then(() => { ${ RETAIN ? 'void 0;' : 'location.reload();' } });
    });
  </script>
</body></html>`;
}

function titlesPage() {
    const rows = Array.from({ length: 12 }, (_, index) =>
        `<div class="manga-block"><a href="/manga/titre-${ index + 1 }/">Titre ${ index + 1 }</a></div>`).join('\n      ');
    return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Liste Des Titres | JapScan</title></head>
<body><h1>Liste Des Titres</h1><div class="mangas-list">
      ${ rows }
</div></body></html>`;
}

const hasClearance = request => (request.headers.cookie ?? '').split(';').some(part => part.trim() === `cf_clearance=${ CLEARANCE }`);

function handle(request, response) {
    const url = new URL(request.url, `https://${ request.headers.host ?? HOST }`);
    stats.log.push({ path: url.pathname, clearance: hasClearance(request), referer: request.headers.referer ?? null, at: Date.now() });

    if (url.pathname === '/cdn-cgi/solve') {
        if ((request.headers['x-challenge-instance'] ?? '') !== activeInstance) {
            // A newer instance exists: the click belongs to a challenge which was superseded.
            stats.staleSolves++;
            response.writeHead(409, { 'cache-control': 'no-store' });
            return response.end('stale instance');
        }
        stats.solved++;
        response.writeHead(204, {
            'set-cookie': `cf_clearance=${ CLEARANCE }; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=3600`,
            'cache-control': 'no-store',
        });
        return response.end();
    }
    if (hasClearance(request)) {
        stats.titles++;
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        return response.end(titlesPage());
    }
    stats.challenges++;
    activeInstance = `sim-${ stats.challenges }`;
    response.writeHead(403, {
        'content-type': 'text/html; charset=utf-8',
        'cf-mitigated': 'challenge',
        'cache-control': 'no-store',
    });
    return response.end(challengePage(activeInstance));
}

/* ------------------------------------------------------------------------ CDP helpers --- */

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function targets() {
    try {
        return await (await fetch(`http://127.0.0.1:${ CDP_PORT }/json/list`)).json();
    } catch {
        return [];
    }
}

function attach(wsUrl) {
    const ws = new WebSocket(wsUrl);
    let seq = 0;
    const pending = new Map();
    ws.addEventListener('message', event => {
        const message = JSON.parse(event.data);
        if (message.id && pending.has(message.id)) { pending.get(message.id)(message); pending.delete(message.id); }
    });
    const ready = new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', reject); });
    const send = async (method, params = {}) => {
        await ready;
        return new Promise((resolve, reject) => {
            const id = ++seq;
            pending.set(id, message => message.error ? reject(new Error(JSON.stringify(message.error))) : resolve(message.result));
            ws.send(JSON.stringify({ id, method, params }));
        });
    };
    return { send, close: () => ws.close() };
}

const page = list => list.find(target => target.type === 'page' && target.url.includes(HOST));

async function evaluate(wsUrl, expression) {
    const cdp = attach(wsUrl);
    await cdp.send('Runtime.enable');
    const result = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, allowUnsafeEvalBlockedByCSP: true });
    cdp.close();
    if (result.exceptionDetails) {
        throw new Error(`evaluate failed: ${ result.exceptionDetails.exception?.description ?? JSON.stringify(result.exceptionDetails) }`);
    }
    return result.result?.value;
}

async function click(wsUrl, x, y) {
    const cdp = attach(wsUrl);
    for (const type of [ 'mouseMoved', 'mousePressed', 'mouseReleased' ]) {
        await cdp.send('Input.dispatchMouseEvent', {
            type, x, y, button: type === 'mouseMoved' ? 'none' : 'left',
            clickCount: type === 'mouseMoved' ? 0 : 1, buttons: type === 'mousePressed' ? 1 : 0,
        });
    }
    cdp.close();
}

async function waitFor(label, probe, timeoutMs = 60_000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        const value = await probe();
        if (value) return value;
        await sleep(250);
    }
    throw new Error(`${ label } never happened`);
}

/* ------------------------------------------------------------------------------ driver --- */

function prepare() {
    if (!fs.existsSync(APP)) throw new Error(`build absente: ${ APP } (lance npm run build:web && npm --workspace=app/electron run build)`);
    // A profile with the connector's bookmarks, but none of its Cloudflare state: the journey
    // must start on a cold session, which is the reported situation.
    const source = path.join(process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'), 'ChainsmokerNeko');
    if (!fs.existsSync(source)) throw new Error(`profil source introuvable: ${ source }`);
    fs.mkdirSync(profile, { recursive: true });
    for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
        if ([ 'Cache', 'Code Cache', 'GPUCache', 'DawnGraphiteCache', 'DawnWebGPUCache', 'VideoDecodeStats', 'Shared Dictionary', 'blob_storage', 'Crashpad' ].includes(entry.name)) continue;
        if (entry.name.startsWith('diagnostics.log')) continue;
        fs.cpSync(path.join(source, entry.name), path.join(profile, entry.name), { recursive: true });
    }
    for (const name of [ 'cloudflare-clearance.json', 'Network/Cookies' ]) {
        const target = path.join(profile, name);
        if (fs.existsSync(target)) fs.rmSync(target, { force: true, recursive: true });
    }
    // A config file rather than `-subj`: the shell which ships with the app rewrites a leading
    // `/CN=` into a filesystem path, and a relative `openssl.cnf` sidesteps that entirely.
    const config = path.join(work, 'openssl.cnf');
    fs.writeFileSync(config, `[req]
distinguished_name = dn
x509_extensions = v3
prompt = no
[dn]
CN = ${ HOST }
[v3]
subjectAltName = DNS:${ HOST }, DNS:japscan.foo
`, 'utf8');
    execFileSync('openssl', [ 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-config', config,
        '-keyout', path.join(work, 'key.pem'), '-out', path.join(work, 'cert.pem'), '-days', '2' ], { stdio: 'pipe' });
}

async function main() {
    prepare();
    const server = https.createServer({
        key: fs.readFileSync(path.join(work, 'key.pem')),
        cert: fs.readFileSync(path.join(work, 'cert.pem')),
    }, handle);
    await new Promise(resolve => server.listen(PORT, '127.0.0.1', resolve));

    const electron = path.join(REPO, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron');
    const app = spawn(electron, [ APP, `--user-data-dir=${ profile }`, `--remote-debugging-port=${ CDP_PORT }`,
        '--ignore-certificate-errors',
        `--host-resolver-rules=MAP ${ HOST } 127.0.0.1,MAP japscan.foo 127.0.0.1` ], { stdio: 'ignore' });

    let failure = null;
    try {
        const appPage = await waitFor('the application window', async () => (await targets()).find(target => target.url.includes('127.0.0.1')), 60_000);
        // The favourite click, exactly the code path of a bookmark: `Manga.Update()` -> chapters.
        // The engine boots asynchronously: the bookmark collection only exists once it is up.
        await waitFor('the engine', async () => await evaluate(appPage.webSocketDebuggerUrl,
            'Boolean(window.HakuNeko && window.HakuNeko.BookmarkPlugin && window.HakuNeko.BookmarkPlugin.Entries)'), 60_000);

        const bookmark = await evaluate(appPage.webSocketDebuggerUrl, `(() => {
            const H = window.HakuNeko;
            const bm = H.BookmarkPlugin.Entries.Value.find(b => String(b.Parent.Identifier) === 'japscan');
            if (!bm) return 'no-bookmark';
            bm.Update().catch(() => undefined);
            return String(bm.Identifier);
        })()`);
        console.log(`[sim] favori declenche: ${ bookmark }`);

        const challenged = await (async () => {
            try {
                return await waitFor('the challenge window', async () => page(await targets()), 45_000);
            } catch (error) {
                console.error('[sim] cibles visibles:', (await targets()).map(target => target.url).join(', '));
                throw error;
            }
        })();
        console.log(`[sim] challenge affiche: ${ challenged.url } — defis servis: ${ stats.challenges } — mode: ${ RETAIN ? 'interstitiel conserve (aucune navigation du site)' : 'navigation apres validation' }`);
        // A human reads the interstitial before ticking it, and that pause is the whole point:
        // while the challenge is displayed the engine's poll runs, and its periodic content proof
        // replays the protected request. On the site that replay starts a NEW challenge instance,
        // which supersedes the one being validated - so the click is rejected and the reload is
        // challenged again. Clicking immediately would hide that window and make this test pass
        // whatever the engine does.
        await sleep(Number(process.env.CF_SIM_TICK_DELAY_MS ?? 6_500));
        const rect = await evaluate(challenged.webSocketDebuggerUrl, 'JSON.stringify(window.__cb ?? null)');
        const box = JSON.parse(rect);
        if (!box) throw new Error('the challenge window exposes no checkbox');
        const beforeClick = { ...stats };

        await click(challenged.webSocketDebuggerUrl, box.x, box.y);

        const titles = await waitFor('the titles list', async () => {
            const current = page(await targets());
            if (!current) return null;
            const text = await evaluate(current.webSocketDebuggerUrl, 'JSON.stringify({ title: document.title, text: document.body.innerText.slice(0, 200) })');
            const state = JSON.parse(text);
            return state.text.includes('Liste Des Titres') ? state : null;
        }, 30_000);
        console.log(`[sim] contenu affiche: ${ titles.title } — ${ titles.text.replace(/\n/g, ' | ').slice(0, 90) }`);

        const after = { ...stats };
        const reChallenged = after.challenges - beforeClick.challenges;
        console.log(`[sim] compteurs: defis=${ after.challenges } (apres clic: +${ reChallenged }) resolus=${ after.solved } instances perimees=${ after.staleSolves } listes=${ after.titles }`);

        if (!titles.text.includes('Titre 1')) failure = 'the titles list is empty';
        else if (after.solved !== 1) failure = `expected exactly 1 solved challenge, got ${ after.solved }`;
        else if (after.staleSolves !== 0) failure = `a probe superseded the validated challenge (${ after.staleSolves } stale solve)`;
        else if (reChallenged !== 0) failure = `the challenge was served again after the click (+${ reChallenged })`;
    } catch (error) {
        failure = error.message;
    } finally {
        app.kill('SIGKILL');
        await new Promise(resolve => server.close(resolve));
        await sleep(500);
        fs.rmSync(work, { recursive: true, force: true });
    }

    if (failure) {
        console.error(`[sim] ECHEC: ${ failure }`);
        process.exit(1);
    }
    console.log('[sim] OK: un seul defi, valide, puis la liste des titres');
}

main().catch(error => { console.error(error); process.exit(1); });
