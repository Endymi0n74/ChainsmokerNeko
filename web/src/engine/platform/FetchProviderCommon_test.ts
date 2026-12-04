import { vi, describe, expect, it, beforeEach, afterEach, type MockInstance } from 'vitest';
import {
    MIN_CLEARANCE_LENGTH, NextClearanceState, NormalizeClearance, FetchProvider,
    IsCloudFlareChallengeError, IsCloudFlareChallengePage, CHALLENGE_REPLAY_ATTEMPTS,
    CHALLENGE_WIDGET_PROBE, CHALLENGE_WIDGET_RENDER_GRACE, CHALLENGE_PROBE_GRACE,
    PlanStalledChallengeReload, HasRenderedChallengeControl,
    EvaluateChallengeRound, type ChallengeContentVerdict,
} from './FetchProviderCommon';
import { AddForkChallengeHandling, AddInterstitialRetainedAfterRelease, IsClearanceRotationConclusive } from './ChallengeReload';
import { Exception } from '../Error';
import { EngineResourceKey as R, LocaleID } from '../../i18n/ILocale';
import { Key } from '../SettingsGlobal';
import type { Choice, ISettings, SettingsManager } from '../SettingsManager';
import type { HakuNeko } from '../HakuNeko';
import type * as AntiScrapingDetectionModule from './AntiScrapingDetection';
import type { FeatureFlags } from '../FeatureFlags';

// Mocking globals: the localized `Exception.message` resolves through `GetLocale()`.
{
    const mockChoice = { Value: LocaleID.Locale_enUS } as unknown as Choice;
    const mockSettings = { Get: vi.fn(key => key === Key.Language ? mockChoice : undefined) } as unknown as ISettings;
    const mockSettingsManager = { OpenScope: vi.fn(() => mockSettings) } as unknown as SettingsManager;

    globalThis.HakuNeko = Object.assign(globalThis.HakuNeko ?? {}, {
        SettingsManager: mockSettingsManager
    }) as unknown as HakuNeko;
}

/** Receives the window double handed out to the fetch flow by the mocked factory below. */
const harness = vi.hoisted(() => ({ window: undefined as unknown, antiScraping: 'None' as 'None' | 'Interactive' | 'Automatic' }));

vi.mock('./RemoteBrowserWindow', () => ({
    CreateRemoteBrowserWindow: () => harness.window,
}));

vi.mock('./AntiScrapingDetection', async importOriginal => {
    const original = await importOriginal<typeof AntiScrapingDetectionModule>();
    return {
        ...original,
        // The site's own anti-scraping verdict is driven per test through `harness`, so the
        // poller can be exercised with a site which keeps asking for something after Cloudflare.
        CheckAntiScrapingDetection: async () => harness.antiScraping === 'Interactive'
            ? original.FetchRedirection.Interactive
            : harness.antiScraping === 'Automatic' ? original.FetchRedirection.Automatic : original.FetchRedirection.None,
    };
});

/** Marker used to tell the script under test apart from the challenge detection probes. */
const SCRIPT_MARKER = '/*EXTRACT*/';

// The flow under test only enters its fork path (challenge handling + script dispatch) for
// sites which registered that handling. Register the test host the same way `JapScan.ts` does.
AddForkChallengeHandling(/^https:\/\/(?:www\.)?japscan\./);

// Mirror the connector declaration (see `JapScan.ts`): a clean content proof resolves this site
// even while its interstitial is still displayed in the window.
AddInterstitialRetainedAfterRelease(/^https:\/\/(?:www\.)?japscan\./);

/** A realistic Cloudflare clearance (always well above the truncation guard). */
const PERSISTED = `persisted-${'a'.repeat(MIN_CLEARANCE_LENGTH)}`;
const FRESH = `fresh-${'b'.repeat(MIN_CLEARANCE_LENGTH)}`;

describe('NormalizeClearance', () => {
    it('Should keep a full-length clearance as is', () => {
        expect(NormalizeClearance(PERSISTED)).toBe(PERSISTED);
    });

    it('Should reject absent, empty and truncated clearances', () => {
        expect(NormalizeClearance(undefined)).toBe('');
        expect(NormalizeClearance('')).toBe('');
        expect(NormalizeClearance('a'.repeat(MIN_CLEARANCE_LENGTH - 1))).toBe('');
    });
});

describe('NextClearanceState', () => {
    it('Should establish the baseline on the first successful read without reporting a change', () => {
        // Regression guard: with `lastClearance = ''` a persisted cookie looked like a
        // "change" on the very first CDP read, so `runScript()` fired while the user was
        // still solving the challenge and the window was destroyed mid-validation.
        const state = NextClearanceState(undefined, PERSISTED);
        expect(state.baseline).toBe(PERSISTED);
        expect(state.changed).toBe(false);
    });

    it('Should not treat an already-present clearance as proof the challenge was solved', () => {
        const baseline = NextClearanceState(undefined, PERSISTED).baseline;
        const same = NextClearanceState(baseline, PERSISTED);
        expect(same.baseline).toBe(PERSISTED);
        expect(same.changed).toBe(false);
    });

    it('Should report a genuinely new clearance as a resolution', () => {
        const baseline = NextClearanceState(undefined, PERSISTED).baseline;
        const renewed = NextClearanceState(baseline, FRESH);
        expect(renewed.baseline).toBe(FRESH);
        expect(renewed.changed).toBe(true);
    });

    it('Should treat a clearance appearing after a cookie-less baseline as a resolution', () => {
        const baseline = NextClearanceState(undefined, '').baseline;
        expect(baseline).toBe('');
        const issued = NextClearanceState(baseline, FRESH);
        expect(issued.changed).toBe(true);
    });

    it('Should keep the baseline and report no change when the read itself failed', () => {
        const baseline = NextClearanceState(undefined, PERSISTED).baseline;
        const failed = NextClearanceState(baseline, undefined);
        expect(failed.baseline).toBe(PERSISTED);
        expect(failed.changed).toBe(false);
    });

    it('Should ignore a truncated clearance so it can neither clear nor replace the baseline', () => {
        const baseline = NextClearanceState(undefined, PERSISTED).baseline;
        const truncated = NextClearanceState(baseline, 'short');
        expect(truncated.baseline).toBe(PERSISTED);
        expect(truncated.changed).toBe(false);
    });

    it('Should ignore a disappearing clearance instead of reading it as a resolution', () => {
        const baseline = NextClearanceState(undefined, PERSISTED).baseline;
        const removed = NextClearanceState(baseline, '');
        expect(removed.baseline).toBe(PERSISTED);
        expect(removed.changed).toBe(false);
    });

    it('Should report a clearance cycling back to an already-read value as churn', () => {
        // Two cf_clearance cookies scoped to the same URL alternate between two CDP reads: the
        // value differs from the baseline every time, so without a memory of what was read the
        // poller reported a solve on every round and the hold never reached its deadline.
        const seen = new Set<string>();
        const baseline = NextClearanceState(undefined, PERSISTED, seen).baseline;
        const renewed = NextClearanceState(baseline, FRESH, seen);
        expect(renewed.changed).toBe(true);
        expect(renewed.reappeared).toBe(false);
        const back = NextClearanceState(renewed.baseline, PERSISTED, seen);
        expect(back.changed).toBe(true);
        expect(back.reappeared).toBe(true);
        expect(back.baseline).toBe(PERSISTED);
        // Without the memory the same read stays a plain change: the third argument is opt-in.
        expect(NextClearanceState(baseline, FRESH).reappeared).toBe(false);
    });
});

describe('IsCloudFlareChallengePage', () => {

    it('Should detect the structural markers of a Cloudflare challenge page', () => {
        expect(IsCloudFlareChallengePage('<script src="/cdn-cgi/challenge-platform/h/b/orchestrate/chl_page/v1"></script>')).toBe(true);
        expect(IsCloudFlareChallengePage('<form id="challenge-form" method="POST"></form>')).toBe(true);
        expect(IsCloudFlareChallengePage('<iframe src="https://challenges.cloudflare.com/turnstile/v1/anchor"></iframe>')).toBe(true);
        expect(IsCloudFlareChallengePage('<div id="cf-chl-widget-abc"></div>')).toBe(true);
    });

    it('Should not match ordinary pages that merely use similar words', () => {
        expect(IsCloudFlareChallengePage('<h1>Un instant, le manga arrive</h1><p>Just a moment of reading before the release…</p>')).toBe(false);
        expect(IsCloudFlareChallengePage('<html><body><h1>Regular content</h1></body></html>')).toBe(false);
    });
});

describe('IsCloudFlareChallengeError', () => {

    it('Should accept the exceptions raised for challenge headers and 403 responses', () => {
        expect(IsCloudFlareChallengeError(new Exception(R.FetchProvider_Fetch_CloudFlareChallenge, 'https://www.japscan.lol/'))).toBe(true);
        expect(IsCloudFlareChallengeError(new Exception(R.FetchProvider_Fetch_Forbidden, 'https://www.japscan.lol/'))).toBe(true);
    });

    it('Should reject unrelated errors', () => {
        expect(IsCloudFlareChallengeError(new Exception(R.FetchProvider_Fetch_VercelChallenge, 'https://example.com/'))).toBe(false);
        expect(IsCloudFlareChallengeError(new Error('boom'))).toBe(false);
        expect(IsCloudFlareChallengeError(undefined)).toBe(false);
    });
});

