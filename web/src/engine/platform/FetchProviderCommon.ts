import protobuf from 'protobufjs';
import { Exception, InternalError } from '../Error';
import { EngineResourceKey as R } from '../../i18n/ILocale';
import { CreateRemoteBrowserWindow } from './RemoteBrowserWindow';
import { CheckAntiScrapingDetection, FetchRedirection } from './AntiScrapingDetection';
import { HasClosedShadowRootWidget, IsClearanceRotationConclusive, IsInterstitialRetainedAfterRelease, ShouldReloadStalledChallenge, ShouldUseForkChallengeHandling, StalledChallengeReloadBudget } from './ChallengeReload';
import type { FeatureFlags } from '../FeatureFlags';
import { Delay, SetTimeout, ClearTimeout } from '../BackgroundTimers';
import { GetBytesFromBase64, GetUTF8FromBytes } from '../BufferEncoder';

type NextData<T> = {
    props: {
        pageProps: T;
    };
};

/**
 * Exponential backoff helper for challenge polling: `base * 2^attempt`, capped.
 */
function BackoffDelay(attempt: number, base = 2000, cap = 10_000): number {
    return Math.min(base * 2 ** attempt, cap);
}

/** Cloudflare's real `cf_clearance` is always longer than this; shorter = absent/truncated. */
export const MIN_CLEARANCE_LENGTH = 201;

/**
 * Normalizes a raw `cf_clearance` read into a comparable value: a clearance shorter than
 * {@link MIN_CLEARANCE_LENGTH} is not a real one and must be treated as "no cookie".
 */
export function NormalizeClearance(value: string | undefined): string {
    return value && value.length >= MIN_CLEARANCE_LENGTH ? value : '';
}

/**
 * Advances the `cf_clearance` baseline of a single window/document.
 *
 * A clearance already present when the challenge started can never prove it was solved: the
 * challenged request already carried it, so its mere presence is not a resolution signal (the
 * same root cause as the reload bug fixed on 2026-09-27, where `lastClearance = ''`
 * made the very first CDP read look like a "change" and closed the window mid-validation).
 *
 * @param previous - The baseline, or `undefined` when no read succeeded yet.
 * @param raw - The raw cookie value just read (`undefined` when the read itself failed).
 * @param seen - Every value observed so far by this poller; when provided, a value which differs
 * from the baseline but was already seen is reported as `reappeared` (churn) instead of a new
 * solve — several `cf_clearance` cookies scoped to the same URL can alternate between reads.
 * @returns The baseline to keep, whether a genuinely NEW clearance was observed, and whether the
 * observed change merely cycled back to a value already seen.
 */
export function NextClearanceState(previous: string | undefined, raw: string | undefined, seen?: Set<string>): { baseline: string | undefined; changed: boolean; reappeared: boolean } {
    if (raw === undefined) return { baseline: previous, changed: false, reappeared: false };
    const value = NormalizeClearance(raw);
    if (previous === undefined) {
        if (seen && value) seen.add(value);
        return { baseline: value, changed: false, reappeared: false };
    }
    if (value && value !== previous) {
        const reappeared = !!seen?.has(value);
        if (seen) seen.add(value);
        return { baseline: value, changed: true, reappeared };
    }
    if (seen && value) seen.add(value);
    return { baseline: previous, changed: false, reappeared: false };
}

/**
 * Minimum delay [ms] between two challenge-recovery attempts for the same origin: a fetch storm
 * hitting an unsolved challenge must not pop one recovery window per request.
 */
export const CHALLENGE_RECOVERY_COOLDOWN = 60_000;

/**
 * Budget [ms] for the recovery window: interactive challenges are capped at 150 s by the window
 * flow itself, managed challenges get enough headroom to complete their proof phase.
 */
export const CHALLENGE_RECOVERY_BUDGET = 180_000;

/**
 * Replays of the target request after a clearance was obtained: a clearance can land a moment
 * after the window reports its resolution, and a single replay turned that race into a failed
 * warm-up plus the 60 s quarantine which followed it ("I validate, it comes back").
 */
export const CHALLENGE_REPLAY_ATTEMPTS = 3;

/** First delay [ms] between two replays of the target request (doubles per attempt, capped). */
export const CHALLENGE_REPLAY_DELAY = 250;

/**
 * Rounds of the challenge poller between two content probes. A probe replays the whole request,
 * so it is spaced out; a clearance or the site's own verdict makes the poller probe early.
 */
export const CONTENT_PROBE_PERIOD = 2;

/**
 * Minimum age [ms] of the current challenge document before a stalled-challenge reload is
 * allowed. Cloudflare and the site's own overlay inject their clickable control a few
 * seconds *after* the load: reloading before it exists resets the proof phase, which is the
 * `ReloadStalledCloudFlareChallenge: reload #1/3` loop reported in the field (the widget was
 * reported absent at `poll#1`, roughly 4 s after the load, and the check fired at ~5 s).
 * The widget-presence test below still vetoes any reload once the control is rendered.
 */
/**
 * How long a displayed challenge WITHOUT a rendered control is left completely alone before the
 * content proof replays the target again. Every replay starts a new challenge instance on the
 * site, which supersedes the click the user is about to make; the grace covers that pause without
 * pinning a site whose interstitial survives the release.
 *
 * A rendered control is not covered by this grace: for as long as one is on screen the probe is
 * muted outright (see `PollForChallengeResolution`). The grace alone only protected the first
 * 20 s of the pause, so a user who needs longer to click had the target replayed under the click
 * and the validation invalidated - the reported "I validate, it comes back".
 */
export const CHALLENGE_PROBE_GRACE = 20_000;

export const CHALLENGE_WIDGET_RENDER_GRACE = 12_000;

/** Matches the exceptions raised when Cloudflare rejected a request (challenge header or plain 403). */
const ChallengeErrorPattern = /^(?:Derived)?Exception<FetchProvider_Fetch_(?:CloudFlareChallenge|Forbidden)>$/;

/**
 * Determines whether the given {@link error} means Cloudflare rejected a request, which a
 * challenge window may resolve (see {@link FetchProvider.Fetch}).
 */
export function IsCloudFlareChallengeError(error: unknown): boolean {
    return error instanceof Error && ChallengeErrorPattern.test(error.name);
}

/**
 * Structural markers that identify a Cloudflare challenge page served with HTTP 200. Only markup
 * generated by Cloudflare itself is matched — localized phrases such as "Un instant…" are
 * deliberately absent from the pattern, they also occur in ordinary page content.
 */
