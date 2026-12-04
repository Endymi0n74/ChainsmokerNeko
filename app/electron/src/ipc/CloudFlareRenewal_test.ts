import { vi, describe, expect, it } from 'vitest';

// The module only needs Electron at run time (windows, session): the decision itself is pure.
vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => '/tmp/hakuneko-userdata') },
    BrowserWindow: vi.fn(),
    session: {
        defaultSession: {
            cookies: { get: vi.fn(async () => []), set: vi.fn(async () => { /* mock */ }), on: vi.fn() },
            fetch: vi.fn(),
            getUserAgent: vi.fn(() => 'test-agent'),
        },
    },
}));

import { ClassifyChallengePage } from './CloudFlareRenewal';

// The landing page of a proud site which is not challenged at all.
const CLEAN = '<!DOCTYPE html><html><body><h1>Liste Des Titres</h1><a href="/manga/x/">x</a></body></html>';

// What JapScan actually served (measured): an interactive managed challenge.
const INTERACTIVE = '<!DOCTYPE html><html><head><title>Un instant…</title></head><body>'
    + '<h1>Vérification de sécurité en cours</h1>'
    + '<div id="challenge-stage"><div class="cf-turnstile" data-sitekey="0x4AAAA"></div>'
    + '<label>Vérifiez que vous êtes humain</label></div>'
    + '<script>window._cf_chl_opt = {cType: \'interactive\', cRay: \'a64cc7\'};</script>'
    + '</body></html>';

// A challenge Cloudflare resolves on its own: no widget, so a hidden window CAN renew it.
const MANAGED = '<!DOCTYPE html><html><head><title>Just a moment...</title></head><body>'
    + '<div id="challenge-stage"></div>'
    + '<script>window._cf_chl_opt = {cType: \'managed\', cRay: \'a64cc8\'};</script>'
    + '</body></html>';

describe('ClassifyChallengePage', () => {

    it('Should report a clean page as no challenge', () => {
        expect(ClassifyChallengePage(200, 'cloudflare', CLEAN)).toEqual({ challenge: false, interactive: false });
    });

    it('Should report an interactive challenge as not renewable', () => {
        expect(ClassifyChallengePage(403, 'cloudflare', INTERACTIVE)).toEqual({ challenge: true, interactive: true });
    });

    it('Should keep a managed challenge renewable', () => {
        // Étangibilité: the silent background renewal still runs for every site whose challenge
        // resolves without a human, exactly as before this change.
        expect(ClassifyChallengePage(403, 'cloudflare', MANAGED)).toEqual({ challenge: true, interactive: false });
    });

    it('Should treat a Cloudflare 403 without markup as a challenge', () => {
        expect(ClassifyChallengePage(403, 'cloudflare', '<html></html>')).toEqual({ challenge: true, interactive: false });
    });

    it('Should not mistake a normal 403 from another server for a challenge', () => {
        expect(ClassifyChallengePage(403, 'nginx', '<html>Forbidden</html>')).toEqual({ challenge: false, interactive: false });
    });
});