describe('PlanStalledChallengeReload', () => {

    const CHALLENGED = { isChallenge: true, hasRealWidget: false, widgetEverSeen: false, age: CHALLENGE_WIDGET_RENDER_GRACE, freshClearance: false, remaining: 3 };

    it('Should reload a challenge which never rendered a control once the grace elapsed', () => {
        // JapScan: the interstitial keeps its site skeleton, Turnstile never mounts its iframe,
        // and cf_clearance oscillates between two cookie values, so the previous
        // "fresh cf_clearance" gate matched only about half of the checks and the reload never
        // fired (trace `nav=0` on a 19990 ms old challenge document).
        expect(PlanStalledChallengeReload(CHALLENGED)).toBe('reload');
    });

    it('Should defer the reload while the document is younger than the render grace', () => {
        expect(PlanStalledChallengeReload({ ...CHALLENGED, age: CHALLENGE_WIDGET_RENDER_GRACE - 1 })).toBe('defer');
    });

    it('Should defer the reload while the document age is unknown', () => {
        expect(PlanStalledChallengeReload({ ...CHALLENGED, age: undefined })).toBe('defer');
    });

    it('Should wait when a control was rendered without a fresh clearance', () => {
        // A rendered widget means the user may be interacting with it: only the documented
        // "fresh clearance, same document" stall may restart that page.
        expect(PlanStalledChallengeReload({ ...CHALLENGED, widgetEverSeen: true })).toBe('wait');
    });

    it('Should reload on a fresh clearance even after a control was rendered', () => {
        expect(PlanStalledChallengeReload({ ...CHALLENGED, widgetEverSeen: true, freshClearance: true })).toBe('reload');
    });

    it('Should wait once the reload budget is exhausted', () => {
        expect(PlanStalledChallengeReload({ ...CHALLENGED, remaining: 0 })).toBe('wait');
    });

    it('Should wait while the current document is not a challenge', () => {
        expect(PlanStalledChallengeReload({ ...CHALLENGED, isChallenge: false })).toBe('wait');
    });

    it('Should never reload a document that renders a control right now', () => {
        expect(PlanStalledChallengeReload({ ...CHALLENGED, hasRealWidget: true, freshClearance: true })).toBe('wait');
    });
});

/** Window double: lets the test drive document loads and script injections by hand. */
class FakeWindow {

    public opened = 0;
    public closed = 0;
    public accessGuardResult: boolean | Error = false;
    public readonly domReady: (() => Promise<void>)[] = [];
    public readonly beforeNavigate: ((uri: URL) => Promise<null>)[] = [];
    public readonly injected: string[] = [];
    public readonly pending: { resolve: (value: unknown) => void, reject: (error: Error) => void }[] = [];
    /** Whether the window currently shows the Cloudflare interstitial (driver of the poller). */
    public challenge = false;
    /** The `cf_clearance` this window's session holds, as the CDP cookie read would report it. */
    public clearance = '';
    /** Release navigations (`window.location.reload()`) this window was asked for. */
    public reloads = 0;
    /** Age of the displayed document, as the stalled-challenge check measures it (`performance.now`). */
    public staleAge = 0;
    /** When the displayed document was loaded, so its age grows the way a real document's does. */
    private loadedAt = Date.now();
    /** Whether the challenge control is mounted in a closed shadow root: the DOM never shows it. */
    public closedShadowWidget = false;
    /** Whether a control the DOM can see is rendered on the displayed document at all. */
    public domWidget = true;
    /**
     * Whether a clickable control is rendered on the interstitial right now: the gate which mutes
     * the content probe. Cloudflare removes its control once the validation succeeded, so a
     * retained interstitial is widget-less even though its document is unchanged.
     */
    public widgetDisplayed = true;
    /** How often this window's session clearance was read, the way the debugger reads it. */
    public clearanceReads = 0;
    /** Reader images the document serves once the challenge is gone. */
    public readerLinks = [];

    public get DOMReady(): { Subscribe: (handler: () => Promise<void>) => void } {
        return {
            Subscribe: (handler: () => Promise<void>) => {
                this.domReady.push(handler);
            },
        };
    }

    public get BeforeWindowNavigate(): { Subscribe: (handler: (uri: URL) => Promise<null>) => void } {
        return {
            Subscribe: (handler: (uri: URL) => Promise<null>) => {
                this.beforeNavigate.push(handler);
            },
        };
    }

    public async Open(): Promise<void> {
        this.opened++;
    }

    public async Show(): Promise<void> {
        return undefined;
    }

    public async Close(): Promise<void> {
        this.closed++;
    }

    public async SendDebugCommand<T>(): Promise<T> {
        this.clearanceReads++;
        const cookies = this.clearance ? [{ name: 'cf_clearance', value: this.clearance }] : [];
        return { cookies } as unknown as T;
    }

    public ExecuteScript<T>(script: string): Promise<T> {
        this.injected.push(script);
        if (script.includes('/*ACCESS-GUARD*/')) {
            return this.accessGuardResult instanceof Error ? Promise.reject(this.accessGuardResult) : Promise.resolve(this.accessGuardResult as T);
        }
        if (script.includes(SCRIPT_MARKER)) {
            // The script under test hangs until the test settles it by hand.
            return new Promise<T>((resolve, reject) => this.pending.push({ resolve: value => resolve(value as T), reject }));
        }
        if (script.includes('window.location.reload()')) {
            // The release navigation: the session is unlocked, so the reload serves the target
            // document instead of the interstitial. The new load notifies `DOMReady`.
            this.reloads++;
            this.challenge = false;
            void Promise.resolve().then(() => this.Load());
            return Promise.resolve(undefined as unknown as T);
        }
        if (script.includes('/*READER*/')) {
            // A reader extraction run on the document which is actually displayed: the
            // interstitial holds none of the page images.
            return Promise.resolve((this.challenge
                ? { links: [], total: 0 }
                : { links: this.readerLinks, total: this.readerLinks.length }) as unknown as T);
        }
        if (script.includes('selectorHit: !!document')) {
            // The stalled-challenge check: the document read exactly as
            // `ReloadStalledCloudFlareChallenge` reads it. `closedShadowWidget` models the Turnstile
            // control JapScan mounts inside a closed shadow root: `document.querySelector` finds
            // nothing, only the resource timeline shows the frame is loaded.
            return Promise.resolve({
                isChallenge: this.challenge,
                widget: this.challenge && this.domWidget && !this.closedShadowWidget,
                turnstileFrame: this.challenge && this.closedShadowWidget ? 1 : 0,
                selectorHit: false,
                frames: this.closedShadowWidget ? 'child=0' : '',
                dom: '',
                age: this.staleAge + (Date.now() - this.loadedAt),
                announce: '',
                why: this.challenge ? 'title+body' : '',
            } as unknown as T);
        }
        if (script.includes('const isChallenge = titleHit')) {
            // The Cloudflare detection probe: reports whatever document the test set up.
            return Promise.resolve({
                isChallenge: this.challenge,
                hasRealWidget: this.challenge && this.widgetDisplayed,
                why: this.challenge ? 'title' : '',
                frames: '',
                dom: '',
                age: this.staleAge + (Date.now() - this.loadedAt),
                announce: '',
            } as unknown as T);
        }
        // Any other probe reports "no challenge".
        return Promise.resolve({ isChallenge: false, hasRealWidget: false } as unknown as T);
    }

    /** Loads a new document, which notifies the `DOMReady` subscribers (fire and forget). */
    public Load(): void {
        for (const handler of this.domReady) {
            void handler().catch((error: unknown) => console.error('[test] DOMReady handler failed', error));
        }
    }

    /** Announces a main-frame navigation to the subscribers (fire and forget). */
    public Navigate(uri: URL): void {
        for (const handler of this.beforeNavigate) {
            void handler(uri).catch((error: unknown) => console.error('[test] navigate handler failed', error));
        }
    }
}

/** Concrete provider so the fetch flow can be exercised without a real website. */
class TestProvider extends FetchProvider {

    protected async FetchCore(): Promise<Response> {
        throw new Error('not needed in this test');
    }
}