const ChallengeContentPattern = /cdn-cgi\/challenge-platform|challenges\.cloudflare\.com|id=["']challenge-form["']|cf-chl-/i;

/**
 * Determines whether the given document {@link content} is a Cloudflare challenge page which was
 * returned as a successful response instead of being rejected by a status code.
 */
export function IsCloudFlareChallengePage(content: string): boolean {
    return ChallengeContentPattern.test(content);
}

/** Verdict of the content probe: what the target URL itself serves the shared session. */
export type ChallengeContentVerdict = 'clean' | 'challenge' | 'unknown';

/**
 * Decides whether a poll round is resolved, from the observation which cannot lie - the content
 * the target URL serves to the session the connector itself uses - and from what the window
 * displays about it.
 *
 * Deciding from the window alone was tried and produced both failure modes of the reported loop: a
 * site which keeps announcing its own puzzle after solving it pinned `cleared=false` forever, while
 * Cloudflare rotating `cf_clearance` DURING the challenge produced a resolution which closed the
 * window under the user's click ("I validate, it comes back").
 *
 * The default rule is therefore: an interstitial still displayed forbids the resolution, whatever
 * the probe observed - the user is looking at that window, and closing it under a document which
 * still asks for a click is exactly the reported loop. A connector whose sites are served a managed
 * challenge that never replaces its interstitial once the request is released declares it (see
 * {@link AddInterstitialRetainedAfterRelease}); for those sites a clean proof is the resolution.
 * The site's own flag and the cookie stay accelerators: they schedule a probe and never decide.
 * @param options - The observations of the round: `isChallenge` (the window still displays an
 * interstitial), `content` (what the probe observed, `unknown` when it could not run - a round is
 * never cleared on an observation it does not have) and `interstitialRetained` (whether the site's
 * connector declared that its interstitial can outlive the release of the request).
 * @returns `cleared` and, when it is not, which observation is holding the round back.
 */
export function EvaluateChallengeRound(options: {
    isChallenge: boolean;
    content: ChallengeContentVerdict;
    interstitialRetained: boolean;
}): { cleared: boolean; blockedBy: 'none' | 'interstitial' | 'content' | 'probe' } {
    // The default rule: a displayed interstitial forbids the resolution, whatever the proof says.
    // The proof still names what it observed, so a target which is itself still challenged is
    // reported as such instead of being hidden behind the window.
    if (options.isChallenge && !options.interstitialRetained) {
        return { cleared: false, blockedBy: options.content === 'challenge' ? 'content' : 'interstitial' };
    }
    // The proof: this very session now serves the real document, whatever the window still displays.
    if (options.content === 'clean') return { cleared: true, blockedBy: 'none' };
    // The target URL still answers with the challenge: the session is not unlocked, even when the
    // window moved on, a cookie rotated or the site declares itself done.
    if (options.content === 'challenge') return { cleared: false, blockedBy: 'content' };
    // Nothing observed this round: the interstitial explains the wait, otherwise the missing probe
    // is itself what holds the round back.
    return options.isChallenge
        ? { cleared: false, blockedBy: 'interstitial' }
        : { cleared: false, blockedBy: 'probe' };
}

/**
 * Decides what the stalled-challenge check may do with a challenge document that currently
 * renders no control (see the caller in `ReloadStalledCloudFlareChallenge`).
 *
 * Takes the check's observations: `isChallenge` (the document is a challenge interstitial),
 * `hasRealWidget` (a control is rendered right now - never reload then), `widgetEverSeen`
 * (a control was rendered by an earlier check of this document), `age` (milliseconds the
 * current document has existed, undefined = unknown), `freshClearance` (this document issued
 * a new cf_clearance: Cloudflare rotates without redirecting, the documented stall),
 * `freshClearanceIsConclusive` (the site declared that rotation as proof the challenge is
 * solved, see `AddConclusiveClearanceRotation`) and `remaining` (reloads left in the
 * budget).
 * @returns `'reload'` to restart the document, `'defer'` while the document is younger than
 * `CHALLENGE_WIDGET_RENDER_GRACE` (a slow widget must not be reset), `'wait'` to keep watching
 * without reloading.
 */
export function PlanStalledChallengeReload(options: { isChallenge: boolean; hasRealWidget: boolean; widgetEverSeen: boolean; age: number | undefined; freshClearance: boolean; freshClearanceIsConclusive?: boolean; remaining: number }): 'reload' | 'defer' | 'wait' {
    if (options.remaining <= 0 || !options.isChallenge || options.hasRealWidget) return 'wait';
    // The document solved the challenge itself (a rotated cf_clearance): for a site which declared
    // that rotation conclusive, reloading is what destroys the validation a human just completed,
    // so the check stops here and the window is left to the poller.
    if (options.freshClearance && options.freshClearanceIsConclusive) return 'wait';
    if (!options.freshClearance && options.widgetEverSeen) return 'wait';
    if (typeof options.age !== 'number' || Number.isNaN(options.age) || options.age < CHALLENGE_WIDGET_RENDER_GRACE) return 'defer';
    return 'reload';
}

/**
 * Whether the current challenge document renders a control a human can interact with.
 *
 * The page only reports raw observations, this decides, so the rule is testable without a
 * browser:
 * - a control found by the in-page probe is authoritative, and so is a structural selector hit;
 * - on a site which declared `AddClosedShadowRootWidget`, a Turnstile frame recorded in the
 *   resource timeline (`…/turnstile/f/…`) proves the control is mounted even though a closed
 *   shadow root hides it from every DOM query. Only the hidden `cf-turnstile-response` input
 *   remains in the light DOM, which is why the check used to see "no control" on a page the
 *   user was in the middle of clicking.
 * @param options - The page's own observations plus the site's declaration.
 */
export function HasRenderedChallengeControl(options: { widget: boolean; turnstileFrame: number; selectorHit?: boolean; closedShadowRootWidget: boolean }): boolean {
    if (options.widget || options.selectorHit) return true;
    return options.closedShadowRootWidget && options.turnstileFrame > 0;
}

/**
 * Selectors covering the real interactive widgets across Cloudflare Turnstile
 * variants, reCAPTCHA and hCaptcha (the iframe/checkbox is the interactive
 * widget; hidden response inputs are always present and must NOT match).
 */
const ChallengeWidgetSelectors = [
    // Turnstile (various site-key/wrapper layouts)
    '.cf-turnstile iframe',
    'iframe[src*="challenges.cloudflare.com/turnstile"]',
    'iframe[src*="challenges.cloudflare.com"]',
    '#challenge-stage iframe',
    '#challenge-stage input[type="checkbox"]',
    '.challenge-form [type="checkbox"]',
    '#turnstile-wrapper iframe',
    '[data-turnstile-sitekey] iframe',
    'div[class*="turnstile"] iframe',
    'input[type="checkbox"][name="turnstile"]',
    // reCAPTCHA v2
    '.g-recaptcha iframe',
    'iframe[src*="recaptcha"]',
    '#recaptcha iframe',
    '[data-sitekey] iframe',
    // hCaptcha
    '.h-captcha iframe',
    'iframe[src*="hcaptcha"]',
].join(', ');

/**
 * DOM/body markers that identify a Cloudflare challenge interstitial page.
 */
const ChallengePageSelectors = [
    '.cf-turnstile',
    '#challenge-stage',
    '.challenge-form',
    '#turnstile-wrapper',
    '[data-turnstile-sitekey]',
    '.g-recaptcha',
    '#recaptcha',
    '.h-captcha',
    '[name="cf-turnstile-response"]',
].join(', ');

/**
 * Expression injected into the challenge page by both the stalled-reload check and the
 * Cloudflare detection script. It resolves to `{ widget, frames, dom, age, announce }`:
 *
 * - `widget`: a visible interactive control exists somewhere in this document — a Turnstile
 *   or captcha frame (matched by its source, in the light DOM, in a nested same-origin frame
 *   or inside a shadow root) or a rendered control (`input`, `label`, checkbox semantics,
 *   Turnstile wrapper). A reported interstitial showed the clickable box while
 *   every selector above returned nothing, so the stalled-challenge reload kept resetting
 *   the very challenge the user was about to click.
 * - `frames`: number of child frames plus a compact inventory of every one of them (hidden
 *   ones marked), and any selector error — appended to the `[KUMO] poll#` trace. A widget
 *   the probes still miss identifies itself here instead of leaving a bare `widget=false`.
 * - `dom`: when no widget was found, a compact inventory of the challenge-looking elements
 *   (ids/classes carrying cf/chl/captcha/challenge/widget/overlay, controls, canvas/svg …, the
 *   ones sitting out of the layout marked) plus a shallow walk of the body, so the markup
 *   hosting the real control — or the leftover container proving `cf=true` is a false positive
 *   — shows up in the console dump.
 * - `age`: milliseconds since this document was created (`performance.now()`), used to hold
 *   the stalled reload back until the widget had time to render — Cloudflare and the site
 *   overlay inject their control a few seconds *after* the load, and reloading before that
 *   resets the proof phase (the `reload #1/3` loop).
 * - `announce`: what the page declares about a pending challenge before any control is
 *   rendered — the site's own flag (`window.__captcha`) and Cloudflare's boot options
 *   (`__cf_chl_opt`). It separates "challenge announced, widget not rendered yet" from "no
 *   challenge at all", which is what `widget=false` on a bare body could never tell.
 *
 * Exported so the unit tests can evaluate it against a fake DOM.
 */
export const CHALLENGE_WIDGET_PROBE = `(() => {
    const result = { widget: false, turnstileFrame: 0, frames: '', dom: '', age: 0, announce: '' };
    try {
        result.age = Math.round(performance.now());
    } catch (error) {
        result.age = 0;
    }
    const boxOf = (node) => {
        try {
            const box = node.getBoundingClientRect();
            return box ? { width: box.width, height: box.height } : null;
        } catch (error) {
            return null;
        }
    };
    const visible = (box) => !!box && box.width > 0 && box.height > 0;
    const attribute = (node, name) => {
        try {
            return String(node.getAttribute(name) || '');
        } catch (error) {
            return '';
        }
    };
    const challengeSource = (node) => {
        const source = attribute(node, 'src').toLowerCase();
        return source.includes('challenges.cloudflare.com')
            || source.includes('turnstile')
            || source.includes('recaptcha')
            || source.includes('hcaptcha');
    };
    const nameOf = (node) => {
        let id = '';
        let classes = '';
        try {
            id = node.id ? '#' + String(node.id).slice(0, 30) : '';
            const raw = typeof node.className === 'string' ? node.className : '';
            classes = raw.trim() ? '.' + raw.trim().split(' ').filter(Boolean).slice(0, 2).join('.').slice(0, 40) : '';
        } catch (error) {
            id = '';
            classes = '';
        }
        return String(node.tagName || '?').toLowerCase() + id + classes;
    };
    const errors = [];
    // Every child frame of this document, hidden or not: a widget frame which never opens
    // (size 0) is as interesting as a missing one when the checkbox is on screen.
    let childFrames = -1;
    const inventory = [];
    try {
        const frames = Array.prototype.slice.call(document.querySelectorAll('iframe, frame, embed, object'));
        childFrames = frames.length;
        for (let index = 0; index < frames.length && inventory.length < 8; index++) {
            const box = boxOf(frames[index]);
            const size = Math.round(box ? box.width : 0) + 'x' + Math.round(box ? box.height : 0);
            inventory.push(size + (visible(box) ? ' ' + attribute(frames[index], 'src').slice(0, 60) : ' (hidden)'));
        }
    } catch (error) {
        errors.push('frames:' + error.message);
    }
    const visit = (root, depth) => {
        if (!root || result.widget || depth > 4) return;
        let nodes = [];
        try {
            nodes = Array.prototype.slice.call(root.querySelectorAll('iframe, frame, embed, object, input, label, [role="checkbox"], [class*="checkbox" i], [class*="turnstile" i], [id*="turnstile" i]'));
        } catch (error) {
            errors.push('sel:' + error.message);
            return;
        }
        for (let index = 0; index < nodes.length && !result.widget; index++) {
            const node = nodes[index];
            const box = boxOf(node);
            const tag = String(node.tagName || '').toUpperCase();
            if (tag === 'IFRAME' || tag === 'FRAME' || tag === 'EMBED' || tag === 'OBJECT') {
                // A hidden frame cannot host a clickable control: skip it entirely.
                if (!visible(box)) continue;
                if (challengeSource(node)) {
                    result.widget = true;
                    return;
                }
                let child = null;
                try {
                    child = node.contentDocument;
                } catch (error) {
                    child = null;
                }
                if (child) visit(child, depth + 1);
            } else if (visible(box)) {
                // A rendered control or Turnstile wrapper on the interstitial IS what the
                // user clicks: its markup is not covered by the selectors above.
                result.widget = true;
                return;
            }
        }
        if (result.widget || depth > 1) return;
        let all = [];
        try {
            all = Array.prototype.slice.call(root.querySelectorAll('*'));
        } catch (error) {
            errors.push('walk:' + error.message);
            return;
        }
        for (let index = 0; index < all.length && !result.widget; index++) {
            if (all[index] && all[index].shadowRoot) visit(all[index].shadowRoot, depth + 1);
        }
    };
    const describe = (root) => {
        const lines = [];
        try {
            const interesting = Array.prototype.slice.call(root.querySelectorAll('[id*="cf" i], [class*="cf" i], [id*="chl" i], [class*="chl" i], [id*="captcha" i], [class*="captcha" i], [id*="challenge" i], [class*="challenge" i], [id*="widget" i], [class*="widget" i], [id*="overlay" i], [class*="overlay" i], [class*="turnstile" i], [role="checkbox"], label, input, button, textarea, iframe, embed, object, canvas, svg, [src*="cloudflare" i], [src*="cdn-cgi" i], [href*="cdn-cgi" i]'));
            const visibleFirst = [];
            const hiddenRest = [];
            for (let index = 0; index < interesting.length; index++) {
                const box = boxOf(interesting[index]);
                if (!box) continue;
                // Hidden matches matter as much as visible ones: a challenge container which
                // sits in the DOM but out of the layout means isChallenge matched a solved
                // (or not yet rendered) interstitial — the false-positive hypothesis. Visible
                // entries are kept first so a common hidden form control never pushes the
                // rendered challenge markup out of the dump.
                const size = Math.round(box.width) + 'x' + Math.round(box.height);
                // The source tells WHICH resource an entry is: a script src pointing at
                // challenges.cloudflare.com proves the widget bootstrap was at least requested
                // (its absence means the Turnstile api.js never even arrived), which the bare
                // tag+size cannot say.
                const node = interesting[index];
                const ref = (node.getAttribute && (node.getAttribute('src') || node.getAttribute('href'))) || '';
                const entry = nameOf(node) + ' ' + size + (ref ? ' ' + String(ref).slice(0, 80) : '') + (visible(box) ? '' : ' (hidden)');
                if (visible(box)) {
                    visibleFirst.push(entry);
                } else {
                    hiddenRest.push(entry);
                }
                if (visibleFirst.length >= 14) break;
            }
            for (let index = 0; index < visibleFirst.length && lines.length < 14; index++) {
                lines.push(visibleFirst[index]);
            }
            for (let index = 0; index < hiddenRest.length && lines.length < 14; index++) {
                lines.push(hiddenRest[index]);
            }
            if (lines.length < 6) {
                const shallow = Array.prototype.slice.call(root.querySelectorAll('body > *, body > * > *'));
                for (let index = 0; index < shallow.length && lines.length < 18; index++) {
                    const box = boxOf(shallow[index]);
                    if (!visible(box)) continue;
                    const entry = nameOf(shallow[index]) + ' ' + Math.round(box.width) + 'x' + Math.round(box.height);
                    if (lines.indexOf(entry) === -1) lines.push(entry);
                }
            }
        } catch (error) {
            return 'ERR:' + error.message;
        }
        return lines.join(' | ');
    };
    // A positioned element covering most of the viewport IS the blocking challenge UI even
    // when it hosts no iframe and no form control: a site's own overlay (a security page
    // drawn as a bare positioned layer) counts as one, which is why every selector
    // above misses it while the user is looking at something to click. Reloading that
    // document resets the control (the ReloadStalledCloudFlareChallenge reload loop), so a
    // covering layer counts as a widget, and names itself in "dom" for the console dump.
    const covering = (root) => {
        if (typeof window === 'undefined') return null;
        try {
            const width = window.innerWidth || document.documentElement.clientWidth || 0;
            const height = window.innerHeight || document.documentElement.clientHeight || 0;
            if (!width || !height) return null;
            const nodes = Array.prototype.slice.call(root.querySelectorAll('body *'));
            for (let index = 0; index < nodes.length; index++) {
                const node = nodes[index];
                const tag = String(node.tagName || '').toUpperCase();
                if (tag === 'BODY' || tag === 'HTML') continue;
                const box = boxOf(node);
                if (!visible(box)) continue;
                if (box.width < width * 0.4 || box.height < height * 0.4) continue;
                let position = '';
                try {
                    position = window.getComputedStyle(node).position || '';
                } catch (error) {
                    position = '';
                }
                if (position === 'fixed' || position === 'absolute' || position === 'sticky') return node;
            }
        } catch (error) {
            errors.push('overlay:' + error.message);
        }
        return null;
    };
    // What the page itself announces: the site sets a flag BEFORE rendering its own overlay,
    // and Cloudflare boots with an options object. The trace can then tell "challenge
    // announced but no control rendered yet" from "no challenge at all" — which decides
    // whether the window is waiting for a widget or stuck on a false positive.
    const announce = [];
    try {
        if (typeof window !== 'undefined') {
            if (window.__captcha) announce.push('captcha=' + String(window.__captcha.needed));
            if (window.__cf_chl_opt || window._cf_chl_opt) announce.push('cf-chl=1');
        }
    } catch (error) {
        announce.push('err=' + error.message);
    }
    result.announce = announce.join(' ');
    visit(document, 0);
    if (!result.widget) {
        const blocker = covering(document);
        if (blocker) {
            const box = boxOf(blocker);
            result.widget = true;
            result.dom = 'overlay ' + nameOf(blocker) + ' ' + Math.round(box ? box.width : 0) + 'x' + Math.round(box ? box.height : 0);
        } else {
            result.dom = describe(document);
        }
    }
    // A Turnstile control mounted inside a **closed** shadow root is invisible to every query
    // above (a closed root reports shadowRoot === null and its frame never reaches the light DOM),
    // so only the hidden cf-turnstile-response input remains. The resource timeline still records
    // the widget document, which is the only in-page evidence that a control exists.
    try {
        // Plain string matching: this code runs inside a template literal, where a regex would
        // have to escape its slashes twice (the generated script then fails to parse).
        result.turnstileFrame = performance.getEntriesByType('resource').filter(entry => {
            const name = String(entry.name);
            return name.indexOf('challenges.cloudflare.com') !== -1 && name.indexOf('/turnstile/f/') !== -1;
        }).length;
    } catch (error) {
        errors.push('perf:' + error.message);
    }
    let head = 'child=' + childFrames;
    if (errors.length) head += ' err=' + errors.join(' ');
    if (inventory.length) head += ' ' + inventory.join(' | ');
    result.frames = head;
    return result;
})()`;

export abstract class FetchProvider {

    private featureFlags: FeatureFlags;

    protected async ValidateResponse(response: Response): Promise<void> {
        if (/challenge/i.test(response.headers.get('CF-Mitigated'))) {
            throw new Exception(R.FetchProvider_Fetch_CloudFlareChallenge, response.url);
        }
        if (/challenge/i.test(response.headers.get('X-Vercel-Mitigated'))) {
            throw new Exception(R.FetchProvider_Fetch_VercelChallenge, response.url);
        }
        if (response.status === 403) {
            throw new Exception(R.FetchProvider_Fetch_Forbidden, response.url);
        }
        if (response.status === 429) {
            throw new Exception(R.FetchProvider_Fetch_TooManyRequests);
        }
    }

    /**
     * ...
     */
    public Initialize(featureFlags: FeatureFlags): void {
        this.featureFlags = featureFlags;
    }

    /**
     * Performs the given {@link request} through the platform's native fetch. When Cloudflare
     * rejects the request (see also {@link FetchHTML}), the challenge is resolved through the
     * site's challenge window — the same flow the plugins use for their own extractions — and
     * the request is retried once.
     * @param request - ...
     */
    public async Fetch(request: Request): Promise<Response> {
        for (let attempt = 0; ; attempt++) {
            try {
                return await this.FetchCore(request);
            } catch (error) {
                if (!IsCloudFlareChallengeError(error) || attempt >= CHALLENGE_REPLAY_ATTEMPTS) {
                    throw error;
                }
                // A clearance just issued can take a moment to become visible to the next
                // request: the replay is what proves it, so it is worth more than one, spaced
                // out. A single replay turned that race into a failed warm-up, and the 60 s
                // quarantine which follows it, i.e. exactly "I validate, it comes back".
                const recovered = await this.RecoverFromChallenge(request);
                if (!recovered) {
                    await Delay(BackoffDelay(attempt, CHALLENGE_REPLAY_DELAY, 2_000));
                }
                console.warn(`[KUMO] Fetch: replay ${attempt + 1}/${CHALLENGE_REPLAY_ATTEMPTS} after ${recovered ? 'challenge recovery' : 'the clearance cooldown'} for`, request.url);
            }
        }
    }

    /**
     * Performs the given {@link request} through the platform's native fetch (without challenge recovery).
     * @param request - ...
     */
    protected abstract FetchCore(request: Request): Promise<Response>;

    /**
     * Performs the given {@link request} through the platform's native fetch without response
     * validation and without challenge recovery. Use this for JSON APIs that return their own
     * error body (for example a 403 when the site retired its API key): the caller can then
     * surface that error instead of opening a Cloudflare challenge window.
     * @param request - the request to send without response validation.
     */
    public async FetchRaw(request: Request): Promise<Response> {
        return this.FetchRawCore(request);
    }

    /**
     * Performs the raw request through the platform's native fetch (without validation).
     * @param request - the request to send with the platform's native fetch.
     */
    protected async FetchRawCore(request: Request): Promise<Response> {
        return fetch(request);
    }

    /** Origin → in-flight challenge recovery, so concurrent fetches join a single window. */
    readonly #challengeRecoveries = new Map<string, Promise<void>>();

    /** Origin → start time [ms] of the last recovery attempt (cooldown guard). */
    readonly #challengeRecoveryStamps = new Map<string, number>();

    /**
     * Drops the challenge cooldown of the given {@link url}'s origin, once a request proved the
     * session is unlocked.
     *
     * Without it a resolution left the cooldown behind: a genuine challenge met in the minute which
     * followed was refused a window (`suppressed by cooldown`) and failed with no way to answer it -
     * the reported loop for another reason. A challenge which was NOT resolved leaves the cooldown
     * in place, so a session which is not unlocked cannot pop window after window.
     * @param url - The URL whose origin was just proven unlocked.
     */
    protected ForgetChallengeCooldown(url: string): void {
        try {
            this.#challengeRecoveryStamps.delete(new URL(url).origin);
        } catch {
            // An unparsable URL never held a cooldown.
        }
    }

    /**
     * Resolves a Cloudflare challenge for the origin of the given {@link request} by opening the
     * site's challenge window and waiting until its script has been dispatched (i.e. the challenge
     * was solved, possibly by the user in the shown window).
     * @param request - The rejected request whose origin needs a fresh clearance.
     * @returns `true` when a recovery ran (or an in-flight one was joined) and the caller may
     * retry, `false` when recovery is not applicable (only GET requests, sites must opt in via
     * {@link ShouldUseForkChallengeHandling}, and the cooldown suppresses repeated attempts).
     */
    protected async RecoverFromChallenge(request: Request): Promise<boolean> {
        const method = request.method;
        const optedIn = ShouldUseForkChallengeHandling(request.url);
        if (method !== 'GET' || !optedIn) {
            // Without this line a declined recovery looked exactly like one that never ran: the
            // error surfaced with no trace of why no window opened (same gap as the cooldown above).
            console.warn(`[KUMO] Fetch: challenge recovery not applicable for ${request.url} (method=${method}, opted-in=${optedIn})`);
            return false;
        }
        const origin = new URL(request.url).origin;
        const inFlight = this.#challengeRecoveries.get(origin);
        if (inFlight) {
            await inFlight;
            return true;
        }
        if (Date.now() - (this.#challengeRecoveryStamps.get(origin) ?? 0) < CHALLENGE_RECOVERY_COOLDOWN) {
            // Without this line a cooldown-suppressed recovery looked exactly like a fetch that
            // never met a challenge: the error reached the UI with no trace of why no window opened.
            console.warn('[KUMO] Fetch: challenge recovery suppressed by cooldown for', origin);
            return false;
        }
        this.#challengeRecoveryStamps.set(origin, Date.now());
        // NOTE: The script is evaluated verbatim by `executeJavaScript` — it must be an
        // *expression* producing a structured-cloneable value. A function string such as
        // `'() => true'` evaluates to a Function object, which the IPC layer cannot clone
        // ("An object could not be cloned") and the recovery window would always fail.
        const recovery = this.FetchWindowScript(new Request(request.url), 'true', undefined, CHALLENGE_RECOVERY_BUDGET, false)
            .then(() => undefined)
            .catch((error: unknown) => console.warn('[KUMO] Fetch: challenge recovery failed for', origin, error))
            .finally(() => this.#challengeRecoveries.delete(origin));
        this.#challengeRecoveries.set(origin, recovery);
        await recovery;
        return true;
    }

    /**
     * Fetch and parse the remote HTML content into a virtual {@link Document} for further processing.
     * @param request - The request used to fetch the remote content.
     * @returns A virtual DOM with limited capabilities:
     *    - Since the document is detached it will not be rendered, therefore certain behavior may not be as expected (e.g., innerText is the same as textContent)
     *    - The document uses the base URL of the application instead of `request.url`, which affects all expanded links in the document
     */
    public async FetchHTML(request: Request): Promise<Document> {
        const mime = 'text/html';
        const charsetPattern = /charset=([\w-]+)/;

        for (let attempt = 0; ; attempt++) {
            const response = await this.Fetch(request);
            const data = await response.arrayBuffer();
            const content = new TextDecoder().decode(data);

            if (IsCloudFlareChallengePage(content)) {
                if (attempt >= CHALLENGE_REPLAY_ATTEMPTS) {
                    // Still the interstitial after every replay: the session is not unlocked, and
                    // parsing that page would hand the caller an empty document dressed as a
                    // success (the empty chapter list which then got cached for an hour).
                    throw new Exception(R.FetchProvider_Fetch_CloudFlareChallenge, request.url);
                }
                // Cloudflare served its challenge page with a success status: recover through the
                // site's challenge window, then replay - patiently, because the clearance can land
                // a moment after the window reports its resolution.
                const recovered = await this.RecoverFromChallenge(request);
                await Delay(BackoffDelay(attempt, CHALLENGE_REPLAY_DELAY, 2_000));
                console.warn(`[KUMO] FetchHTML: challenge page served again, replay ${attempt + 1}/${CHALLENGE_REPLAY_ATTEMPTS} after ${recovered ? 'challenge recovery' : 'the clearance cooldown'} for`, request.url);
                continue;
            }

            // A real document: the session is proven unlocked, so the cooldown of the next challenge
            // starts from scratch instead of refusing the next window (see `ForgetChallengeCooldown`).
            this.ForgetChallengeCooldown(request.url);

            let document = new DOMParser().parseFromString(content, mime);

            const charset = document.head?.querySelector<HTMLMetaElement>('meta[charset]')?.getAttribute('charset')
                || document.head?.querySelector<HTMLMetaElement>('meta[http-equiv="Content-Type"]')?.content?.match(charsetPattern)?.at(1)
                || response.headers?.get('Content-Type')?.match(charsetPattern)?.at(1)
                || 'UTF-8';

            document = /UTF-?8/i.test(charset) ? document : new DOMParser().parseFromString(new TextDecoder(charset).decode(data), mime);

            // NOTE: Monkey patching the `innerText` property, stripping whitespaces as it would be rendered when attached to window DOM
            const selectors = [ 'h1', 'h2', 'h3', 'h4', 'h5', 'div', 'span', 'a', 'li' ].join(', ');
            for (const element of document.body.querySelectorAll<HTMLElement>(selectors)) {
                Object.defineProperty(element, 'innerText', {
                    get: () => element.textContent?.replace(/\s+/g, ' ').trim()
                });
            }

            return document;
        }
    }

    /**
     * ...
     * @param request - ...
     */
    public async FetchJSON<T extends JSONElement>(request: Request): Promise<T> {
        const response = await this.Fetch(request);
        return response.json();
    }

    /**
     * ...
     * @param request - ...
     * @param query - ...
     */
    public async FetchCSS<T extends HTMLElement>(request: Request, query: string): Promise<T[]> {
        const dom = await this.FetchHTML(request);
        return [...dom.querySelectorAll(query)] as T[];
    }

    /**
     * Perform a GraphQL request (POST) to a desired endpoint and returns JSON data.
     * @param operationName - The name of the query to be performed or `undefined` for unnamed queries
     * @param query - A valid GraphQL query
     * @param variables - A JSONObject containing the variables of the query.
     * @param extensions - ...
     */
    public async FetchGraphQL<T extends JSONElement>(request: Request, operationName: string, query: string | undefined, variables: JSONObject, extensions: JSONObject | undefined = undefined): Promise<T> {

        const graphQLRequest = new Request(request.url, {
            method: 'POST',
            body: JSON.stringify({ operationName, query, variables, extensions }),
            headers: {
                'Content-Type': 'application/json',
                'Accept': '*/*'
            },
        });

        // NOTE: Copy custom headers from parent request
        for (const header of request.headers) {
            graphQLRequest.headers.set(header.at(0), header.at(1));
        }

        type GraphQLResult = {
            errors: {
                code: number;
                message: string;
            }[];
            data: T;
        };

        const data = await this.FetchJSON<GraphQLResult>(graphQLRequest);
        if (data.errors && data.errors.length > 0) {
            throw new Exception(R.FetchProvider_FetchGraphQL_AggregateError, data.errors.map(error => error.message).join('\n'));
        }
        if (!data.data) {
            throw new Exception(R.FetchProvider_FetchGraphQL_MissingDataError);
        }
        return data.data;
    }

    /**
     * ...
     * @param request - ...
     * @param regex - ...
     */
    public async FetchRegex(request: Request, regex: RegExp): Promise<string[]> {
        if (regex.flags.indexOf('g') === -1) {
            throw new InternalError(`The provided RegExp must contain the global 'g' modifier!`);
        }
        const response = await fetch(request);
        const data = await response.text();
        const result: string[] = [];
        let match = undefined;
        while (match = regex.exec(data)) {
            result.push(match.at(1));
        }
        return result;
    }

    /**
     * Fetch and decode a protocol buffer message.
     * @param schema - The schema of the protocol buffer including all supported message definitions
     * @param messageTypePath - The name of the package and schema type separated by a `.` which should be used to decode the response
     * @returns The decoded response data
     */
    public async FetchProto<T extends JSONElement>(request: Request, schema: string, messageTypePath: string): Promise<T> {
        const response = await fetch(request);
        const serialized = new Uint8Array(await response.arrayBuffer());
        const prototype = protobuf.parse(schema, { keepCase: true }).root.lookupType(messageTypePath);
        return prototype.decode(serialized).toJSON() as T;
    }

    /**
     * Extract all NextJS hydrated flight data payloads from the HTML script tags of the provided {@link request}
     * and returns the first nested data element that fulfills the given {@link predicate} or `undefined` if non was found.
     * Extraction part from https://github.com/alcoceba/next.js-explorer
     */
    public async FetchNextJS<T extends JSONElement>(request: Request, predicate: (data: JSONArray<JSONElement> | JSONObject<JSONElement>) => unknown): Promise<T | undefined> {

        const scripts = await this.FetchCSS<HTMLScriptElement>(request, 'script:not([src])');
        const flightData = [];

        for (const script of scripts) {
            const content = script.textContent || '';
            const args = this.#NextJSParsePushCalls(content);

            for (const arg of args) {
                try {
                    const parsed = JSON.parse(arg);
                    flightData.push(parsed);
                } catch {
                    try {
                        const parsed = new Function(`return ${arg}`)();
                        if (Array.isArray(parsed)) {
                            flightData.push(parsed);
                        }
                    } catch {
                        // Skip malformed entries
                    }
                }
            }
        }

        const payload = this.#NextJSDecodeData(flightData);

        return this.#ExtractValueNextJS<T>(payload, predicate);
    }

    #ExtractValueNextJS<T extends JSONElement>(payload: JSONElement, predicate: (data: JSONArray<JSONElement> | JSONObject<JSONElement>) => unknown): T {
        if (payload === null || payload === undefined) return undefined;

        if (payload && typeof payload === 'object') {
            try {
                if (predicate(payload)) return payload as T;
            } catch {
                // Handle predicate errors on objects
            }
            for (const value of Object.values(payload)) {
                const result = this.#ExtractValueNextJS<T>(value, predicate);
                if (result) return result;
            }
        }
        return undefined;
    }

    #NextJSDecodeData(appRawData: unknown[]): JSONArray<JSONElement> | JSONObject<JSONElement> | null {

        const INLINE_FLIGHT_PAYLOAD_BOOTSTRAP = 0;
        const INLINE_FLIGHT_PAYLOAD_DATA = 1;
        // const INLINE_FLIGHT_PAYLOAD_FORM_STATE = 2;
        const INLINE_FLIGHT_PAYLOAD_BINARY = 3;

        if (appRawData) {
            const flightRawData: string[] = [];

            for (const chunk of appRawData) {
                // Next.js 16+ format: tuples like [0], [1, "data"], [2, formState], [3, "base64"]
                if (Array.isArray(chunk)) {
                    const [type, data] = chunk;

                    // Bootstrap marker - skip
                    if (type === INLINE_FLIGHT_PAYLOAD_BOOTSTRAP) {
                        continue;
                    }

                    // Text data chunk (most common)
                    if (type === INLINE_FLIGHT_PAYLOAD_DATA && typeof data === 'string') {
                        flightRawData.push(data);
                        continue;
                    }

                    // Binary data chunk (base64 encoded) - Next.js 16+
                    if (type === INLINE_FLIGHT_PAYLOAD_BINARY && typeof data === 'string') {
                        const decoded = GetUTF8FromBytes(GetBytesFromBase64(data));
                        if (decoded) {
                            flightRawData.push(decoded);
                        }
                        continue;
                    }

                    // Fallback for older Next.js 15 format or unknown tuple formats:
                    // Try to extract any string data from the array
                    for (const inner of chunk) {
                        if (typeof inner === 'string') {
                            flightRawData.push(inner);
                        }
                    }
                } else if (typeof chunk === 'string') {
                    // Legacy format: direct strings in the array
                    flightRawData.push(chunk);
                }
            }

            // Join without adding extra newlines - the data already contains proper line breaks
            const flightString = flightRawData.join('');

            return this.#NextJSParseFlightPushData(flightString);
        }
        return null;
    }

    #NextJSParsePushCalls(content: string): string[] {
        const args: string[] = [];
        const prefix = 'self.__next_f.push(';
        let searchStart = 0;

        while (true) {
            const callIndex = content.indexOf(prefix, searchStart);
            if (callIndex === -1) break;

            const openParen = callIndex + prefix.length;
            let depth = 0;
            let inString = false;
            let stringChar: string | null = null;
            let cancellation = false;
            let index = openParen;
            for (; index < content.length; index++) {
                const ch = content[index];

                if (cancellation) {
                    cancellation = false;
                    continue;
                }

                if (ch === '\\') {
                    cancellation = true;
                    continue;
                }

                if (inString) {
                    if (ch === stringChar) inString = false;
                    continue;
                }

                if (ch === '"' || ch === "'") {
                    inString = true;
                    stringChar = ch;
                    continue;
                }

                if (ch === '(') {
                    depth++;
                } else if (ch === ')') {
                    if (depth === 0) break;
                    depth--;
                }
            }

            args.push(content.slice(openParen, index));
            searchStart = index + 1;
        }
        return args;
    }

    #NextJSParseFlightPushData(flightChunk: string): JSONArray | undefined {
        if (typeof flightChunk !== 'string') {
            return undefined;
        }

        const parsed: JSONArray = [];

        const readUntilNewline = (start: number): { line: string; nextPos: number } => {
            const end = flightChunk.indexOf('\n', start);
            return {
                line: flightChunk.slice(start, end === -1 ? flightChunk.length : end),
                nextPos: end === -1 ? flightChunk.length : end + 1,
            };
        };

        for (let pos = 0; pos < flightChunk.length;) {

            if (flightChunk[pos] === '\n') {
                pos++;
                continue;
            }

            const colonIndex = flightChunk.indexOf(':', pos);
            if (colonIndex === -1) break;

            const key = flightChunk.slice(pos, colonIndex);
            if (!/^\w+$/.test(key)) {
                const nextNewline = flightChunk.indexOf('\n', pos);
                pos = nextNewline === -1 ? flightChunk.length : nextNewline + 1;
                continue;
            }

            const afterColon = colonIndex + 1;
            if (afterColon >= flightChunk.length) break;

            switch (flightChunk[afterColon]) {
                case '"': {
                    const { line, nextPos } = readUntilNewline(afterColon);
                    const value = line.slice(1, -1);
                    const type = line.startsWith('"$S') ? 'Symbol' : 'Data';
                    if (type === 'Symbol') {
                        parsed.push({ type, key, value });
                    } else {
                        try {
                            parsed.push({ type: 'Data', key, content: JSON.parse(line) });
                        } catch {
                            parsed.push({ type: 'Unknown', key, value: line });
                        }
                    }
                    pos = nextPos;
                    break;
                }
                case 'T': {
                    if (flightChunk[afterColon + 1] === '"') {
                        const { line, nextPos } = readUntilNewline(afterColon);
                        parsed.push({ type: 'Text', key, value: line.slice(2, -1) });
                        pos = nextPos;
                    } else {
                        const commaIndex = flightChunk.indexOf(',', afterColon);
                        if (commaIndex === -1) {
                            const { line, nextPos } = readUntilNewline(afterColon);
                            parsed.push({ type: 'Text', key, value: line.slice(1) });
                            pos = nextPos;
                            continue;
                        }
                        const hexLen = flightChunk.slice(afterColon + 1, commaIndex);
                        const length = parseInt(hexLen, 16);
                        const textStart = commaIndex + 1;
                        const remainingChars = flightChunk.length - textStart;
                        const maxChars = Math.min(remainingChars, length);
                        const windowStr = flightChunk.slice(textStart, textStart + maxChars);
                        const windowBytes = new TextEncoder().encode(windowStr);
                        let text: string;
                        if (windowBytes.length < length) {
                            text = flightChunk.slice(textStart);
                            pos = flightChunk.length;
                        } else {
                            const textBytes = windowBytes.slice(0, length);
                            text = new TextDecoder().decode(textBytes);
                            pos = textStart + text.length;
                        }
                        parsed.push({ type: 'Text', key, length, value: text });
                        if (pos < flightChunk.length && flightChunk[pos] === '\n') {
                            pos++;
                        }
                    }
                    break;
                }
                case 'I': {
                    const { line, nextPos } = readUntilNewline(afterColon);
                    try {
                        const content = JSON.parse(line.slice(1));
                        parsed.push({ type: 'Instance', key, content });
                    } catch {
                        parsed.push({ type: 'Instance', key, raw: line });
                    }
                    pos = nextPos;
                    break;
                }
                case 'L': {
                    const { line, nextPos } = readUntilNewline(afterColon);
                    try {
                        const list = JSON.parse(line.slice(1));
                        parsed.push({ type: 'List', key, content: list });
                    } catch {
                        parsed.push({ type: 'List', key, raw: line });
                    }
                    pos = nextPos;
                    break;
                }
                case 'O': {
                    const { line, nextPos } = readUntilNewline(afterColon);
                    try {
                        const obj = JSON.parse(line.slice(1));
                        parsed.push({ type: 'Object', key, content: obj });
                    } catch {
                        parsed.push({ type: 'Object', key, raw: line });
                    }
                    pos = nextPos;
                    break;
                }
                case 'H': {
                    const { line, nextPos } = readUntilNewline(afterColon);
                    try {
                        const hints = JSON.parse(line.slice(1));
                        parsed.push({ type: 'Hints', key, content: hints });
                    } catch {
                        parsed.push({ type: 'Hints', key, raw: line });
                    }
                    pos = nextPos;
                    break;
                }
                case 'B': {
                    const { line, nextPos } = readUntilNewline(afterColon);
                    parsed.push({ type: 'Binary', key, raw: line });
                    pos = nextPos;
                    break;
                }
                case 'M': {
                    const { line, nextPos } = readUntilNewline(afterColon);
                    try {
                        const module = JSON.parse(line.slice(1));
                        parsed.push({ type: 'Module', key, content: module });
                    } catch {
                        parsed.push({ type: 'Module', key, raw: line });
                    }
                    pos = nextPos;
                    break;
                }
                default: {
                    const { line, nextPos } = readUntilNewline(afterColon);
                    try {
                        const data = JSON.parse(line);
                        parsed.push({ type: 'Data', key, content: data });
                    } catch {
                        parsed.push({ type: 'Unknown', key, value: line });
                    }
                    pos = nextPos;
                }
            }
        }
        return parsed;
    }

    /**
     * Extract __NEXT_DATA__ props from the HTML script tags of the provided {@link request}
     */
    public async FetchNextProps<T extends JSONElement>(request: Request): Promise<T> {
        const [{ text }] = await this.FetchCSS<HTMLScriptElement>(request, 'script#__NEXT_DATA__');
        const nextData = <NextData<T>>JSON.parse(text);
        return nextData.props.pageProps;
    }

    /**
     * Reads the (httpOnly) `cf_clearance` cookie for the given {@link url} through the CDP debugger,
     * since the cookie is never visible to `document.cookie`.
     * @returns The cookie value, an empty string when the cookie is absent, or `undefined` when the
     * debugger could not answer (not ready yet, window navigating or already destroyed). A short
     * timeout guards the caller: this runs on the critical DOMReady path, where a hanging debugger
     * command would stall the whole challenge classification.
     */
    private async ReadClearance(win: ReturnType<typeof CreateRemoteBrowserWindow>, url: string, timeout = 5_000): Promise<string | undefined> {
        try {
            const cookies = await Promise.race([
                win.SendDebugCommand<{ cookies: { name: string; value: string }[] }>('Network.getCookies', { urls: [ url ] }),
                new Promise<never>((_, reject) => setTimeout(() => reject(new Error('CDP getCookies timeout')), timeout)),
            ]);
            return cookies?.cookies?.find(cookie => cookie.name === 'cf_clearance')?.value ?? '';
        } catch {
            return undefined;
        }
    }

    /**
    /**
     * Replays the target request through the session the connector itself uses (the platform
     * fetch, which carries the shared session's cookies), and reports what that session is served.
     *
     * This is the challenge poller's only judge: it observes the one thing no heuristic can fake,
     * and it is the very request the user's own retry will make.
     * @param url - The target which decides the round.
     * @returns `'clean'` when the real document is served, `'challenge'` when the answer is still
     * a rejection (`403`, `cf-mitigated: challenge`, interstitial markup), `'unknown'` when the
     * probe could not observe anything (an error which is not a rejection).
     */
    protected async ProbeChallengeContent(url: string): Promise<ChallengeContentVerdict> {
        try {
            const response = await this.FetchCore(new Request(url, {
                cache: 'no-store',
                headers: { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' },
            }));
            const mitigated = [ response.headers.get('CF-Mitigated'), response.headers.get('X-Vercel-Mitigated') ]
                .some(value => /challenge/i.test(value ?? ''));
            if (mitigated || response.status === 403) {
                return 'challenge';
            }
            if (IsCloudFlareChallengePage(await response.text())) {
                return 'challenge';
            }
            // The proof that this origin's session is unlocked: its challenge cooldown is dropped so a
            // challenge met a moment later opens its window at once instead of being refused for a
            // minute (see `RecoverFromChallenge`).
            this.ForgetChallengeCooldown(url);
            return 'clean';
        } catch (error) {
            // The platform fetch throws on a rejected request: that rejection IS the observation.
            return IsCloudFlareChallengeError(error) ? 'challenge' : 'unknown';
        }
    }

    /**
     * Polls a Cloudflare challenge page and reloads it when the challenge is "managed" (no real widget rendered)
     * and a cf_clearance cookie is already present. This works around stalls where the page stays on
     * "Just a moment..." indefinitely because the invisible challenge never auto-resolves.
     * @param baseline - The clearance that was already present when the current document became ready;
     * only a value differing from it (a clearance issued by this document) triggers a reload.
     */
    private async ReloadStalledCloudFlareChallenge(
        win: ReturnType<typeof CreateRemoteBrowserWindow>,
        url: string,
        budget: { remaining: number; lastReloadedClearance: string; reloadInFlight: boolean },
        invocations: { name: string; info: string }[],
        baseline?: string
    ): Promise<() => void> {
        const maxReloads = 3;
        const interval = 5000;
        let stopped = false;
        let clearanceBaseline = baseline;
        let reloadCount = 0;

        const checkScript = `
            (() => {
                const title = (document.title || '').toLowerCase();
                const bodyText = (document.body?.innerText || '').toLowerCase();
                // Cloudflare serves the interstitial localized (FR here): normalize the
                // accents so the French markers match like 'just a moment' does.
                const plainText = bodyText.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '');
                const titleHit = title.includes('just a moment') || title.includes('un instant');
                const bodyHit = bodyText.includes('checking your browser')
                    || bodyText.includes('verify you are human')
                    || bodyText.includes('attention required')
                    || plainText.includes('verifiez que vous etes humain')
                    || plainText.includes('verification de securite en cours');
                // Which structural selector matched, if any: the trace has to tell a real
                // interstitial from a page still carrying a leftover, hidden container.
                const selectorHit = '${ChallengePageSelectors}'.split(',').map(part => part.trim()).find(part => {
                    try {
                        return !!document.querySelector(part);
                    } catch (error) {
                        return false;
                    }
                }) || '';
                const isChallenge = titleHit || bodyHit || !!selectorHit;
                const why = [ titleHit && 'title', bodyHit && 'body', selectorHit && 'sel:' + selectorHit ].filter(Boolean).join('+');
                // The clickable Turnstile checkbox ("Vérifiez que vous êtes humain") can be
                // rendered outside the interstitial markup above (a site's security page):
                // without the deep probe the page looked widget-less, so the stalled-challenge
                // reload kept resetting the very challenge the user was about to click,
                // while Cloudflare rotated cf_clearance on every load (false "solved" signal).
                // The probe walks nested frames/shadow roots and is only paid when this
                // document really is a challenge; its frame/element inventory feeds the poll
                // trace, and "age" tells how long this document has existed (see the render
                // grace in doCheck below).
                const probe = isChallenge ? ${CHALLENGE_WIDGET_PROBE} : { widget: false, turnstileFrame: 0, frames: '', dom: '', age: 0, announce: '' };
                return {
                    isChallenge,
                    widget: probe.widget,
                    turnstileFrame: probe.turnstileFrame,
                    selectorHit: !!document.querySelector('${ChallengeWidgetSelectors}'),
                    frames: probe.frames,
                    dom: probe.dom,
                    age: probe.age,
                    announce: probe.announce,
                    why
                };
            })()
        `;

        // Set as soon as one check observes a rendered control: from then on a reload could reset
        // a challenge the user is interacting with, so only the documented fresh-clearance stall
        // may restart the document (reason (b) below). Scoped to the current document: a control
        // seen on a replaced document says nothing about what the user can click here.
        let widgetEverSeen = false;
        // One line per window when a solved challenge is deliberately left alone, so the trace
        // explains the absence of a reload instead of looking like a missed check.
        let rotationReported = false;
        let lastAge: number | undefined = undefined;

        const doCheck = async () => {
            if (stopped || budget.remaining <= 0 || budget.reloadInFlight) return;
            try {
                const result = await win.ExecuteScript<{
                    isChallenge: boolean;
                    widget: boolean;
                    turnstileFrame?: number;
                    selectorHit: boolean;
                    frames?: string;
                    dom?: string;
                    age?: number;
                }>(checkScript);
                // Raw signals in, decision here: a Turnstile mounted in a closed shadow root is
                // invisible to every DOM query, so its frame in the resource timeline is the only
                // evidence that a control is waiting for a click (see the site declaration).
                const hasRealWidget = HasRenderedChallengeControl({
                    widget: !!result?.widget,
                    turnstileFrame: result?.turnstileFrame ?? 0,
                    selectorHit: !!result?.selectorHit,
                    closedShadowRootWidget: HasClosedShadowRootWidget(url),
                });

                // The probe's age is the current document's own clock (performance.now), so it
                // goes back on every navigation - including the reloads issued below.
                if (typeof result?.age === 'number') {
                    if (lastAge !== undefined && result.age < lastAge) widgetEverSeen = false;
                    lastAge = result.age;
                }
                if (hasRealWidget) widgetEverSeen = true;

                if (result?.isChallenge && !hasRealWidget) {
                    // Two independent reasons to restart the document, both still gated by the
                    // render grace (see PlanStalledChallengeReload):
                    //  (a) NO control was ever rendered here. Once the render grace has elapsed
                    //      there is nothing a reload could reset, so the reload is deterministic.
                    //      The previous gate relied solely on a fresh cf_clearance, which can
                    //      alternate between two cookie values (trace `clr=reappeared`)
                    //      and therefore matched only about half of the checks - the reload never
                    //      fired at all (trace `nav=0` on a 20 s old challenge document).
                    //  (b) the documented stall: this document issued a NEW cf_clearance while
                    //      staying on the challenge (Cloudflare rotates without redirecting).
                    let clearance = '';
                    let freshClearance = false;
                    // Read on every check, not only once a control was seen: on a page whose widget
                    // lives in a closed shadow root the DOM never shows a control, so a validation
                    // done by hand used to be invisible and the reload wiped it. `cf_clearance` is
                    // httpOnly, so `document.cookie` can never see it; the debugger (CDP) reads it
                    // from the same session.
                    const read = await this.ReadClearance(win, url);
                    if (read === undefined) {
                        // Debugger not ready (navigation just happened): retry on the next cycle
                        // instead of falling back to a baseline-less (and thus harmful) reload.
                        return;
                    }
                    if (clearanceBaseline === undefined) {
                        // First successful read establishes the baseline for this document.
                        clearanceBaseline = read;
                        return;
                    }
                    clearance = read;
                    freshClearance = !!read && read !== clearanceBaseline && read !== budget.lastReloadedClearance;
                    const plan = PlanStalledChallengeReload({
                        isChallenge: result.isChallenge,
                        hasRealWidget,
                        widgetEverSeen,
                        age: result.age,
                        freshClearance,
                        freshClearanceIsConclusive: IsClearanceRotationConclusive(url),
                        remaining: budget.remaining
                    });
                    if (plan === 'defer') {
                        const age = typeof result.age === 'number' ? `${result.age}ms` : 'unknown';
                        console.warn(`[KUMO] ReloadStalledCloudFlareChallenge: deferred, challenge document is only ${age} old (waiting ${CHALLENGE_WIDGET_RENDER_GRACE}ms for the widget to render) for`, url);
                        invocations.push({ name: 'ReloadStalledCloudFlareChallenge', info: `deferred: document age ${age} < ${CHALLENGE_WIDGET_RENDER_GRACE}ms render grace` });
                        return;
                    }
                    if (plan === 'reload') {
                        budget.remaining--;
                        budget.lastReloadedClearance = clearance;
                        budget.reloadInFlight = true;
                        reloadCount++;
                        const age = typeof result.age === 'number' ? `${result.age}ms` : 'unknown';
                        invocations.push({
                            name: 'ReloadStalledCloudFlareChallenge',
                            info: `Reload #${reloadCount}/${maxReloads} (managed challenge, no widget, age ${age}${freshClearance ? ', fresh cf_clearance' : ''})`
                        });
                        console.warn(`[KUMO] ReloadStalledCloudFlareChallenge: reload #${reloadCount}/${maxReloads} (no control rendered for ${age}) for`, url);
                        try {
                            await win.ExecuteScript('window.location.reload()');
                        } finally {
                            budget.reloadInFlight = false;
                        }
                    }
                    if (plan === 'wait' && freshClearance && IsClearanceRotationConclusive(url) && !rotationReported) {
                        rotationReported = true;
                        console.warn('[KUMO] StalledChallenge: cf_clearance rotated by this document (challenge solved), no reload for', url);
                        invocations.push({ name: 'StalledChallengeReloadWithheld', info: 'cf_clearance rotated by this document: the challenge is solved, a reload would reset it' });
                    }
                }
            } catch {
                // Ignore errors from ExecuteScript on a navigating/closed window
            }
        };

        let timeoutId: number;
        let scheduleAttempt = 0;
        const schedule = async () => {
            await doCheck();
            if (stopped) return;
            if (budget.remaining > 0) {
                // Back off exponentially (5s → 10s → 20s → … capped at 1 min) instead of
                // hammering the window on a fixed 5s interval, so a slow managed challenge
                // is given time to resolve without spinning the CPU.
                timeoutId = await SetTimeout(schedule, BackoffDelay(scheduleAttempt++, interval, 60_000));
            } else if (reloadCount > 0) {
                // Explain the silence: the budget is spent, so nobody watches the challenge any
                // more and the window is left to the poller/manual intervention.
                console.warn(`[KUMO] ReloadStalledCloudFlareChallenge: reload budget exhausted (${maxReloads}/${maxReloads}), the challenge stays for`, url);
                invocations.push({ name: 'ReloadStalledCloudFlareChallenge', info: `budget exhausted (${maxReloads}/${maxReloads}), giving up` });
            }
        };
        timeoutId = await SetTimeout(schedule, interval);

        return () => {
            stopped = true;
            if (timeoutId) ClearTimeout(timeoutId);
        };
    }

    /**
     * Polls a window that was shown for an Interactive challenge until the challenge clears,
     * then runs the extraction script on the now-usable page. Used when the challenge resolves
     * in place (no navigation) — e.g. a site's own overlay puzzle — so `DOMReady` never
     * fires again and the script would otherwise never run.
     */
    private async PollForChallengeResolution(
        win: ReturnType<typeof CreateRemoteBrowserWindow>,
        url: string,
        cloudflareDetectionScript: string,
        runScript: () => Promise<void>,
        isSettled: () => boolean,
        stopPollers: (() => void)[],
        invocations: { name: string; info: string }[],
        releaseNavigation: { used: boolean },
        baseline?: string
    ): Promise<void> {
        let pollerId: number;
        const stop = () => {
            if (pollerId) ClearTimeout(pollerId);
        };
        stopPollers.push(stop);

        let pollAttempts = 0;
        // `cf_clearance` already present when this challenge started (a persisted,
        // re-injected cookie — see CLOUDFLARE.md §6). Such a value can never prove the
        // challenge was solved: the challenged request already carried it, so its mere
        // presence is not a resolution signal. `undefined` means "baseline not read yet";
        // only a clearance issued from here on (a genuine change) may clear the poller.
        // Without this baseline the first CDP read always looked like a "change" and
        // `runScript()` fired while the user was still solving the challenge, closing
        // the window mid-validation (the reload bug, same root cause).
        // The caller passes the value read at DOMReady (same source as
        // `ReloadStalledCloudFlareChallenge`): `''` means "read fine, no cookie yet" — a
        // clearance appearing later is then a genuine change. `undefined` (the read failed)
        // leaves the baseline unset so the first successful read below establishes it.
        let lastClearance: string | undefined = typeof baseline === 'string' ? NormalizeClearance(baseline) : undefined;
        // Every clearance this poller has read so far: a value which cycles back (several
        // `cf_clearance` cookies scoped to the same URL can alternate between two CDP reads)
        // must be told apart from a genuinely new one, otherwise every round looks like a solve.
        const seenClearances = new Set<string>(lastClearance ? [lastClearance] : []);
        // `age` of the previous round: when it goes down the document was replaced (site-side
        // navigation or self-reload) and not by us — see `cfNav` in the poll trace.
        let lastDocumentAge: number | undefined;
        // Site verdict of the previous round: its transition to `None` accelerates a probe.
        let lastSiteState: string | undefined;
        let navigations = 0;
        // Set by a round which could not probe although an accelerator asked for it: the proof is
        // then taken by the NEXT round, so the click's own reload has time to land. Declared here
        // and not in the round body: a flag which describes the previous round cannot live inside
        // the round it is meant to outlive (it was reset before the next round could read it).
        let deferredProbe = false;
        // Set by a clearance rotation which the site declared conclusive (see
        // `AddConclusiveClearanceRotation`): that rotation IS the click accepted, so exactly one
        // proof is owed, taken on the next round - even while a control is still displayed.
        let conclusiveProofPending = false;
        const MAX_POLL_ATTEMPTS = 40;
        const poll = async () => {
            if (isSettled()) return;
            if (++pollAttempts > MAX_POLL_ATTEMPTS) {
                console.warn("[KUMO] PollForChallengeResolution: max attempts reached for", url);
                return;
            }
            let cleared = false;
            // What the round observed, and which observation holds it back - logged every
            // round. This loop is the only gate between "the user solved the challenge"
            // and the extraction script starting, and it used to be completely silent:
            // a poller that never concluded left Media.Update() hanging until the 300 s
            // task timeout with nothing in the log to explain why (Volume 22, 28 sept.).
            let cfIsChallenge = '-', cfWidget = '-', siteState = '-', clearanceNote = '-', cfFrames = '-', cfDom = '-', cfAge = '-', cfWhy = '-', cfAnnounce = '-', cfNav = '-', cfCdpFrames = '-';
            // Which observation is holding the round back: the content probe is still served the
            // challenge, the interstitial explains the wait, or the probe observed nothing.
            let blockedBy = 'unknown';
            // What the content probe answered this round (`skipped:<why>` when it did not run): it
            // is the judge, so its verdict is the first thing the trace has to show.
            let contentNote = 'skipped';
            // Which observation muted the probe this round: `widget` (a control is displayed),
            // `deferred` (an accelerator asked for the proof, the click's document gets one round)
            // or `grace` (nothing clickable, the document is younger than the grace). Named in the
            // trace, so a silent round is never read as a probe which found nothing.
            let probeHoldback = 'none';
            // Accelerators: a genuinely new clearance, or the site declaring itself done, makes
            // the round probe instead of waiting for the next scheduled one. They never decide.
            let clearanceAccelerated = false;
            let siteAccelerated = false;
            try {
                const cloudflare = await win.ExecuteScript<{ isChallenge: boolean; hasRealWidget: boolean; frames?: string; dom?: string; age?: number; announce?: string; why?: string }>(cloudflareDetectionScript);
                cfIsChallenge = String(cloudflare?.isChallenge);
                cfWidget = String(cloudflare?.hasRealWidget);
                // Inventory of the frames and of the visible challenge-looking elements: it is
                // the only way a widget the probes still miss can identify itself in the console
                // dump (it is what turned `widget=false` on a clickable-checkbox page into a
                // diagnosable fact instead of a bare boolean).
                cfFrames = cloudflare?.frames ? cloudflare.frames : '-';
                cfDom = cloudflare?.dom ? cloudflare.dom : '-';
                cfAge = typeof cloudflare?.age === 'number' ? String(cloudflare.age) : '-';
                // `why` = which marker made `cf=true` (title/body/selector), `announce` = what the
                // page announces about a pending challenge (site flag, Cloudflare options object).
                // Together they separate a real interstitial from a false positive on a page that
                // merely carries leftover challenge markup, and "announced, not rendered yet"
                // from "no challenge at all".
                cfWhy = cloudflare?.why ? cloudflare.why : '-';
                cfAnnounce = cloudflare?.announce ? cloudflare.announce : '-';
                // `age` shrinking means the document restarted underneath us: a self-reload (the
                // site's own navigation, not ours). Counted so a reload loop caused by the site
                // is never mistaken for one of ours.
                const documentAge = typeof cloudflare?.age === 'number' ? cloudflare.age : undefined;
                if (documentAge !== undefined) {
                    if (lastDocumentAge !== undefined && documentAge < lastDocumentAge) navigations++;
                    lastDocumentAge = documentAge;
                }
                cfNav = String(navigations);
                // The DOM inventory (`frames=`) only sees frames reachable from the document:
                // Turnstile can host its widget inside a shadow root, which no querySelector
                // reaches, so a frame present in the tree while `child=0` would prove the probes
                // are blind to a control that may well be clickable on screen (reloading it then
                // resets exactly what the user is about to click). Ask the debugger for the real
                // frame tree instead of trusting the DOM walk alone.
                if (cfIsChallenge === 'true' && cfWidget === 'false') {
                    try {
                        const tree: unknown = await win.SendDebugCommand<JSONElement>('Page.getFrameTree');
                        const urls: string[] = [];
                        const collect = (node: unknown) => {
                            const entry = node as { frame?: { url?: string }; childFrames?: unknown[] };
                            const href = entry?.frame?.url;
                            if (href && href !== 'about:blank' && urls.indexOf(href) === -1) urls.push(href);
                            for (const child of entry?.childFrames ?? []) collect(child);
                        };
                        collect((tree as { frameTree?: unknown } | undefined)?.frameTree);
                        cfCdpFrames = urls.length ? urls.slice(0, 4).map(href => href.slice(0, 70)).join(' | ') : 'none';
                    } catch (error) {
                        cfCdpFrames = 'err:' + (error?.message ?? error);
                    }
                }
                // The site's own detection always runs: it is an accelerator and a trace field,
                // never a judge (see `EvaluateChallengeRound`), so a stale flag can no longer pin
                // the window the way it did when it was part of the resolution condition.
                const antiScraping = await CheckAntiScrapingDetection(win, url);
                siteState = String(FetchRedirection[antiScraping]);
                // A clearance this document did not already hold makes the round probe right away
                // instead of on the next scheduled round. It is an accelerator: the judge is the
                // probe below, because Cloudflare rotates `cf_clearance` DURING the challenge.
                const current = await this.ReadClearance(win, url, 5_000);
                if (current === undefined) {
                    clearanceNote = 'read-failed';
                } else {
                    const firstRead = lastClearance === undefined;
                    const next = NextClearanceState(lastClearance, current, seenClearances);
                    lastClearance = next.baseline;
                    if (firstRead) {
                        // Whatever was already there proves nothing (see `lastClearance`).
                        invocations.push({ name: 'CfClearanceBaseline', info: `baseline established (present=${next.baseline.length > 0})` });
                        clearanceNote = `baseline:${next.baseline.length}`;
                    } else if (next.changed && !next.reappeared) {
                        clearanceAccelerated = true;
                        clearanceNote = 'changed';
                    } else {
                        clearanceNote = next.reappeared ? 'reappeared' : `unchanged:${next.baseline.length}`;
                    }
                }
                // The site declaring itself done is the other accelerator, for the same reason.
                if (antiScraping === FetchRedirection.None && lastSiteState !== undefined && lastSiteState !== 'None') {
                    siteAccelerated = true;
                }
                lastSiteState = siteState;
                // The probe is the judge: it replays the target request through the shared session.
                // A window which left the interstitial is the third accelerator: the session may
                // have just been released, so the proof is worth asking for right now.
                // A probe replays the target request through the shared session, and on the real
                // site EVERY such request while the challenge is displayed started a new challenge
                // instance (a new Ray ID) which superseded the one the user was validating: the
                // validation was then rejected and the reload re-challenged - the reported loop.
                // Measured on the local bench: a probe left 470 ms before the click, creating an
                // extra instance, while the click still belonged to the previous one.
                // The proof is still needed once the window leaves the challenge, and a rotation
                // whose document did not navigate (the site keeps its interstitial) is proved one
                // round later, so the click's own reload is given time to land first.
                const challengeDisplayed = cloudflare?.isChallenge === true;
                // A control is rendered on the interstitial: the user can (still) click it, so the
                // probe is muted. That is a state, not a delay - the click is the only proof path
                // which does not cost the user their validation, and a timed grace cannot cover a
                // pause whose length is the user's. `hasRealWidget` is the same observation which
                // vetoes the stalled-challenge reload, so the two can never disagree.
                const widgetDisplayed = challengeDisplayed && cloudflare?.hasRealWidget === true;
                // A site whose interstitial survives the release (see AddInterstitialRetainedAfterRelease)
                // still needs the proof, so the probe resumes once the click has had its chance: a
                // widget-less challenge document younger than the grace is left alone, an older one
                // is proved. `cfAge` is the trace's text form; the decision reads the numeric value.
                const clickGraceElapsed = typeof cloudflare?.age === 'number' && cloudflare.age > CHALLENGE_PROBE_GRACE;
                // The one observation which may lift that mute: a clearance rotated by this very
                // document on a site which declared such a rotation conclusive
                // (see `AddConclusiveClearanceRotation`). The connector's contract is that this
                // document solved the challenge, and the mute has to give way, otherwise a site
                // which keeps BOTH its interstitial and its control after the click (JapScan: the
                // Turnstile lives in a closed shadow root, so `hasRealWidget` never falls back to
                // false) could never be proved - the round would silence itself until the window's
                // 150 s timeout and the challenge would come back, the reported loop.
                const rotationProvesRelease = clearanceAccelerated && IsClearanceRotationConclusive(url);
                // A displayed control mutes the probe whatever else the round observed: a clearance
                // rotating under a rendered control is the click in progress, not a release to
                // prove. The proof owed by an accepted click is taken one round later, so the
                // click's own reload lands first.
                const probeDue = !challengeDisplayed
                    || !widgetDisplayed && (deferredProbe || clickGraceElapsed)
                    || widgetDisplayed && conclusiveProofPending;
                // The deferred proof survives only while nothing on screen is clickable, otherwise
                // the accelerator would fire it one round after the click it was meant to protect.
                deferredProbe = !probeDue && !widgetDisplayed && (clearanceAccelerated || siteAccelerated);
                // One proof per accepted click: the debt is settled by the round which probed, and a
                // round which could not probe keeps it for the next one.
                conclusiveProofPending = !probeDue && (rotationProvesRelease || conclusiveProofPending);
                probeHoldback = probeDue ? 'none'
                    : widgetDisplayed ? 'widget'
                        : deferredProbe ? 'deferred' : 'grace';
                clearanceAccelerated = false;
                siteAccelerated = false;
                const content: ChallengeContentVerdict = probeDue ? await this.ProbeChallengeContent(url) : 'unknown';
                contentNote = probeDue ? content : 'skipped:' + probeHoldback;
                if (probeDue) {
                    invocations.push({ name: 'ContentProbe', info: `replayed the target request through the shared session: ${content}` });
                }
                const round = EvaluateChallengeRound({
                    isChallenge: cloudflare?.isChallenge === true,
                    content,
                    interstitialRetained: IsInterstitialRetainedAfterRelease(url),
                });
                cleared = round.cleared;
                blockedBy = round.blockedBy;
            } catch (error) {
                clearanceNote = `error:${error?.message ?? error}`;
                blockedBy = 'error';
                if (error?.message?.includes("Failed to find window") || pollAttempts > 5) {
                    console.warn("[KUMO] PollForChallengeResolution: stopping poller for", url, error?.message);
                    return;
                }
            } finally {
                // `cf`/`widget` = Cloudflare's own detection, `site` = the connector's
                // (None/Automatic/Interactive), `clr` = what the clearance accelerator saw
                // (`reappeared` = a value cycling back between reads, churn rather than a
                // solve), `proof` = the content probe's verdict (`skipped:widget|deferred|grace`
                // when this round did not probe, naming what muted it), `cleared` = whether the
                // extraction script was started.
                // `frames`/`age` = what the widget probe saw in the challenge document (child
                // frames + their sources, milliseconds since the load); `cdpFrames` = the same
                // question asked to the debugger, which reaches frames no DOM query can see;
                // `why` = the marker which
                // made `cf=true`, `announce` = the pending-challenge flags the page declares, `nav`
                // = how often the document restarted on its own so far; `dom` joins only while
                // no widget is found, and lists the challenge-looking elements — hidden ones are
                // marked, that dump is what identifies the markup hosting the real control.
                const diagnostic = cfIsChallenge === 'true'
                    ? ` frames=${cfFrames} age=${cfAge} nav=${cfNav} why=${cfWhy} announce=${cfAnnounce}${cfWidget === 'false' ? ` dom=${cfDom}` : ''}${cfWidget === 'false' && cfCdpFrames !== '-' ? ` cdpFrames=${cfCdpFrames}` : ''}`
                    : '';
                console.warn(`[KUMO] poll#${pollAttempts} cf=${cfIsChallenge} widget=${cfWidget}${diagnostic} site=${siteState} clr=${clearanceNote} proof=${contentNote} cleared=${cleared} blocked=${blockedBy}`);
            }
            if (cleared) {
                // The round is over: name the evidence in the same line as the decision, so the
                // log shows what released the request without cross-reading the poll rounds.
                console.warn(`[KUMO] poll#${pollAttempts} resolved: clr=${clearanceNote} proof=${contentNote} site=${siteState} blocked=none, running the extraction for`, url);
                invocations.push({ name: "ChallengeResolved", info: "Interactive challenge cleared, running extraction script" });
                // A clean proof does not mean this window shows the target: a managed challenge
                // which never replaces its document leaves the window on the interstitial for good
                // (the site declared it). Running the extraction here would read that interstitial
                // and hand the caller an empty page - the reader shows nothing and the user starts
                // over, which is the "I validate, it comes back" loop. Ask the window for the
                // document it can now serve instead: the reload navigates to the target, and its
                // `DOMReady` runs the script on that document (see `releaseNavigation` above).
                if (cfIsChallenge === 'true' && !releaseNavigation.used) {
                    releaseNavigation.used = true;
                    invocations.push({ name: 'ChallengeReleasedNavigation', info: 'window still on the interstitial, loading the target document' });
                    console.warn(`[KUMO] poll#${pollAttempts} released: the window still displays the interstitial, loading the target document for`, url);
                    try {
                        await win.ExecuteScript('window.location.reload()');
                        return;
                    } catch (error) {
                        releaseNavigation.used = false;
                        console.warn('[KUMO] challenge released navigation failed, running the extraction on the current document for', url, error?.message ?? error);
                    }
                }
                try {
                    await runScript();
                } catch (error) {
                    console.warn('[KUMO] challenge resolution script failed:', error);
                }
                return;
            }
            if (isSettled()) return;
            pollerId = await SetTimeout(poll, BackoffDelay(pollAttempts, 2000, 10_000));
        };
        pollerId = await SetTimeout(poll, 4000);
    }

    private async FetchWindowPreloadScriptUpstream<T extends void | JSONElement>(request: Request, preload: string, script: string, delay = 0, timeout = 60_000, accessGuard?: { script: string; errorMessage: string }): Promise<T> {
        const invocations: {
            name: string;
            info: string;
        }[] = [];

        const win = CreateRemoteBrowserWindow();
        let destroyed = false;

        const destroy = async (reason = 'unspecified') => {
            if (destroyed) return;
            destroyed = true;
            // See the fork variant: the reason tells which path closed the window, which the
            // `Failed to find window with id N` of a poller can never do by itself.
            console.warn(`[KUMO] FetchWindow: closing window (${reason}) for`, request?.url);
            try {
                if (this.featureFlags.VerboseFetchWindow.Value) {
                    console.log('FetchWindow()::invocations', invocations);
                } else {
                    await win.Close();
                }
            } catch (error) {
                console.warn(error);
            }
        };

        return new Promise<T>(async (resolve, reject) => {
            let cancellation = await SetTimeout(async () => {
                await destroy('fetch timeout');
                reject(new Exception(R.FetchProvider_FetchWindow_TimeoutError));
            }, timeout);

            win.DOMReady.Subscribe(async () => {
                invocations.push({ name: 'DOMReady', info: `Window: ${win}` });
                if(accessGuard) {
                    try {
                        if(await win.ExecuteScript<boolean>(accessGuard.script)) {
                            ClearTimeout(cancellation);
                            await destroy('access guard rejected page');
                            reject(new Error(accessGuard.errorMessage));
                            return;
                        }
                    } catch(error) {
                        console.warn('[KUMO] FetchWindow: access guard probe failed, continuing:', error?.message ?? error);
                    }
                }
                try {
                    const redirect = await CheckAntiScrapingDetection(win, request.url);
                    invocations.push({ name: 'performRedirectionOrFinalize()', info: `Mode: ${FetchRedirection[ redirect ]}` });
                    switch (redirect) {
                        case FetchRedirection.Interactive:
                            ClearTimeout(cancellation);
                            cancellation = await SetTimeout(async () => {
                                await destroy('interactive timeout (150s)');
                                reject(new Exception(R.FetchProvider_FetchWindow_TimeoutError));
                            }, 150_000);
                            await win.Show();
                            break;
                        case FetchRedirection.Automatic:
                            break;
                        default:
                            ClearTimeout(cancellation);
                            await Delay(delay);
                            const result = await win.ExecuteScript<T>(script);
                            await destroy('script settled');
                            resolve(result);
                    }
                } catch (error) {
                    ClearTimeout(await cancellation);
                    await destroy(`classification failed: ${error?.message ?? error}`);
                    reject(error);
                }
            });

            invocations.push({ name: 'Open', info: `Request URL: ${request.url}` });
            try {
                await win.Open(request, this.featureFlags.VerboseFetchWindow.Value, preload);
            } catch (error) {
                await destroy(`open failed: ${error?.message ?? error}`);
                ClearTimeout(cancellation);
                reject(error);
            }
        });
    }

    /**
     * Open the given {@link request} in a new browser window and inject the given {@link script}.
     * @param request - ...
     * @param script - The JavaScript or function that will be evaluated within the browser window
     * @param delay - The time [ms] to wait after the window was fully loaded and before the {@link script} will be injected
     * @param timeout - The maximum time [ms] to wait for the result before a timeout error is thrown (excluding the {@link delay})
     */
    public async FetchWindowScript<T extends void | JSONElement>(request: Request, script: string, delay?: number, timeout?: number, show = false): Promise<T> {
        return this.FetchWindowPreloadScript<T>(request, ``, script, delay, timeout, show);
    }

    /**
     * Open the given {@link request} in a new browser window and inject the given {@link script}.
     * @param request - ...
     * @param preload - The JavaScript or function that will be evaluated within the browser window before page is loaded
     * @param script - The JavaScript or function that will be evaluated within the browser window
     * @param delay - The time [ms] to wait after the window was fully loaded and before the {@link script} will be injected
     * @param timeout - The maximum time [ms] to wait for the result before a timeout error is thrown (excluding the {@link delay})
     */
    public async FetchWindowPreloadScript<T extends void | JSONElement>(request: Request, preload: string, script: string, delay = 0, timeout = 60_000, show = false, accessGuard?: { script: string; errorMessage: string }): Promise<T> {
        if (!ShouldUseForkChallengeHandling(request.url)) {
            return this.FetchWindowPreloadScriptUpstream(request, preload, script, delay, timeout, accessGuard);
        }

        const invocations: {
            name: string;
            info: string;
        }[] = [];

        const win = CreateRemoteBrowserWindow();
        let destroyed = false;
        /** Injection attempts of the script: only the latest one may settle the request. */
        let scriptAttempts = 0;
        /** `true` while an attempt is waiting inside `ExecuteScript`. */
        let scriptInFlight = false;
        /** Set when a main-frame navigation tore down the document an attempt was running in. */
        let redispatchOnNextDomReady = false;
        /**
         * Set while this window is being navigated to the target after the challenge was resolved
         * on the content proof: the next `DOMReady` runs the script on that document instead of on
         * the interstitial it was still displaying (see `PollForChallengeResolution`).
         */
        const releaseNavigation = { used: false };

        win.BeforeWindowNavigate.Subscribe(async uri => {
            invocations.push({ name: 'BeforeNavigate', info: `URL: ${uri.href}` });
            if (scriptInFlight) {
                // A navigation destroys the execution context the script is running in: its
                // `ExecuteScript` then never settles and the caller hangs until its budget
                // expires (observed in the field, where the site navigates a few seconds after
                // the clearance is issued — right in the middle of the page extraction).
                // Remember it so the next DOMReady can dispatch the script again on the
                // document which replaces this one.
                redispatchOnNextDomReady = true;
                console.warn(`[KUMO] runScript: main frame navigated to ${uri.href} while attempt=${scriptAttempts} was pending`);
            }
            return null;
        });

        const stopPollers: (() => void)[] = [];
        // The reload budget belongs to the site's own opt-in (`AddStalledChallengeReload`): a
        // site whose managed challenge loops on every reload declares a smaller one, so the
        // platform never has to recognise a hostname to protect it.
        const reloadBudget = {
            remaining: StalledChallengeReloadBudget(request.url),
            lastReloadedClearance: '',
            reloadInFlight: false,
        };
        // `cf_clearance` value that was already present when the current document became
        // ready (re-baselined on every navigation in the DOMReady handler below).
        // Reloading with an UNCHANGED cookie can never unblock anything — the request that
        // produced the challenge already carried it, so Cloudflare just re-serves the same
        // page — but the reload RESETS an in-progress Turnstile, which is exactly the
        // visible "flash loop" reported in the field (and it silently voids a validation
        // the user is about to complete by hand). Only a clearance issued by the CURRENT
        // document (the real "solved but never redirected" stall) may trigger a reload ONCE
        // A CONTROL HAS BEEN SEEN; when nothing was ever rendered there is no Turnstile to
        // reset and the age gate alone decides (see PlanStalledChallengeReload).
        let clearanceBaseline: string | undefined;

        const destroy = async (reason = 'unspecified') => {
            if (destroyed) return;
            destroyed = true;
            // Which path closed the window: `Failed to find window with id N` in the poller
            // trace says the window vanished, never why. A fetch timeout, a settled script
            // (extraction done) and a crash are three completely different stories for the
            // caller, and the console was silent about all of them.
            console.warn(`[KUMO] FetchWindow: closing window (${reason}) for`, request?.url);
            try {
                for (const stop of stopPollers) {
                    stop();
                }
                stopPollers.length = 0;
                if (this.featureFlags.VerboseFetchWindow.Value) {
                    console.log('FetchWindow()::invocations', invocations);
                } else {
                    await win.Close().catch(() => {});
                }
            } catch (error) {
                console.warn(error);
            }
        };

        return new Promise<T>(async (resolve, reject) => {
            let settled = false;

            let cancellation = await SetTimeout(async () => {
                settled = true;
                await destroy('fetch timeout');
                reject(new Exception(R.FetchProvider_FetchWindow_TimeoutError));
            }, timeout);

            const runScript = async () => {
                if (settled) return;
                settled = true;
                const attempt = ++scriptAttempts;
                scriptInFlight = true;
                const startedAt = Date.now();
                // Announce the injection: when a reader timeout leaves no connector trace line behind,
                // this tells whether the extraction script was ever executed or never reached.
                console.warn(`[KUMO] runScript: executing attempt=${attempt} for`, request?.url);
                try {
                    // Some readers only paint their pages once the window is
                    // actually visible (IntersectionObserver/lazy loaders pause in a hidden
                    // window). Show the window before running the extraction script.
                    if (show) {
                        await win.Show();
                        await Delay(1500);
                    }
                    await Delay(delay);
                    console.warn(`[KUMO] runScript: inject attempt=${attempt} after ${Date.now() - startedAt}ms for`, request?.url);
                    const result = await win.ExecuteScript<T>(script);
                    if (attempt !== scriptAttempts) {
                        // A newer attempt took over after a navigation: this result belongs to a
                        // document which no longer exists and must not settle the request.
                        console.warn(`[KUMO] runScript: attempt=${attempt} superseded, discarding its result for`, request?.url);
                        return;
                    }
                    scriptInFlight = false;
                    console.warn(`[KUMO] runScript: returned attempt=${attempt} after ${Date.now() - startedAt}ms for`, request?.url);
                    ClearTimeout(cancellation);
                    await destroy(`script settled attempt=${attempt}`);
                    resolve(result);
                } catch (error) {
                    if (attempt !== scriptAttempts) {
                        console.warn(`[KUMO] runScript: attempt=${attempt} superseded, discarding its failure for`, request?.url);
                        return;
                    }
                    scriptInFlight = false;
                    if (redispatchOnNextDomReady) {
                        // The navigation killed the script's context mid-flight (Electron settles
                        // the pending `ExecuteScript` either never or with a frame-disposed error).
                        // Keep the request pending: the next DOMReady re-dispatches the script on
                        // the document which replaces this one, instead of failing a chapter whose
                        // new document is already loading.
                        console.warn(`[KUMO] runScript: attempt=${attempt} interrupted by navigation, waiting for the new document for`, request?.url, error?.message || error);
                        return;
                    }
                    ClearTimeout(cancellation);
                    await destroy(`script failed attempt=${attempt}: ${error?.message ?? error}`);
                    if (error?.message?.includes("Failed to find window")) {
                        console.warn("[KUMO] runScript: window already destroyed, resolving empty for", request?.url);
                        resolve(undefined as T);
                    } else {
                        console.warn("[KUMO] runScript error:", request?.url, error?.message || error);
                        reject(error);
                    }
                }
            };

            win.DOMReady.Subscribe(async () => {
                invocations.push({ name: 'DOMReady', info: `Window: ${win}` });
                // A navigation creates a new DOMReady while the previous challenge poller may
                // still be waiting. Keep only the poller for the current document; otherwise
                // several reload timers race and make the window appear to loop forever.
                for (const stop of stopPollers) {
                    stop();
                }
                stopPollers.length = 0;

                // The document was replaced while an injection was pending (flagged by the
                // `BeforeWindowNavigate` subscription above): the old attempt runs in a context
                // which no longer exists and its `ExecuteScript` may hang forever. Unlock the
                // flow below — challenge detection, grace re-check, `runScript` — so the script
                // is dispatched again on the document which has just loaded, instead of waiting
                // for a result that can never arrive.
                if (redispatchOnNextDomReady) {
                    redispatchOnNextDomReady = false;
                    scriptInFlight = false;
                    settled = false;
                    invocations.push({ name: 'ScriptRecovery', info: `Document replaced while attempt=${scriptAttempts} was pending, re-dispatching` });
                    console.warn(`[KUMO] runScript: document replaced while attempt=${scriptAttempts} was pending, re-dispatching for`, request?.url);
                }

                // The challenge was resolved on the content proof while this window still
                // displayed the interstitial, and `PollForChallengeResolution` navigated it to the
                // target: the document which just loaded is the page the proof saw, so the
                // extraction runs here instead of on a document which holds no content.
                if (releaseNavigation.used) {
                    releaseNavigation.used = false;
                    invocations.push({ name: 'ChallengeReleasedNavigation', info: 'target document loaded, running the script on it' });
                    console.warn('[KUMO] runScript: target document loaded after the challenge release, running the script for', request?.url);
                    await runScript();
                    return;
                }

                // Site access refusals must be surfaced before challenge handling or extraction;
                // otherwise a document which closes/replaces its initial frame looks like a fetch timeout.
                if (accessGuard) {
                    try {
                        if (await win.ExecuteScript<boolean>(accessGuard.script)) {
                            settled = true;
                            ClearTimeout(cancellation);
                            await destroy('access guard rejected page');
                            reject(new Error(accessGuard.errorMessage));
                            return;
                        }
                    } catch (error) {
                        // A transient document replacement can interrupt this read-only probe.
                        // Do not turn that race into a false site-access denial; normal challenge
                        // detection and the extraction flow still get their chance to run.
                        console.warn('[KUMO] access guard probe failed, continuing:', error?.message ?? error);
                    }
                }

                // Re-baseline the clearance for the document that just loaded (before any
                // challenge detection delay), so only a clearance issued from here on can
                // authorize a reload — see `clearanceBaseline`.
                clearanceBaseline = await this.ReadClearance(win, request.url);

                let redirect: FetchRedirection;

                // Only wait for managed-challenge auto-resolution on sites that opt into stalled-challenge
                // reload. Other sites do not pay this latency penalty.
                if (ShouldReloadStalledChallenge(request.url)) {
                    await Delay(2500);
                }

                // The challenge may auto-resolve (and thus navigate) right around the grace delay, which
                // tears down the execution context and makes `ExecuteScript` fail. Poll the read-only
                // Cloudflare check until the page settles instead of giving up on the first navigation race.
                // Injected as a literal: the script below runs inside the page, where the site
                // declarations are not available. Only a site which declared a closed-shadow-root
                // widget has its resource timeline counted (see HasRenderedChallengeControl).
                const countsClosedShadowRootWidget = HasClosedShadowRootWidget(request.url);
                const cloudflareDetectionScript = `
                    (() => {
                        const title = (document.title || '').toLowerCase();
                        const body = (document.body?.innerText || '').toLowerCase();
                        // Cloudflare serves the interstitial localized (FR here): normalize the
                        // accents so the French markers match like 'just a moment' does.
                        const plain = body.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '');
                        const titleHit = title.includes('just a moment') || title.includes('un instant');
                        const bodyHit = body.includes('checking your browser')
                            || body.includes('verify you are human')
                            || body.includes('attention required')
                            || body.includes('cf-chl-')
                            || plain.includes('verifiez que vous etes humain')
                            || plain.includes('verification de securite en cours');
                        // Which structural selector matched, if any: the trace has to tell a real
                        // interstitial from a page still carrying a leftover, hidden container.
                        const selectorHit = '${ChallengePageSelectors}'.split(',').map(part => part.trim()).find(part => {
                            try {
                                return !!document.querySelector(part);
                            } catch (error) {
                                return false;
                            }
                        }) || '';
                        const isChallenge = titleHit || bodyHit || !!selectorHit;
                        const why = [ titleHit && 'title', bodyHit && 'body', selectorHit && 'sel:' + selectorHit ].filter(Boolean).join('+');
                        // Same probe as the stalled-reload check: wherever the page renders the
                        // clickable control (nested frame, shadow root, plain checkbox), a visible
                        // one means the user can solve it — never reload it, and keep the window
                        // interactive instead of treating it as an auto-resolving challenge.
                        const probe = isChallenge ? ${CHALLENGE_WIDGET_PROBE} : { widget: false, turnstileFrame: 0, frames: '', dom: '', age: 0, announce: '' };
                        // A closed shadow root hides the Turnstile frame from every DOM query on this
                        // site, so the frame recorded in the resource timeline is the proof that a
                        // control is mounted - and that the window must stay interactive.
                        const countedFrame = ${countsClosedShadowRootWidget ? 'probe.turnstileFrame' : '0'};
                        const hasRealWidget = probe.widget || countedFrame > 0 || !!document.querySelector('${ChallengeWidgetSelectors}');
                        return { isChallenge, hasRealWidget, frames: probe.frames, dom: probe.dom, age: probe.age, announce: probe.announce, why };
                    })()
                `;

                let cloudflare: { isChallenge: boolean; hasRealWidget: boolean; frames?: string; dom?: string; age?: number; announce?: string; why?: string } | undefined;
                // The grace delay above protects Cloudflare's proof phase. Do not keep
                // probing for 20 seconds after it: a fork-handled reader needs its visible window
                // before the caller's listing timeout expires. Retry transient navigation
                // races with exponential backoff instead of a fixed delay.
                for (let attempt = 0; attempt < 4 && cloudflare === undefined; attempt++) {
                    try {
                        cloudflare = await win.ExecuteScript<{ isChallenge: boolean; hasRealWidget: boolean; frames?: string; dom?: string; age?: number; announce?: string; why?: string }>(cloudflareDetectionScript);
                    } catch {
                        if (attempt < 3) await Delay(BackoffDelay(attempt, 500, 2_000));
                    }
                }

                // Site-specific anti-scraping detections are authoritative: they know the challenge
                // mechanics of their own site (e.g. a Turnstile living in a subframe and never
                // showing a widget in the parent DOM, an in-page overlay puzzle, a reCAPTCHA
                // form). Run them BEFORE the generic DOM heuristic, otherwise a subframe
                // challenge would be misclassified as Automatic and the interactive window (which is
                // what actually issues the session cookie) would never open.
                try {
                    redirect = await CheckAntiScrapingDetection(win, request.url);
                } catch (error) {
                    // The obfuscated anti-scraping detections can throw on pages whose DOM they do
                    // not expect (e.g. `removeChild` on a node missing after the reader hydrates).
                    // A failing detection must not block scraping: treat it as "no challenge".
                    console.warn('CheckAntiScrapingDetection failed, assuming no challenge:', error);
                    redirect = FetchRedirection.None;
                }

                // No site-specific detection fired: fall back to the generic Cloudflare DOM heuristic
                // so challenges on sites without a custom detection (MangaFire, Comix, …) still
                // auto-resolve in the background without flashing a window.
                if (redirect === FetchRedirection.None && cloudflare?.isChallenge) {
                    redirect = cloudflare.hasRealWidget ? FetchRedirection.Interactive : FetchRedirection.Automatic;
                    invocations.push({ name: 'CloudflareDetected', info: cloudflare.hasRealWidget ? 'Interactive (real widget)' : 'Automatic (managed, wait for auto-resolve)' });
                }

                console.warn("[KUMO] redirect:", FetchRedirection[redirect], "url:", request?.url);
                invocations.push({ name: 'performRedirectionOrFinalize()', info: `Mode: ${FetchRedirection[ redirect ]}` });

                // Start poller only for sites that opted into the stalled-challenge reload
                // (reloading other sites' challenges — e.g. MangaFire's custom WAF — loops forever)
                const stalledReloadEnabled = ShouldReloadStalledChallenge(request.url);
                if (stalledReloadEnabled && reloadBudget.remaining > 0) {
                    stopPollers.push(await this.ReloadStalledCloudFlareChallenge(win, request.url, reloadBudget, invocations, clearanceBaseline));
                }

                const enterInteractive = async () => {
                    // NOTE: Allow the user to solve the captcha within 2.5 minutes before rejecting the request with an error
                    ClearTimeout(cancellation);
                    cancellation = await SetTimeout(() => {
                        if (!settled) {
                            settled = true;
                            void destroy('interactive timeout (150s)');
                            reject(new Exception(R.FetchProvider_FetchWindow_TimeoutError));
                        }
                    }, 150_000);
                    await win.Show();
                    // In-place challenges (e.g. a site's own overlay puzzle) resolve without
                    // a navigation, so DOMReady never fires again and the extraction script would
                    // never run. Poll until the challenge clears, then run the script on the
                    // now-usable reader page.
                    this.PollForChallengeResolution(win, request.url, cloudflareDetectionScript, runScript, () => settled, stopPollers, invocations, releaseNavigation, clearanceBaseline);
                };

                const enterAutomatic = () => {
                    // A managed Cloudflare challenge can require a VISIBLE window to issue its
                    // clearance (the cookie is only handed out while the window is shown). Fork-
                    // handled sites therefore all show the window before polling — the behaviour
                    // restored by `1bb8d2fc1`, which the `enterAutomatic` refactor of `1dfea5555`
                    // had lost (its comment scoped visibility to the stalled-reload opt-in only,
                    // leaving the window backgrounded: the challenge then never resolves →
                    // timeout → the caller retries → new window → visible loop).
                    if (ShouldUseForkChallengeHandling(request.url)) {
                        void win.Show().then(() => this.PollForChallengeResolution(
                            win,
                            request.url,
                            cloudflareDetectionScript,
                            runScript,
                            () => settled,
                            stopPollers,
                            invocations,
                            releaseNavigation,
                            clearanceBaseline,
                        ));
                    }
                };

                switch (redirect) {
                    case FetchRedirection.Interactive:
                        await enterInteractive();
                        break;
                    case FetchRedirection.Automatic:
                        enterAutomatic();
                        break;
                    default:
                        // Site-specific challenges may be rendered asynchronously, AFTER the
                        // DOMReady that triggered this classification: the site's own anti-bot
                        // decides via an AJAX call (a few seconds after the page loaded) whether
                        // its overlay puzzle is required — typically on the SECOND reader
                        // request in a row (e.g. downloading one volume and immediately asking
                        // for the next one). A single detection at DOMReady therefore reports
                        // `None` too early and the extraction starts on a page that is about to
                        // be locked by the puzzle, silently yielding an incomplete page list.
                        // For visible fetches on fork-handled sites (the reader extraction),
                        // show the window and re-run the site detection for a short grace
                        // period; upgrade to the Interactive/Automatic handling as soon as the
                        // puzzle shows up during that window.
                        if (ShouldUseForkChallengeHandling(request.url) && show && !settled) {
                            const grace = 16_000;
                            const step = 2_000;
                            await win.Show();
                            invocations.push({ name: 'AsyncChallengeGrace', info: `Re-polling site detection for ${grace / 1000}s` });
                            let upgraded = FetchRedirection.None;
                            for (let waited = 0; waited < grace && !settled; waited += step) {
                                await Delay(step);
                                if (settled) break;
                                try {
                                    upgraded = await CheckAntiScrapingDetection(win, request.url);
                                } catch {
                                    // Transient navigation race: keep polling
                                    upgraded = FetchRedirection.None;
                                }
                                if (upgraded !== FetchRedirection.None) break;
                            }
                            if (upgraded !== FetchRedirection.None) {
                                console.warn("[KUMO] redirect (grace re-check):", FetchRedirection[upgraded], "url:", request?.url);
                                invocations.push({ name: 'AsyncChallengeDetected', info: `Mode: ${FetchRedirection[ upgraded ]}` });
                            }
                            if (upgraded === FetchRedirection.Interactive) {
                                await enterInteractive();
                                break;
                            }
                            if (upgraded === FetchRedirection.Automatic) {
                                enterAutomatic();
                                break;
                            }
                        }
                        await runScript();
                }
            });

            invocations.push({ name: 'Open', info: `Request URL: ${request.url}` });
            try {
                await win.Open(request, this.featureFlags.VerboseFetchWindow.Value, preload);
            } catch (error) {
                await destroy(`open failed: ${error?.message ?? error}`);
                settled = true;
                ClearTimeout(cancellation);
                reject(error);
            }
        });
    }
}
