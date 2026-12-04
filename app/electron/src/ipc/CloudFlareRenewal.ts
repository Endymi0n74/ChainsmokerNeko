import { session, BrowserWindow } from 'electron';
import { CloudFlareSession } from './CloudFlareSession';

const FirstCheckDelay = 30_000; // Let the app boot and settle before probing.
const RenewalPeriod = 6 * 60 * 60 * 1000; // Re-validate every 6 hours.
const RenewalTimeout = 120_000; // Max time spent re-warming a single domain per cycle.
const PollBaseDelay = 2_000;
const PollMaxDelay = 15_000;

/**
 * Markers of a challenge page which needs a human interaction, i.e. which renders a widget.
 *
 * Only the markers which a *managed* challenge never carries belong here: the options object
 * announces the challenge type (`cType: 'interactive'` versus `'managed'` / `'non-interactive'`)
 * and the two checkbox captions only exist once the widget is displayed. `cf-turnstile` and
 * `challenges.cloudflare.com` are deliberately absent — a managed challenge references both,
 * so using them would disable the silent renewal for every site instead of the interactive ones.
 */
const InteractiveChallengeMarkers = [
    "ctype: 'interactive'",
    'ctype:"interactive"',
    'verify you are human',
    'verifiez que vous etes humain',
];

/** What a probe of the site's landing page served: a challenge, and whether it is interactive. */
export interface ChallengePageVerdict {
    /** The page is a Cloudflare interstitial instead of the site's own content. */
    challenge: boolean;
    /** The interstitial waits for a human click (a widget is displayed), not for an auto-resolve. */
    interactive: boolean;
}

/**
 * Classifies a probe response: does the site still challenge this session, and does that challenge
 * need a human?
 *
 * Pure so the renewal's decision is testable without Electron: a hidden window can never click, so
 * an interactive challenge is not renewable and must be left to the visible warm-up flow. A managed
 * challenge keeps the previous behaviour (silent re-warm) — that is what keeps every other domain
 * unchanged.
 * @param status - HTTP status the probe received.
 * @param server - `server` response header.
 * @param body - Response body.
 */
export function ClassifyChallengePage(status: number, server: string, body: string): ChallengePageVerdict {
    const plain = String(body ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const cloudflare = String(server ?? '').toLowerCase() === 'cloudflare';
    const challenge = ChallengeMarkers.some(marker => plain.includes(marker))
        || cloudflare && (status === 403 || status === 503 || status === 429);
    if (!challenge) return { challenge: false, interactive: false };
    return { challenge: true, interactive: InteractiveChallengeMarkers.some(marker => plain.includes(marker)) };
}

const ChallengeMarkers = [
    'just a moment',
    'un instant',
    'cf-chl-',
    'challenge-platform',
    'challenges.cloudflare.com',
    'cf-turnstile',
    'checking your browser',
    'attention required',
    'verify you are human',
];

/**
 * Periodically validates the persisted `cf_clearance` cookies in the background
 * and silently re-warms the ones Cloudflare has revoked server-side.
 *
 * The whole cycle runs without flashing a window: the probe is a plain session
 * fetch, and the re-warm (only triggered when a domain actually re-challenges)
 * loads the site in a hidden window sharing the app session. Managed challenges
 * that require a visible widget cannot be solved in a hidden window: they are
 * recognised before a window is even opened (the probe classifies the challenge
 * type) and the cycle leaves them to the regular warm-up flow, so the user is
 * never confronted with a spontaneously popping-up browser — and never sees a
 * challenge reset by a hidden re-warm.
 */
export class CloudFlareRenewal {

    private static busy = false;

    public static Install(): void {
        setTimeout(() => void this.CheckAll(), FirstCheckDelay);
        setInterval(() => void this.CheckAll(), RenewalPeriod);
    }

    /** Force one renewal cycle right now (used by tests / diagnostics). */
    public static async CheckAll(): Promise<void> {
        if (this.busy) {
            return;
        }
        this.busy = true;
        try {
            const cookies = await session.defaultSession.cookies.get({ name: 'cf_clearance' });
            const domains = [ ...new Set(
                cookies
                    .map(cookie => (cookie.domain ?? '').replace(/^\./, ''))
                    .filter(Boolean)
            ) ];
            for (const domain of domains) {
                try {
                    await this.CheckDomain(domain);
                } catch (error) {
                    console.warn(`[CloudFlareRenewal] ${domain} check failed:`, error);
                }
            }
        } finally {
            this.busy = false;
        }
    }

    private static async CheckDomain(domain: string): Promise<void> {
        const url = `https://${domain}/`;
        const verdict = await this.ProbeChallenge(url);
        if (!verdict.challenge) {
            return; // The stored clearance still unblocks the site.
        }
        if (verdict.interactive) {
            // A hidden window can never click, and loading the page again in the same session while
            // the user is solving that very challenge resets it. Interactive challenges belong to the
            // visible warm-up flow, which is opt-in per site (AddStalledChallengeReload).
            console.warn(`[CloudFlareRenewal] ${domain} serves an interactive challenge — renewal skipped (a hidden window cannot solve it)`);
            return;
        }
        console.warn(`[CloudFlareRenewal] ${domain} re-challenged — attempting silent background renewal`);
        const before = await this.GetClearanceValue(domain);
        const win = new BrowserWindow({
            show: false,
            webPreferences: {
                sandbox: true,
                session: session.defaultSession,
            },
        });
        try {
            await win.loadURL(url);
            const deadline = Date.now() + RenewalTimeout;
            let attempt = 0;
            while (Date.now() < deadline) {
                const after = await this.GetClearanceValue(domain);
                if (after && after.length > 200 && after !== before) {
                    await CloudFlareSession.Save();
                    console.log(`[CloudFlareRenewal] ${domain} clearance renewed in the background (${after.length} chars)`);
                    return;
                }
                // Exponential backoff so the hidden window gets time to complete
                // Cloudflare's proof phase without busy-polling.
                await new Promise(resolve => setTimeout(resolve, Math.min(PollBaseDelay * 2 ** attempt++, PollMaxDelay)));
            }
            console.warn(`[CloudFlareRenewal] ${domain} could not be renewed silently (managed challenge likely needs a visible window)`);
        } finally {
            win.destroy();
        }
    }

    private static async GetClearanceValue(domain: string): Promise<string> {
        const cookies = await session.defaultSession.cookies.get({ url: `https://${domain}/`, name: 'cf_clearance' });
        return cookies[0]?.value ?? '';
    }

    /** Probes the site through the shared session and classifies what it serves. */
    private static async ProbeChallenge(url: string): Promise<ChallengePageVerdict> {
        try {
            const response = await session.defaultSession.fetch(url, {
                method: 'GET',
                redirect: 'follow',
                signal: AbortSignal.timeout(20_000),
                headers: {
                    'User-Agent': session.defaultSession.getUserAgent(),
                    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                    'Accept-Language': 'en-US,en;q=0.9',
                },
            });
            const body = await response.text();
            return ClassifyChallengePage(response.status, response.headers.get('server') ?? '', body);
        } catch {
            // Network error / unreachable site — leave the stored cookie alone.
            return { challenge: false, interactive: false };
        }
    }
}