describe('EvaluateChallengeRound', () => {

    it('Should forbid the resolution while an interstitial is displayed, whatever the proof says', () => {
        // The default rule of the generic layer: the user is looking at that window, and closing it
        // under a document which still asks for a click is the reported loop.
        expect(EvaluateChallengeRound({ isChallenge: true, content: 'clean', interstitialRetained: false })).toEqual({ cleared: false, blockedBy: 'interstitial' });
        // The proof still names what it saw: the target itself is still challenged.
        expect(EvaluateChallengeRound({ isChallenge: true, content: 'challenge', interstitialRetained: false })).toEqual({ cleared: false, blockedBy: 'content' });
        expect(EvaluateChallengeRound({ isChallenge: true, content: 'unknown', interstitialRetained: false })).toEqual({ cleared: false, blockedBy: 'interstitial' });
    });

    it('Should resolve a site which declared its interstitial can outlive the release, on the proof alone', () => {
        expect(EvaluateChallengeRound({ isChallenge: true, content: 'clean', interstitialRetained: true })).toEqual({ cleared: true, blockedBy: 'none' });
        // The declaration never overrides the proof itself, nor the lack of one.
        expect(EvaluateChallengeRound({ isChallenge: true, content: 'challenge', interstitialRetained: true })).toEqual({ cleared: false, blockedBy: 'content' });
        expect(EvaluateChallengeRound({ isChallenge: true, content: 'unknown', interstitialRetained: true })).toEqual({ cleared: false, blockedBy: 'interstitial' });
    });

    it('Should resolve as soon as no interstitial is displayed and the proof is clean', () => {
        expect(EvaluateChallengeRound({ isChallenge: false, content: 'clean', interstitialRetained: false })).toEqual({ cleared: true, blockedBy: 'none' });
    });

    it('Should keep the round open while the target still answers with the challenge', () => {
        // A rotated clearance and a site which declares itself done both land here.
        for (const interstitialRetained of [false, true]) {
            expect(EvaluateChallengeRound({ isChallenge: false, content: 'challenge', interstitialRetained })).toEqual({ cleared: false, blockedBy: 'content' });
            expect(EvaluateChallengeRound({ isChallenge: true, content: 'challenge', interstitialRetained })).toEqual({ cleared: false, blockedBy: 'content' });
        }
    });

    it('Should never clear a round on an observation it does not have', () => {
        for (const interstitialRetained of [false, true]) {
            expect(EvaluateChallengeRound({ isChallenge: false, content: 'unknown', interstitialRetained })).toEqual({ cleared: false, blockedBy: 'probe' });
        }
    });
});

describe('CHALLENGE_WIDGET_PROBE', () => {

    /** Minimal element double: enough surface for the probe's frame/checkbox walk. */
    const element = (options: { tag?: string; src?: string; id?: string; className?: string; width?: number; height?: number; contentDocument?: unknown; shadowRoot?: unknown } = {}) => {
        const { tag = 'IFRAME', src, id = '', className = '', width = 300, height = 65, contentDocument, shadowRoot } = options;
        return {
            tagName: tag,
            id,
            className,
            getBoundingClientRect: () => ({ width, height }),
            getAttribute: (name: string) => name === 'src' ? src ?? null : null,
            contentDocument,
            shadowRoot,
        };
    };

    /**
     * The probe issues five distinct queries, each answered by its own bucket: the widget
     * selectors (frame walk), `*` (shadow roots), `body *` (covering overlay), the
     * challenge-looking selector list (`dump`) and the shallow body walk.
     */
    const root = (widgets: unknown[] = [], all: unknown[] = [], extra: { covering?: unknown[]; dump?: unknown[]; shallow?: unknown[] } = {}) => ({
        querySelectorAll: (selector: string) => {
            if (selector === '*') return all;
            if (selector === 'body *') return extra.covering ?? [];
            if (selector.startsWith('body >')) return extra.shallow ?? [];
            if (selector.startsWith('[id*=')) return extra.dump ?? [];
            return widgets;
        },
    });

    const run = (document: unknown, view?: unknown) => new Function('document', 'window', `return ${CHALLENGE_WIDGET_PROBE};`)(document, view) as { widget: boolean; frames: string; dom: string; age: number; announce: string };

    const turnstile = (width = 300, height = 65) => element({ src: 'https://challenges.cloudflare.com/turnstile/v0/g/abc', width, height });

    it('Should report no widget on a document without challenge controls', () => {
        const result = run(root());
        expect(result.widget).toBe(false);
        expect(result.frames).toBe('child=0');
        expect(result.dom).toBe('');
        expect(result.age).toBeGreaterThanOrEqual(0);
    });

    it('Should detect a visible Turnstile frame and expose it in the frame inventory', () => {
        const result = run(root([ turnstile() ]));
        expect(result.widget).toBe(true);
        expect(result.frames).toContain('child=1');
        expect(result.frames).toContain('300x65');
        expect(result.frames).toContain('challenges.cloudflare.com');
        expect(result.dom).toBe('');
    });

    it('Should neither report nor list an invisible widget frame as a widget', () => {
        const result = run(root([ turnstile(0, 0) ]));
        expect(result.widget).toBe(false);
        // A hidden frame is listed as such: knowing it exists is part of the diagnosis.
        expect(result.frames).toContain('0x0 (hidden)');
    });

    it('Should find the widget inside a nested same-origin frame', () => {
        const nested = element({ src: '', width: 1600, height: 900, contentDocument: root([ turnstile() ]) });
        const result = run(root([ nested ]));
        expect(result.widget).toBe(true);
        expect(result.frames).toContain('1600x900');
    });

    it('Should detect a rendered checkbox which no selector covers', () => {
        expect(run(root([ element({ tag: 'INPUT', width: 13, height: 13 }) ])).widget).toBe(true);
    });

    it('Should descend into a shadow root', () => {
        const host = { shadowRoot: root([ turnstile() ]) };
        expect(run(root([], [ host ])).widget).toBe(true);
    });

    it('Should treat a viewport-covering positioned layer as the blocking widget', () => {
        const overlay = element({ tag: 'DIV', id: 'jc-overlay', className: 'security-layer', width: 1280, height: 720 });
        const view = { innerWidth: 1280, innerHeight: 720, getComputedStyle: () => ({ position: 'fixed' }) };
        const result = run(root([], [], { covering: [ overlay ] }), view);
        expect(result.widget).toBe(true);
        expect(result.dom).toContain('overlay');
        expect(result.dom).toContain('div#jc-overlay');
    });

    it('Should not treat a covering layer without a positioning scheme as a widget', () => {
        const wrapper = element({ tag: 'DIV', id: 'cf-wrapper', width: 1280, height: 720 });
        const view = { innerWidth: 1280, innerHeight: 720, getComputedStyle: () => ({ position: 'static' }) };
        expect(run(root([], [], { covering: [ wrapper ] }), view).widget).toBe(false);
    });

    it('Should name the challenge-looking elements when no widget is found', () => {
        const overlay = element({ tag: 'DIV', id: 'jc-overlay', width: 400, height: 200 });
        const result = run(root([], [], { dump: [ overlay ] }));
        expect(result.widget).toBe(false);
        expect(result.dom).toContain('div#jc-overlay 400x200');
    });

    it('Should report the pending-challenge flags the page announces before rendering', () => {
        // JapScan announces its puzzle through `window.__captcha` while Cloudflare boots with
        // an options object: both are the proof that a challenge is coming, which is exactly
        // what a bare `widget=false` on an empty body cannot tell apart from no challenge.
        expect(run(root(), { __captcha: { needed: true } }).announce).toBe('captcha=true');
        expect(run(root(), { __cf_chl_opt: { cRay: 'x' } }).announce).toBe('cf-chl=1');
        expect(run(root(), { __captcha: { needed: false }, _cf_chl_opt: {} }).announce).toBe('captcha=false cf-chl=1');
        expect(run(root(), {}).announce).toBe('');
    });

    it('Should mark the hidden challenge-looking elements and list the visible ones first', () => {
        const leftover = element({ tag: 'INPUT', width: 0, height: 0 });
        const overlay = element({ tag: 'DIV', id: 'jc-overlay', width: 400, height: 200 });
        // Document order puts the leftover hidden container first; the dump must not let it
        // push the rendered markup out, or the trace would blame a solved interstitial.
        const result = run(root([], [], { dump: [ leftover, overlay ] }));
        expect(result.dom).toContain('input 0x0 (hidden)');
        expect(result.dom).toContain('div#jc-overlay 400x200');
        expect(result.dom.indexOf('div#jc-overlay')).toBeLessThan(result.dom.indexOf('(hidden)'));
    });

    it('Should list the Cloudflare challenge resources with their source', () => {
        // The source answers what a bare tag+size cannot: whether the Turnstile bootstrap was
        // at least requested. A document whose dump mentions no `challenges.cloudflare.com`
        // resource never even asked for a widget, which is a different failure than "asked,
        // refused" and points at the network/CDN rather than at the widget detection.
        const script = element({ tag: 'SCRIPT', src: 'https://challenges.cloudflare.com/turnstile/v0/api.js', width: 0, height: 0 });
        const result = run(root([], [], { dump: [ script ] }));
        expect(result.widget).toBe(false);
        expect(result.dom).toContain('script 0x0');
        expect(result.dom).toContain('challenges.cloudflare.com/turnstile');
        expect(result.dom).toContain('(hidden)');
    });
});

