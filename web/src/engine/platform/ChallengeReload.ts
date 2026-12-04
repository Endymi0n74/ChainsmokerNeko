/**
 * Per-site declarations of the Cloudflare challenge capabilities a connector may claim.
 *
 * Two behaviours are dangerous to apply to every site, so the connector which owns a site has
 * to declare them explicitly:
 * - reloading a challenge document which stopped updating, because a reload resets an
 *   interactive widget and produces an endless reload loop;
 * - accepting a content proof while the window still displays the interstitial, which is the
 *   case when a managed challenge issues a valid `cf_clearance` without ever redirecting: the
 *   window keeps showing the interstitial while the session is already unlocked.
 *
 * The platform applies neither by default, and a declaration only covers the sites of the
 * connector which made it: fixing one site can never change another site's challenge handling.
 */

/** Reloads a stalled challenge document may get before the window is left to the user. */
export const DEFAULT_STALLED_RELOAD_BUDGET = 3;

interface StalledChallengePolicy {
    /** Hostname pattern declared by the connector which owns the site. */
    hostname: RegExp;
    /** Reloads its stalled challenge may get (see {@link DEFAULT_STALLED_RELOAD_BUDGET}). */
    reloads: number;
}

const policies: StalledChallengePolicy[] = [];
const forkHandlingPolicies: RegExp[] = [];

/**
 * Register the given hostname pattern as eligible for the stalled-challenge reload.
 *
 * The reload budget belongs to this declaration: a site whose managed challenge loops on every
 * reload declares a smaller one, instead of the platform recognising its hostname to protect it.
 * @param hostname - Pattern of the sites opting in.
 * @param reloads - Reloads allowed before the window is left alone.
 */
export function AddStalledChallengeReload(hostname: RegExp, reloads: number = DEFAULT_STALLED_RELOAD_BUDGET): void {
    policies.push({ hostname, reloads });
    AddForkChallengeHandling(hostname);
}

/**
 * Register a site that needs the fork's challenge handling instead of the upstream flow.
 */
export function AddForkChallengeHandling(hostname: RegExp): void {
    forkHandlingPolicies.push(hostname);
}

/**
 * Check whether the given URL belongs to a site that opted into the reload.
 */
export function ShouldReloadStalledChallenge(url: string): boolean {
    return policies.some(policy => policy.hostname.test(url));
}

/**
 * Number of stalled-challenge reloads the given URL's site declared (0 when it opted out).
 */
export function StalledChallengeReloadBudget(url: string): number {
    return policies.find(policy => policy.hostname.test(url))?.reloads ?? 0;
}

/**
 * Check whether the given URL needs the fork-specific challenge handling.
 */
export function ShouldUseForkChallengeHandling(url: string): boolean {
    return forkHandlingPolicies.some(pattern => pattern.test(url));
}

/** Sites which declared that their challenge interstitial can outlive the release. */
const retainedInterstitialPolicies: RegExp[] = [];

/**
 * Declare that the given site keeps displaying its challenge interstitial after Cloudflare
 * released the request, i.e. that the window shows the interstitial while the session is
 * already unlocked (see the managed challenge described above).
 *
 * Without this declaration a displayed interstitial forbids the resolution, whatever the
 * content probe observed (see `EvaluateChallengeRound`); with it, a clean proof resolves the
 * round even though the window still shows the interstitial.
 * @param hostname - Pattern of the sites opting in.
 */
export function AddInterstitialRetainedAfterRelease(hostname: RegExp): void {
    retainedInterstitialPolicies.push(hostname);
}

/**
 * Check whether the given URL's site declared that its interstitial can outlive the release of
 * the request (see {@link AddInterstitialRetainedAfterRelease}).
 */
export function IsInterstitialRetainedAfterRelease(url: string): boolean {
    return retainedInterstitialPolicies.some(pattern => pattern.test(url));
}

/** Sites whose challenge control mounts its frame inside a closed shadow root. */
const closedShadowRootWidgetPolicies: RegExp[] = [];

/**
 * Declare that the given site mounts its challenge control (Turnstile) inside a **closed** shadow
 * root.
 *
 * Such a control is invisible to every DOM query: a closed root returns `null` for
 * `element.shadowRoot`, its `iframe` never appears in the light DOM, and only the hidden
 * `cf-turnstile-response` input remains. The platform could therefore never tell a page whose
 * widget waits for a click from a page which rendered none, and the stalled-challenge reload reset
 * the very challenge the user was solving. For a declared site, the widget frame recorded in the
 * resource timeline is accepted as proof that a control is mounted.
 * @param hostname - Pattern of the sites opting in.
 */
export function AddClosedShadowRootWidget(hostname: RegExp): void {
    closedShadowRootWidgetPolicies.push(hostname);
}

/** Check whether the given URL's site declared a closed-shadow-root challenge control. */
export function HasClosedShadowRootWidget(url: string): boolean {
    return closedShadowRootWidgetPolicies.some(pattern => pattern.test(url));
}

/** Sites where a clearance rotated by the challenge document itself proves it is solved. */
const conclusiveClearanceRotationPolicies: RegExp[] = [];

/**
 * Declare that a `cf_clearance` rotated by the challenge document **itself** means the challenge is
 * solved, and that this document must never be reloaded afterwards.
 *
 * This is the "solved but never redirected" stall: Cloudflare issues a new clearance while the
 * interstitial stays on screen. Reloading is destructive there — it tears down the document whose
 * validation a human just completed and the challenge comes back, which is the reported loop. A
 * site which does not declare it keeps the previous behaviour (one reload, gated by the render
 * grace).
 * @param hostname - Pattern of the sites opting in.
 */
export function AddConclusiveClearanceRotation(hostname: RegExp): void {
    conclusiveClearanceRotationPolicies.push(hostname);
}

/** Check whether a clearance rotated by the current document is conclusive for the given URL. */
export function IsClearanceRotationConclusive(url: string): boolean {
    return conclusiveClearanceRotationPolicies.some(pattern => pattern.test(url));
}