describe('ProbeChallengeContent (the content proof)', () => {

    const real = '<html><head><title>Blue Lock</title></head><body><div class="mangas-list"></div></body></html>';
    const interstitial = '<html><head><script src="/cdn-cgi/challenge-platform/h/b/orchestrate/chl_page/v1"></script></head><body>Un instant…</body></html>';
    const url = 'https://www.japscan.lol/mangas/?p=1';

    /** Exposes the protected probe of the real provider over a scripted platform fetch. */
    const createProbe = (responder: () => Response) => {
        class ProbeProvider extends FetchProvider {
            protected async FetchCore(): Promise<Response> {
                return responder();
            }
            public async Probe(target: string): Promise<ChallengeContentVerdict> {
                return this.ProbeChallengeContent(target);
            }
        }
        const provider = new ProbeProvider();
        provider.Initialize({ VerboseFetchWindow: { Value: false } } as unknown as FeatureFlags);
        return provider;
    };

    it('Should report the real document as the proof the challenge is gone', async () => {
        await expect(createProbe(() => new Response(real, { status: 200 })).Probe(url)).resolves.toBe('clean');
    });

    it('Should report a rejected status as still challenged', async () => {
        await expect(createProbe(() => new Response('denied', { status: 403 })).Probe(url)).resolves.toBe('challenge');
    });

    it('Should report a cf-mitigated challenge header as still challenged', async () => {
        await expect(createProbe(() => new Response(real, { status: 200, headers: { 'CF-Mitigated': 'challenge' } })).Probe(url)).resolves.toBe('challenge');
    });

    it('Should report an interstitial served with a success status as still challenged', async () => {
        await expect(createProbe(() => new Response(interstitial, { status: 200 })).Probe(url)).resolves.toBe('challenge');
    });

    it('Should read the platform rejection as a challenge, not as a missing observation', async () => {
        const provider = createProbe(() => { throw new Exception(R.FetchProvider_Fetch_Forbidden, url); });
        await expect(provider.Probe(url)).resolves.toBe('challenge');
    });

    it('Should report an unrelated failure as no observation at all', async () => {
        const provider = createProbe(() => { throw new Error('net::ERR_INTERNET_DISCONNECTED'); });
        await expect(provider.Probe(url)).resolves.toBe('unknown');
    });
});

describe('FetchWindowPreloadScript (script recovery)', () => {
    let warn: MockInstance<typeof console.warn>;

    beforeEach(() => {
        warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        harness.antiScraping = 'None';
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    const logged = (): string => warn.mock.calls.map(args => args.join(' ')).join('\n');

    /** Waits on native timers until the probe holds, and reports the whole state otherwise. */
    const waitFor = async (label: string, probe: () => boolean, state: () => Record<string, unknown>, attempts = 100): Promise<void> => {
        for (let attempt = 0; attempt < attempts; attempt++) {
            if (probe()) {
                return;
            }
            await new Promise<void>(resolve => setTimeout(resolve, 20));
        }
        throw new Error(`${label} never became true: ${JSON.stringify({ ...state(), log: logged() })}`);
    };

    const windowState = (fake: FakeWindow): Record<string, unknown> => ({
        domReady: fake.domReady.length,
        navigate: fake.beforeNavigate.length,
        injected: fake.injected.length,
        pending: fake.pending.length,
    });

    /**
     * Starts a fetch on the given window and waits until the script hangs inside it.
     * The promise is returned inside a container: returning it directly from this `async`
     * helper would make it adopt the fetch's state, which by design never settles here.
     */
    const startFetch = async (fake: FakeWindow): Promise<{ fetch: Promise<{ links: string[] }> }> => {
        harness.window = fake;
        const provider = new TestProvider();
        provider.Initialize({ VerboseFetchWindow: { Value: false } } as unknown as FeatureFlags);
        const fetch = provider.FetchWindowPreloadScript<{ links: string[] }>(new Request('https://www.japscan.lol/manga/demo/12/'), '', `${SCRIPT_MARKER} void 0;`, 0, 5_000, false);
        await waitFor('DOMReady subscription', () => fake.domReady.length === 1, () => windowState(fake));
        fake.Load();
        await waitFor('first script injection', () => fake.pending.length === 1, () => windowState(fake));
        return { fetch };
    };

    it('Should dispatch the script again when a navigation replaced its document', async () => {
        const fake = new FakeWindow();
        const { fetch } = await startFetch(fake);
        expect(logged()).toContain('runScript: executing attempt=1');

        // The site navigates a few seconds later, destroying the script's execution context.
        fake.Navigate(new URL('https://www.japscan.lol/manga/demo/12/'));
        expect(logged()).toContain('main frame navigated to https://www.japscan.lol/manga/demo/12/ while attempt=1 was pending');

        // The document which replaced it must re-dispatch the script instead of waiting forever.
        fake.Load();
        await waitFor('second script injection', () => fake.pending.length === 2, () => windowState(fake));
        expect(logged()).toContain('document replaced while attempt=1 was pending, re-dispatching');
        expect(logged()).toContain('runScript: executing attempt=2');
        expect(fake.opened).toBe(1);

        // The second attempt delivers the result...
        let outcome: unknown = 'pending';
        void fetch.then(value => { outcome = value; }, error => { outcome = { error: String(error) }; });
        fake.pending[1].resolve({ links: [ 'https://www.japscan.lol/img/1.jpg' ] });
        await waitFor('fetch resolution', () => outcome !== 'pending', () => windowState(fake));
        expect(outcome).toEqual({ links: [ 'https://www.japscan.lol/img/1.jpg' ] });
        expect(logged()).toContain('returned attempt=2');

        // ...and the abandoned first attempt cannot settle or fail the request anymore.
        fake.pending[0].reject(new Error('Render frame was disposed'));
        await waitFor('stale attempt discarded', () => logged().includes('attempt=1 superseded, discarding its failure'), () => windowState(fake));
    });

    it('Should reject an explicit page access denial during the first document check', async () => {
        const fake = new FakeWindow();
        harness.window = fake;
        const provider = new TestProvider();
        provider.Initialize({ VerboseFetchWindow: { Value: false } } as unknown as FeatureFlags);
        const denial = 'Third-party apps are not supported';
        const fetch = provider.FetchWindowPreloadScript<{ links: string[] }>(
            new Request('https://www.japscan.lol/manga/demo/12/'),
            '',
            `${SCRIPT_MARKER} void 0;`,
            0,
            5_000,
            false,
            { script: '/*ACCESS-GUARD*/', errorMessage: denial },
        );
        await waitFor('DOMReady subscription', () => fake.domReady.length === 1, () => windowState(fake));
        fake.accessGuardResult = true;
        fake.Load();
        await expect(fetch).rejects.toThrow(denial);
        expect(fake.injected).toContain('/*ACCESS-GUARD*/');
        expect(fake.pending).toHaveLength(0);
        expect(fake.closed).toBe(1);
        expect(logged()).toContain('access guard rejected page');
    });

    it('Should continue normal extraction if a transient navigation interrupts the guard probe', async () => {
        const fake = new FakeWindow();
        harness.window = fake;
        const provider = new TestProvider();
        provider.Initialize({ VerboseFetchWindow: { Value: false } } as unknown as FeatureFlags);
        const fetch = provider.FetchWindowPreloadScript<{ links: string[] }>(
            new Request('https://www.japscan.lol/manga/demo/12/'),
            '',
            `${SCRIPT_MARKER} void 0;`,
            0,
            5_000,
            false,
            { script: '/*ACCESS-GUARD*/', errorMessage: 'denied' },
        );
        await waitFor('DOMReady subscription', () => fake.domReady.length === 1, () => windowState(fake));
        fake.accessGuardResult = new Error('Execution context was destroyed');
        fake.Load();
        await waitFor('script injection after guard probe race', () => fake.pending.length === 1, () => windowState(fake));
        fake.pending[0].resolve({ links: [ 'https://example.com/1.jpg' ] });
        await expect(fetch).resolves.toEqual({ links: [ 'https://example.com/1.jpg' ] });
    });

    it('Should still fail the fetch when the script errors without a navigation', async () => {
        const fake = new FakeWindow();
        const { fetch } = await startFetch(fake);
        let failure: unknown = 'pending';
        void fetch.then(() => { failure = 'resolved'; }, error => { failure = String(error); });

        fake.pending[0].reject(new Error('boom'));

        await waitFor('fetch rejection', () => failure !== 'pending', () => windowState(fake));
        expect(failure).toContain('boom');
        expect(logged()).toContain('[KUMO] runScript error:');
        expect(logged()).not.toContain('re-dispatching');
    });
});

describe('Fetch (Cloudflare challenge recovery)', () => {

    let warn: MockInstance<typeof console.warn>;

    beforeEach(() => {
        warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        harness.antiScraping = 'None';
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    const logged = (): string => warn.mock.calls.map(args => args.join(' ')).join('\n');

    /** Waits on native timers until the probe holds, reporting the log when it never does. */
    const waitFor = async (label: string, probe: () => boolean, state: () => Record<string, unknown>, attempts = 250): Promise<void> => {
        for (let attempt = 0; attempt < attempts; attempt++) {
            if (probe()) {
                return;
            }
            await new Promise<void>(resolve => setTimeout(resolve, 20));
        }
        throw new Error(`${label} never became true: ${JSON.stringify({ ...state(), log: logged() })}`);
    };

    const windowState = (fake: FakeWindow): Record<string, unknown> => ({
        domReady: fake.domReady.length,
        injected: fake.injected.length,
        closed: fake.closed,
        log: logged(),
    });

    /** A provider whose native fetch Cloudflare rejects until the test releases it. */
    class BlockedProvider extends FetchProvider {
        public attempts = 0;
        public released = false;
        /** What the content probe observes: the test's stand-in for the target's own answer. */
        public proof: ChallengeContentVerdict = 'challenge';
        protected async FetchCore(): Promise<Response> {
            this.attempts++;
            if (!this.released) {
                throw new Exception(R.FetchProvider_Fetch_Forbidden, 'https://www.japscan.lol/manga/demo/');
            }
            return new Response('<html><body>ok</body></html>', { status: 200 });
        }
        protected async ProbeChallengeContent(): Promise<ChallengeContentVerdict> {
            return this.proof;
        }
    }

    /** Cloudflare challenge page served with HTTP 200 (structural markers only). */
    const CHALLENGE_PAGE = '<!DOCTYPE html><html><head><script src="/cdn-cgi/challenge-platform/h/b/orchestrate/chl_page/v1"></script></head><body><form id="challenge-form"></form></body></html>';
    const REAL_PAGE = '<html><head></head><body>real</body></html>';
    /** What the bench serves once the late click was accepted (no challenge marker at all). */
    const REAL_PAGE_WITH_TITLES = '<html><head><title>Liste Des Titres | JapScan</title></head><body><div class="mangas-list"><div class="manga-block"><a href="/manga/titre-1/">Titre 1</a></div></div></body></html>';

    const createProvider = <T extends FetchProvider>(provider: T): T => {
        provider.Initialize({ VerboseFetchWindow: { Value: false } } as unknown as FeatureFlags);
        return provider;
    };

    /** The test environment has no DOM: a stand-in parser is enough to observe the replays. */
    const withParser = async <T>(run: () => Promise<T>): Promise<T> => {
        const DocumentParser = function (): unknown {
            return {
                parseFromString: () => ({
                    head: { querySelector: () => null },
                    body: { querySelectorAll: () => [] },
                }),
            };
        };
        vi.stubGlobal('DOMParser', DocumentParser);
        try {
            return await run();
        } finally {
            vi.unstubAllGlobals();
        }
    };

    it('Should resolve the challenge through the plugin window and replay the request', async () => {
        const fake = new FakeWindow();
        harness.window = fake;
        const provider = createProvider(new BlockedProvider());

        const pending = provider.Fetch(new Request('https://www.japscan.lol/manga/demo/'));
        await waitFor('window DOMReady subscription', () => fake.domReady.length === 1, () => windowState(fake));
        provider.released = true;
        fake.Load();

        const response = await pending;
        expect(response.status).toBe(200);
        expect(provider.attempts).toBe(2);
        expect(fake.opened).toBe(1);
        expect(fake.injected).toContain('true');
        expect(logged()).toContain('replay 1/3 after challenge recovery');
    });

    it('Should propagate the error without a window for sites without the fork challenge handling', async () => {
        const fake = new FakeWindow();
        harness.window = fake;
        const provider = createProvider(new BlockedProvider());

        await expect(provider.Fetch(new Request('https://example.com/manga/demo/'))).rejects.toThrow();
        expect(provider.attempts).toBe(CHALLENGE_REPLAY_ATTEMPTS + 1);
        expect(fake.opened).toBe(0);
    });

    it('Should keep the cooldown from popping a second window for repeated failures', async () => {
        const fake = new FakeWindow();
        harness.window = fake;
        const provider = createProvider(new BlockedProvider());

        const first = provider.Fetch(new Request('https://www.japscan.lol/manga/demo/'));
        await waitFor('window DOMReady subscription', () => fake.domReady.length === 1, () => windowState(fake));
        fake.Load();
        await expect(first).rejects.toThrow();
        expect(fake.opened).toBe(1);
        // The recovery, then a patient replay of the same rejected request: one failed fetch
        // is not a single attempt anymore, it is the whole replay budget.
        expect(provider.attempts).toBe(CHALLENGE_REPLAY_ATTEMPTS + 1);

        await expect(provider.Fetch(new Request('https://www.japscan.lol/manga/demo/'))).rejects.toThrow();
        expect(fake.opened).toBe(1);
        expect(provider.attempts).toBe(2 * (CHALLENGE_REPLAY_ATTEMPTS + 1));
    });

    it('Should join an in-flight recovery instead of opening a second window', async () => {
        const fake = new FakeWindow();
        harness.window = fake;
        const provider = createProvider(new BlockedProvider());

        const first = provider.Fetch(new Request('https://www.japscan.lol/manga/demo/'));
        await waitFor('window DOMReady subscription', () => fake.domReady.length === 1, () => windowState(fake));
        const second = provider.Fetch(new Request('https://www.japscan.lol/manga/demo/'));
        fake.Load();

        await expect(first).rejects.toThrow();
        await expect(second).rejects.toThrow();
        expect(fake.opened).toBe(1);
        expect(provider.attempts).toBe(2 * (CHALLENGE_REPLAY_ATTEMPTS + 1));
    });

    it('Should recover when Cloudflare serves its challenge page with a success status', async () => {
        class ChallengeProvider extends FetchProvider {
            public attempts = 0;
            protected async FetchCore(): Promise<Response> {
                this.attempts++;
                return new Response(this.attempts === 1 ? CHALLENGE_PAGE : REAL_PAGE, { status: 200 });
            }
        }
        const fake = new FakeWindow();
        harness.window = fake;
        const provider = createProvider(new ChallengeProvider());

        const pending = withParser(() => provider.FetchHTML(new Request('https://www.japscan.lol/manga/demo/')));
        await waitFor('window DOMReady subscription', () => fake.domReady.length === 1, () => windowState(fake));
        fake.Load();
        await pending;
        expect(provider.attempts).toBe(2);
        expect(fake.opened).toBe(1);
        expect(logged()).toContain('replay 1/3 after challenge recovery');
    });

    it('Should replay a challenged document even when no recovery window applies', async () => {
        class ChallengeOnceProvider extends FetchProvider {
            public attempts = 0;
            protected async FetchCore(): Promise<Response> {
                this.attempts++;
                return new Response(this.attempts === 1 ? CHALLENGE_PAGE : REAL_PAGE, { status: 200 });
            }
        }
        const fake = new FakeWindow();
        harness.window = fake;
        const provider = createProvider(new ChallengeOnceProvider());

        // The clearance can land a moment after a previous window closed: no window is opened
        // here, and the replay alone must still turn the interstitial into a success instead of
        // failing the warm-up (and quarantining the site for a minute).
        await withParser(() => provider.FetchHTML(new Request('https://example.com/manga/demo/')));
        expect(provider.attempts).toBe(2);
        expect(fake.opened).toBe(0);
        expect(logged()).toContain('replay 1/3 after the clearance cooldown');
    });

    it('Should only declare the failure once every replay was served the interstitial', async () => {
        class AlwaysChallengedProvider extends FetchProvider {
            public attempts = 0;
            protected async FetchCore(): Promise<Response> {
                this.attempts++;
                return new Response(CHALLENGE_PAGE, { status: 200 });
            }
        }
        const fake = new FakeWindow();
        harness.window = fake;
        const provider = createProvider(new AlwaysChallengedProvider());

        const pending = withParser(() => provider.FetchHTML(new Request('https://www.japscan.lol/manga/demo/')));
        await waitFor('window DOMReady subscription', () => fake.domReady.length === 1, () => windowState(fake));
        fake.Load();
        // The interstitial is never handed to the caller as if it were the page.
        await expect(pending).rejects.toThrow();
        expect(provider.attempts).toBe(CHALLENGE_REPLAY_ATTEMPTS + 1);
    });

    it('Should resolve on a later probe after the first one still saw the challenge', async () => {
        // The reported scenario: the favourite opens the Cloudflare interstitial, the user
        // validates it, and until now the flow either closed the window under the click or never
        // concluded. The probe keeps replaying the target: still challenged -> open, clean -> out.
        const startedAt = Date.now();
        const fake = new FakeWindow();
        fake.challenge = true;
        fake.clearance = PERSISTED;
        harness.window = fake;
        const provider = createProvider(new BlockedProvider());
        const state = () => ({ ...windowState(fake), log: logged() });

        const pending = provider.Fetch(new Request('https://www.japscan.lol/manga/demo/'));
        await waitFor('window DOMReady subscription', () => fake.domReady.length === 1, state);
        fake.Load();

        await waitFor('first challenge poll', () => logged().includes('poll#1'), state, 700);
        // While the challenge is displayed the engine no longer replays the target: on the site
        // every such replay started a new challenge instance and superseded the click (see the
        // probe rule in the poller). The round is therefore blocked by the display itself.
        expect(logged()).toContain('proof=skipped');
        expect(logged()).toContain('cleared=false');
        expect(logged()).toContain('blocked=interstitial');
        expect(fake.injected).not.toContain('true');
        expect(fake.closed).toBe(0);

        // The user validates, and the target URL serves the real document from now on.
        fake.challenge = false;
        provider.proof = 'clean';
        provider.released = true;

        const response = await pending;
        expect(response.status).toBe(200);
        expect(logged()).toContain('resolved:');
        expect(logged()).toContain('proof=clean');
        expect(provider.attempts).toBe(2);
        // No quarantine, no second window: a few seconds of polling on the same window.
        expect(Date.now() - startedAt).toBeLessThan(30_000);
        expect(fake.opened).toBe(1);
        expect(fake.closed).toBe(1);
    }, 40_000);

    it('Should keep the window open on a rotated clearance while the probe still sees the challenge', async () => {
        const fake = new FakeWindow();
        fake.challenge = true;
        fake.clearance = PERSISTED;
        harness.window = fake;
        const provider = createProvider(new BlockedProvider());
        const state = () => ({ ...windowState(fake), log: logged() });

        const pending = provider.Fetch(new Request('https://www.japscan.lol/manga/demo/'));
        await waitFor('window DOMReady subscription', () => fake.domReady.length === 1, state);
        fake.Load();
        await waitFor('first challenge poll', () => logged().includes('poll#1'), state, 700);
        expect(logged()).toContain('blocked=interstitial');

        // Cloudflare rotates cf_clearance DURING the challenge: an accelerator, never a solve.
        fake.clearance = FRESH;
        await waitFor('rotation poll', () => logged().includes('clr=changed'), state, 700);
        expect(fake.injected).not.toContain('true');
        expect(fake.closed).toBe(0);

        fake.challenge = false;
        provider.proof = 'clean';
        provider.released = true;
        const response = await pending;
        expect(response.status).toBe(200);
        expect(logged()).toContain('resolved:');
    }, 40_000);
    it('Should keep the target untouched while a control is displayed, however long the user takes', async () => {
        // The reported loop, from the other side: the user needs longer than the grace to click.
        // The probe used to fire at 20 s, replay the target, start a NEW challenge instance and
        // throw the click away - "I validate, it comes back". A displayed control now mutes it for
        // as long as it is there, whatever the document's age.
        const fake = new FakeWindow();
        fake.challenge = true;
        fake.clearance = PERSISTED;
        // Already far past the grace: only the rendered control holds the probe back.
        fake.staleAge = CHALLENGE_PROBE_GRACE + 60_000;
        harness.window = fake;
        const provider = createProvider(new BlockedProvider());
        const state = () => ({ ...windowState(fake), log: logged() });

        const pending = provider.Fetch(new Request('https://www.japscan.lol/manga/demo/'));
        await waitFor('window DOMReady subscription', () => fake.domReady.length === 1, state);
        fake.Load();

        await waitFor('third challenge poll', () => logged().includes('poll#3'), state, 900);
        const rounds = logged().split('\n').filter(line => line.includes('[KUMO] poll#'));
        expect(rounds.length).toBeGreaterThanOrEqual(3);
        // Every round is silent, and says why: a displayed control, not a probe without an answer.
        for (const round of rounds) {
            expect(round).toContain('proof=skipped:widget');
        }
        expect(logged()).toContain('blocked=interstitial');
        expect(logged()).not.toContain('proof=clean');
        expect(logged()).not.toContain('proof=challenge');
        expect(fake.closed).toBe(0);
        void pending.catch(() => undefined);
    }, 60_000);

    it('Should fetch the page after a click which validates the challenge long after the grace', async () => {
        // The reported journey, driven without a human and with the site's own mechanics: the
        // favourite opens the interstitial, the widget stays displayed, the click only comes AFTER
        // `CHALLENGE_PROBE_GRACE`, and the target must still be fetched for real afterwards.
        // The bench models what was measured on the site: every request to the target while the
        // challenge is displayed creates a NEW instance, and a click which validates an instance
        // the window no longer displays is rejected. A probe fired under the widget therefore
        // makes this scenario fail exactly the way the site did - the mute is what prevents it.
        class BenchSite {
            /** Instance the window currently shows: the only one its widget can validate. */
            public displayed = 0;
            /** Latest instance served to a request. */
            public active = 0;
            public instances = 0;
            public requests = 0;
            public accepted = false;
            public rejectedClicks = 0;
            /** The protected request, replayed by the provider and by every content probe. */
            public Serve(): string {
                this.requests++;
                if (this.accepted) return REAL_PAGE_WITH_TITLES;
                this.instances++;
                this.active = this.instances;
                return CHALLENGE_PAGE;
            }
            /** The document the window loads: its widget belongs to the active instance. */
            public Load(): void {
                this.displayed = this.active;
            }
            /** The human tick; `false` when a newer instance superseded the displayed one. */
            public Click(): boolean {
                if (this.displayed !== this.active) {
                    this.rejectedClicks++;
                    return false;
                }
                this.accepted = true;
                return true;
            }
        }
        class BenchProvider extends FetchProvider {
            public constructor(public readonly site: BenchSite) {
                super();
            }
            protected async FetchCore(): Promise<Response> {
                return new Response(this.site.Serve(), { status: 200 });
            }
        }

        const site = new BenchSite();
        const fake = new FakeWindow();
        fake.challenge = true;
        fake.clearance = PERSISTED;
        harness.window = fake;
        const provider = createProvider(new BenchProvider(site));
        const state = () => ({
            ...windowState(fake),
            site: { requests: site.requests, instances: site.instances, rejected: site.rejectedClicks },
        });
        // The served document, kept so the content can be checked instead of guessed.
        let served = '';
        const DocumentParser = function (): unknown {
            return {
                parseFromString: (content: string) => {
                    served = content;
                    return {
                        head: { querySelector: () => null },
                        body: { querySelectorAll: () => [] },
                    };
                },
            };
        };
        vi.stubGlobal('DOMParser', DocumentParser);
        const lastPollAge = (): number => {
            const rounds = logged().split('\n').filter(line => line.includes('[KUMO] poll#'));
            const match = /age=(\d+)/.exec(rounds.at(-1) ?? '');
            return match ? Number(match[1]) : -1;
        };

        try {
            const pending = provider.FetchHTML(new Request('https://www.japscan.lol/manga/demo/'));
            await waitFor('window DOMReady subscription', () => fake.domReady.length === 1, state);
            site.Load();
            fake.Load();

            // Nothing is clicked yet: the widget is displayed and the poller may only watch. Wait
            // for a round whose document is already older than the grace - the exact moment the
            // old rule replayed the target and tore the click down.
            await waitFor('a poll past the probe grace', () => lastPollAge() > CHALLENGE_PROBE_GRACE + 1_000, state, 2_200);
            const watched = logged().split('\n').filter(line => line.includes('[KUMO] poll#'));
            expect(watched.length).toBeGreaterThanOrEqual(3);
            for (const round of watched) {
                expect(round).toContain('proof=skipped:widget');
            }
            expect(logged()).not.toContain('proof=clean');
            expect(logged()).not.toContain('resolved:');
            // The target was replayed exactly once - the fetch which met the challenge - and the
            // challenge instance the window displays is still the one served to it.
            expect(site.requests).toBe(1);
            expect(site.instances).toBe(1);
            expect(fake.closed).toBe(0);

            // The late click: the widget validates the displayed instance, Cloudflare accepts it
            // and rotates the clearance - but this site keeps its interstitial displayed (the
            // connector declares that, see `AddInterstitialRetainedAfterRelease`), so the end of
            // the challenge can ONLY be detected by the poller. That is the mechanism the mute
            // must not have broken, and the window keeps its old document while it happens.
            expect(site.Click()).toBe(true);
            fake.widgetDisplayed = false;
            fake.clearance = FRESH;

            await waitFor('the resolution', () => logged().includes('resolved:'), state, 900);
            const parsed = await pending;

            // The poller proved the release (a real replay of the target), resolved the round,
            // navigated the window to the target and only then let the caller parse the served
            // document: not an empty interstitial, not a timeout.
            expect(logged()).toContain('proof=clean');
            expect(logged()).toContain('resolved:');
            expect(fake.reloads).toBe(1);
            expect(site.rejectedClicks).toBe(0);
            expect(site.instances).toBe(1);
            expect(served).toContain('Titre 1');
            expect(parsed).toBeDefined();
            expect(fake.closed).toBe(1);
        } finally {
            vi.unstubAllGlobals();
        }
    }, 120_000);

    it('Should prove the release when the validated widget stays displayed', async () => {
        // The reported case on the real site: JapScan mounts its Turnstile in a CLOSED shadow root
        // and keeps its interstitial after the click, so `hasRealWidget` stays true for the whole
        // life of the document while the session is in fact unlocked. A mute keyed on the widget
        // alone therefore never lifts: no round is ever proved, the window ends on its 150 s
        // timeout and the next attempt meets the challenge again - "je valide et ça revient".
        // The connector declares that a clearance rotated by this document proves the release
        // (AddConclusiveClearanceRotation): that rotation must lift the mute, one round later so
        // the click's own reload lands first. Imported here, like the other JapScan scenarios: the
        // declaration belongs to the connector, not to the platform.
        await import('../websites/JapScan');
        expect(IsClearanceRotationConclusive('https://www.japscan.lol/manga/demo/')).toBe(true);
        const fake = new FakeWindow();
        fake.challenge = true;
        fake.clearance = PERSISTED;
        // Far past the grace: the rotation is the only observation which can decide here.
        fake.staleAge = CHALLENGE_PROBE_GRACE + 5_000;
        harness.window = fake;
        const provider = createProvider(new BlockedProvider());
        const state = () => ({ ...windowState(fake), log: logged() });

        const pending = provider.Fetch(new Request('https://www.japscan.lol/manga/demo/'));
        await waitFor('window DOMReady subscription', () => fake.domReady.length === 1, state);
        fake.Load();
        await waitFor('first challenge poll', () => logged().includes('poll#1'), state, 700);
        expect(logged()).toContain('proof=skipped:widget');
        expect(fake.closed).toBe(0);

        // The click: Cloudflare issues a new clearance; the document and its control stay as they
        // are (no navigation, the interstitial is the one the site keeps showing).
        fake.clearance = FRESH;
        provider.proof = 'clean';
        provider.released = true;

        // The round must be proved by the poller itself: waiting on the trace (not only on the
        // promise) makes a silence visible for what it is instead of ending on the test timeout.
        await waitFor('the resolution', () => logged().includes('resolved:'), state, 900);
        const response = await pending;
        expect(response.status).toBe(200);
        expect(logged()).toContain('clr=changed');
        // The probe ran although a control was displayed, and its verdict resolved the round.
        expect(logged()).toContain('proof=clean');
        expect(logged()).toContain('resolved:');
        expect(fake.reloads).toBe(1);
        expect(fake.closed).toBe(1);
    }, 60_000);

    it('Should still prove a widget-less interstitial once the grace elapsed', async () => {
        // The other half of the rule: nothing clickable on screen, so the grace is the only
        // protection left - and it must still end, otherwise a site whose interstitial survives
        // the release would never be proved.
        const fake = new FakeWindow();
        fake.challenge = true;
        fake.clearance = PERSISTED;
        fake.widgetDisplayed = false;
        fake.staleAge = CHALLENGE_PROBE_GRACE + 60_000;
        harness.window = fake;
        const provider = createProvider(new BlockedProvider());
        const state = () => ({ ...windowState(fake), log: logged() });

        const pending = provider.Fetch(new Request('https://www.japscan.lol/manga/demo/'));
        await waitFor('window DOMReady subscription', () => fake.domReady.length === 1, state);
        fake.Load();

        // The probe runs and names what it saw; the displayed interstitial still blocks the round.
        await waitFor('polled proof', () => logged().includes('proof=challenge'), state, 900);
        expect(logged()).toContain('blocked=content');
        expect(fake.closed).toBe(0);
        void pending.catch(() => undefined);
    }, 60_000);

    it('Should not let the site flag keep a session the probe proved unlocked', async () => {
        class FirstAttemptBlocked extends FetchProvider {
            public attempts = 0;
            protected async FetchCore(): Promise<Response> {
                this.attempts++;
                if (this.attempts === 1) {
                    throw new Exception(R.FetchProvider_Fetch_Forbidden, 'https://www.japscan.lol/manga/demo/');
                }
                return new Response(REAL_PAGE, { status: 200 });
            }
            protected async ProbeChallengeContent(): Promise<ChallengeContentVerdict> {
                return 'clean';
            }
        }
        const fake = new FakeWindow();
        harness.antiScraping = 'Interactive';
        harness.window = fake;
        const provider = createProvider(new FirstAttemptBlocked());
        const state = () => ({ ...windowState(fake), log: logged() });

        const pending = provider.Fetch(new Request('https://www.japscan.lol/manga/demo/'));
        await waitFor('window DOMReady subscription', () => fake.domReady.length === 1, state);
        fake.Load();

        const response = await pending;
        expect(response.status).toBe(200);
        expect(logged()).toContain('site=Interactive');
        expect(logged()).toContain('proof=clean');
        expect(logged()).toContain('cleared=true');
        expect(provider.attempts).toBe(2);
    }, 40_000);

    it('Should not reload a challenge whose control is mounted in a closed shadow root', async () => {
        // JapScan mounts its Turnstile checkbox in a CLOSED shadow root: the DOM shows nothing, so
        // the watchdog read the page as "no control rendered" and reloaded it every 12 s while the
        // user was about to validate. The resource timeline proves the control is there (site
        // declaration). The document is already older than the render grace, which is exactly the
        // state of the field trace (age=12761 before `reload #1/3`).
        await import('../websites/JapScan');

        const fake = new FakeWindow();
        fake.challenge = true;
        fake.clearance = PERSISTED;
        fake.staleAge = CHALLENGE_WIDGET_RENDER_GRACE + 5_000;
        fake.closedShadowWidget = true;
        harness.window = fake;
        const provider = createProvider(new BlockedProvider());
        const state = () => ({ ...windowState(fake), log: logged() });

        const pending = new Promise<Response>(resolve => void provider.Fetch(new Request('https://www.japscan.foo/mangas/?p=1')).then(resolve, () => undefined));
        await waitFor('window DOMReady subscription', () => fake.domReady.length === 1, state);
        fake.Load();

        // Two watchdog rounds would have elapsed here (5 s, then 10 s): without the declaration the
        // second one reloads the document, so the view is replaced under the click in progress.
        await new Promise<void>(resolve => setTimeout(resolve, 12_000));
        expect(logged()).not.toContain('ReloadStalledCloudFlareChallenge: reload');
        expect(fake.reloads).toBe(0);
        expect(fake.opened).toBe(1);
        expect(fake.challenge).toBe(true);
        void pending.catch(() => undefined);
    }, 60_000);

    it('Should keep the document after the clearance it rotated during the validation', async () => {
        // The other half of the reported loop: the user validates, Cloudflare rotates
        // `cf_clearance` on that very document and never redirects it. Reloading it tore the solved
        // challenge down and the interstitial came back, so the reader only worked through the
        // plugin. The connector declares the rotation conclusive (CLOUDFLARE.md §7).
        await import('../websites/JapScan');

        const fake = new FakeWindow();
        fake.challenge = true;
        // No control the DOM can see and no frame: this document is exactly the trace the field
        // reported (`widget=false frames=child=0`), where only the clearance tells what happened.
        fake.domWidget = false;
        fake.clearance = PERSISTED;
        fake.staleAge = CHALLENGE_WIDGET_RENDER_GRACE + 5_000;
        harness.window = fake;
        const provider = createProvider(new BlockedProvider());
        const state = () => ({ ...windowState(fake), log: logged() });

        const pending = new Promise<Response>(resolve => void provider.Fetch(new Request('https://www.japscan.foo/mangas/?p=1')).then(resolve, () => undefined));
        await waitFor('window DOMReady subscription', () => fake.domReady.length === 1, state);
        fake.Load();
        // The first round only establishes the clearance baseline of this document.
        await waitFor('baseline clearance read', () => fake.clearanceReads >= 1, state, 700);

        // The human click: the clearance rotates, the document stays the interstitial it was.
        fake.clearance = FRESH;

        await waitFor('withheld reload trace', () => logged().includes('StalledChallenge: cf_clearance rotated by this document'), state, 900);
        expect(fake.reloads).toBe(0);
        expect(fake.challenge).toBe(true);
        expect(fake.opened).toBe(1);
        expect(logged()).not.toContain('ReloadStalledCloudFlareChallenge: reload');
        void pending.catch(() => undefined);
    }, 90_000);

    it('Should resolve on a probe after a click which leaves the interstitial displayed', async () => {
        // The reported loop, end to end on the real path: the favourite opens the challenge, the
        // user clicks validate, and the window goes back to the interstitial it always displayed
        // (Cloudflare never replaces it here) while the session is in fact unlocked. Only the
        // content probe can tell, and the connector declared that this site's displayed
        // interstitial does not veto a clean proof.
        const startedAt = Date.now();
        const fake = new FakeWindow();
        fake.challenge = true;
        fake.clearance = PERSISTED;
        harness.window = fake;
        const provider = createProvider(new BlockedProvider());
        const state = () => ({ ...windowState(fake), log: logged() });

        const pending = provider.Fetch(new Request('https://www.japscan.lol/manga/demo/'));
        await waitFor('window DOMReady subscription', () => fake.domReady.length === 1, state);
        fake.Load();
        // While the challenge is displayed the engine no longer replays the target: on the site
        // every such replay started a new challenge instance which superseded the click. The round
        // is blocked by the display itself, and the window stays open.
        await waitFor('first challenge poll', () => logged().includes('poll#1'), state, 700);
        expect(logged()).toContain('proof=skipped');
        expect(logged()).toContain('blocked=interstitial');
        expect(fake.closed).toBe(0);
        expect(fake.opened).toBe(1);

        // The human click: the clearance rotates and the target now serves the real document,
        // while the document in the window is still the interstitial it always was. Cloudflare
        // removed its control as the validation succeeded: the probe is no longer muted by a
        // widget, only by the retained document (see `AddInterstitialRetainedAfterRelease`).
        fake.widgetDisplayed = false;
        fake.clearance = FRESH;
        provider.proof = 'clean';
        provider.released = true;

        const response = await pending;
        expect(response.status).toBe(200);
        // The round resolved on the proof while the window still displayed the interstitial: the
        // window is then navigated to the target instead of running the extraction on it (see the
        // reader journey below).
        expect(fake.reloads).toBe(1);
        expect(fake.challenge).toBe(false);
        expect(logged()).toContain('released:');
        expect(logged()).toContain('resolved:');
        expect(logged()).toContain('proof=clean');
        expect(logged()).not.toContain('suppressed by cooldown');
        expect(fake.opened).toBe(1);
        expect(fake.closed).toBe(1);
        expect(Date.now() - startedAt).toBeLessThan(30_000);
    }, 40_000);

    it('Should succeed on the replay which follows an interstitial served right after the clearance', async () => {
        // The warm-up race: the clearance lands, the very next replay still receives the
        // interstitial (Cloudflare serves it with a success status), then the one after gets the
        // page. A single replay turned that race into a failed warm-up and a 60 s quarantine.
        class LateRelease extends FetchProvider {
            public attempts = 0;
            protected async FetchCore(): Promise<Response> {
                this.attempts++;
                if (this.attempts === 1) {
                    throw new Exception(R.FetchProvider_Fetch_Forbidden, 'https://www.japscan.lol/manga/demo/');
                }
                return new Response(this.attempts === 2 ? CHALLENGE_PAGE : REAL_PAGE, { status: 200 });
            }
            protected async ProbeChallengeContent(): Promise<ChallengeContentVerdict> {
                return 'challenge';
            }
        }
        const fake = new FakeWindow();
        fake.clearance = PERSISTED;
        harness.window = fake;
        const provider = createProvider(new LateRelease());
        const state = () => ({ ...windowState(fake), log: logged() });

        const pending = withParser(() => provider.FetchHTML(new Request('https://www.japscan.lol/manga/demo/')));
        await waitFor('window DOMReady subscription', () => fake.domReady.length === 1, state);
        fake.Load();

        await expect(pending).resolves.toBeDefined();
        expect(provider.attempts).toBe(3);
        // No second window for the race: the replay itself is the answer.
        expect(fake.opened).toBe(1);
        expect(logged()).toContain('challenge page served again, replay 1/3');
    }, 40_000);

    it('Should neither open a second window nor quarantine the next challenge after a resolution', async () => {
        const fake = new FakeWindow();
        harness.window = fake;
        const provider = createProvider(new BlockedProvider());
        const state = () => ({ ...windowState(fake), log: logged() });

        const first = withParser(() => provider.FetchHTML(new Request('https://www.japscan.lol/manga/demo/')));
        await waitFor('first challenge window', () => fake.domReady.length === 1, state);
        provider.released = true;
        fake.Load();
        await expect(first).resolves.toBeDefined();
        // One window, closed once: the resolution did not reopen or keep anything.
        expect(fake.opened).toBe(1);
        expect(fake.closed).toBe(1);
        expect(logged()).not.toContain('suppressed by cooldown');

        // The clearance is refused again a moment later: the cooldown left behind by the
        // resolution would refuse this window for a minute and fail with no way to answer it.
        provider.attempts = 0;
        provider.released = false;
        provider.proof = 'challenge';
        const second = new FakeWindow();
        harness.window = second;
        const pending = withParser(() => provider.FetchHTML(new Request('https://www.japscan.lol/manga/demo/')));
        await waitFor('second challenge window', () => second.domReady.length === 1, state);
        expect(logged()).not.toContain('suppressed by cooldown');
        provider.released = true;
        second.Load();
        await expect(pending).resolves.toBeDefined();
        expect(second.opened).toBe(1);
    }, 40_000);

});

/** A bookmarked chapter: opening it is the reader window, not the plugin list. */
const READER_URL = 'https://www.japscan.lol/lecture/demo/1/';
const READER_IMAGE = 'https://c1.japscan.lol/manga/demo/1.jpg';

describe('Favourite → challenge window → validation → reader content', () => {

    let warn: MockInstance<typeof console.warn>;

    beforeEach(() => {
        warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        harness.antiScraping = 'None';
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    const logged = (): string => warn.mock.calls.map(args => args.join(' ')).join('\n');

    const waitFor = async (label: string, probe: () => boolean, attempts = 400): Promise<void> => {
        for (let attempt = 0; attempt < attempts; attempt++) {
            if (probe()) return;
            await new Promise<void>(resolve => setTimeout(resolve, 20));
        }
        throw new Error(`${label} never became true: ${logged()}`);
    };

    /** The shared session behind the reader window: challenged until the user validates. */
    class ReaderProvider extends FetchProvider {
        public proof: ChallengeContentVerdict = 'challenge';
        protected async FetchCore(): Promise<Response> {
            throw new Exception(R.FetchProvider_Fetch_Forbidden, READER_URL);
        }
        protected async ProbeChallengeContent(): Promise<ChallengeContentVerdict> {
            return this.proof;
        }
    }

    it('Should reach the reader pages once the validation click released the session', async () => {
        const startedAt = Date.now();
        const fake = new FakeWindow();
        // The reader window shows the Cloudflare interstitial, and the session already holds a
        // clearance which the validation click is about to rotate.
        fake.challenge = true;
        fake.clearance = PERSISTED;
        fake.readerLinks = [ READER_IMAGE ];
        harness.window = fake;
        const provider = new ReaderProvider();
        provider.Initialize({ VerboseFetchWindow: { Value: false } } as unknown as FeatureFlags);

        // The very call `ExtractPagesFromReader` makes for a bookmarked chapter.
        const pending = provider.FetchWindowPreloadScript<{ links: string[] }>(new Request(READER_URL), '', '/*READER*/ void 0;', 0, 60_000, true);
        await waitFor('window DOMReady subscription', () => fake.domReady.length === 1);
        fake.Load();
        await waitFor('first challenge poll', () => logged().includes('poll#1'));

        // The human click: Cloudflare rotates the clearance and the session is unlocked, but the
        // document in the window is still the interstitial it always was. The control is gone, so
        // the probe may speak again (a rendered control would mute it, see the mute test).
        fake.widgetDisplayed = false;
        fake.clearance = FRESH;
        provider.proof = 'clean';

        const result = await pending;
        // The reader content, not the interstitial: the window must have advanced to the target.
        expect(result?.links).toEqual([ READER_IMAGE ]);
        expect(fake.opened).toBe(1);
        expect(fake.closed).toBe(1);
        expect(Date.now() - startedAt).toBeLessThan(60_000);
    }, 90_000);
});

describe('PlanStalledChallengeReload with a conclusive clearance rotation', () => {

    const CHALLENGED = { isChallenge: true, hasRealWidget: false, widgetEverSeen: false, age: CHALLENGE_WIDGET_RENDER_GRACE, freshClearance: false, remaining: 3 };

    it('Should never reload a document which rotated the clearance on a site that declared it conclusive', () => {
        // JapScan: the click was validated (cf_clearance rotated by this very document) while the
        // widget is invisible to the DOM. The reload used to fire here and wiped the validation.
        expect(PlanStalledChallengeReload({ ...CHALLENGED, freshClearance: true, freshClearanceIsConclusive: true })).toBe('wait');
    });

    it('Should still defer on a conclusive rotation before the render grace', () => {
        // Not applicable to the conclusive case (the plan stops on the rotation first): the grace
        // only orders the reloads a site still allows, so a rotated clearance never even gets there.
        expect(PlanStalledChallengeReload({ ...CHALLENGED, age: 1, freshClearance: true, freshClearanceIsConclusive: true })).toBe('wait');
    });

    it('Should replay the real 3.0.41 journal without planning the reload it performed', () => {
        // Values read from the user's own `diagnostics.log` (JapScan, /mangas/?p=1, 16:10):
        //   poll: cf_clearance changed while the Cloudflare interstitial is still displayed
        //   poll#1 cf=true widget=false ... (the closed shadow root hid the widget)
        //   ReloadStalledCloudFlareChallenge: reload #1/3 (no control rendered for 12761ms)
        // Same observations, with the site declaration in place: the plan must now stand down.
        const observed = { isChallenge: true, hasRealWidget: false, widgetEverSeen: false, age: 12761, freshClearance: true, remaining: 3 };
        expect(PlanStalledChallengeReload({ ...observed, freshClearanceIsConclusive: true })).toBe('wait');
        // Without the declaration the old plan is reproduced exactly: the reload the journal shows.
        expect(PlanStalledChallengeReload(observed)).toBe('reload');
    });
    it('Should keep the previous reload behaviour for sites which did not declare the rotation conclusive', () => {
        // Étangibilité: an undeclared site keeps exactly the plan it had before this change.
        expect(PlanStalledChallengeReload({ ...CHALLENGED, freshClearance: true })).toBe('reload');
        expect(PlanStalledChallengeReload({ ...CHALLENGED, freshClearance: true, freshClearanceIsConclusive: false })).toBe('reload');
    });
});

describe('HasRenderedChallengeControl', () => {

    it('Should count a Turnstile frame mounted in a closed shadow root when the site declared it', () => {
        // Measured on JapScan: `document.querySelectorAll('iframe')` is empty, `element.shadowRoot`
        // is null, only the hidden cf-turnstile-response input remains — and the widget document
        // (`…/turnstile/f/…`) is the only trace it exists at all.
        expect(HasRenderedChallengeControl({ widget: false, turnstileFrame: 1, closedShadowRootWidget: true })).toBe(true);
    });

    it('Should ignore that frame for a site which did not declare a closed shadow root', () => {
        // Étangibilité: every other connector keeps reading the frame inventory as before, so a
        // managed challenge on another site still reloads as documented.
        expect(HasRenderedChallengeControl({ widget: false, turnstileFrame: 2, closedShadowRootWidget: false })).toBe(false);
    });

    it('Should accept an observed control or a structural selector hit whatever the declaration', () => {
        expect(HasRenderedChallengeControl({ widget: true, turnstileFrame: 0, closedShadowRootWidget: false })).toBe(true);
        expect(HasRenderedChallengeControl({ widget: false, turnstileFrame: 0, selectorHit: true, closedShadowRootWidget: false })).toBe(true);
        expect(HasRenderedChallengeControl({ widget: false, turnstileFrame: 0, closedShadowRootWidget: true })).toBe(false);
    });
});
