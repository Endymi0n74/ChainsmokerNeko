import { Tags } from '../Tags';
import icon from './JapScan.webp';
import { DecoratableMangaScraper, type Manga, Chapter, Page, type MangaPlugin } from '../providers/MangaPlugin';
import * as Common from './decorators/Common';
import { AddAntiScrapingDetection, FetchRedirection } from '../platform/AntiScrapingDetection';
import { AddClosedShadowRootWidget, AddConclusiveClearanceRotation, AddInterstitialRetainedAfterRelease, AddStalledChallengeReload } from '../platform/ChallengeReload';
import { FetchHTML } from '../platform/FetchProvider';
import { ExtractPagesFromReader } from './JapScan.Extract';
import { DRMProvider } from './JapScan.DRM';
import { TaskPool, Priority } from '../taskpool/TaskPool';
import { RateLimit } from '../taskpool/RateLimit';

/**
 * Connecteur JapScan : catalogue CSS, fiche, et liste des chapitres via la fenêtre du
 * fournisseur DRM (`CreateChapterList`) — les liens de chapitres n'existent pas dans le
 * HTML brut de la fiche manga, le site les injecte. Les pages sont extraites du lecteur
 * (`JapScan.Extract.ts`).
 *
 * La détection anti-bot du site (`#jc-overlay`) et l'opt-in de rechargement de challenge
 * Cloudflare sont enregistrés ici pour l'origine `japscan.*`.
 */

/**
 * JapScan's own anti-bot (the "Glisse pour remettre dans l'ordre" puzzle) is announced by
 * `window.__captcha.needed === true` BEFORE its `#jc-overlay` node is rendered, so both states
 * must be detected: otherwise the reader window is never shown and the page stays locked.
 *
 * The overlay node LINGERS in the DOM after the puzzle was solved (it is only hidden by CSS) —
 * documented in `JapScan.Extract.ts` and in CHANGELOG 3.0.3 ("the overlay can persist in the DOM
 * after resolution"). Testing mere existence therefore reported "challenge" forever:
 * `CheckAntiScrapingDetection` never returned `None`, so `cleared` never became true in
 * `PollForChallengeResolution` (it requires `antiScraping === None`), every window ended on a
 * 150 s timeout and the caller re-opened it — the visible "loop" when validating.
 *
 * Once the node exists its VISIBILITY is authoritative: falling through to `__captcha.needed`
 * would keep the classification stuck if that flag is not reset on solve, which is exactly the
 * loop being fixed here. The pre-render announcement still works because the node does not exist
 * yet at that point. `JapScan.Extract.ts` (`isBlocked`) keeps its own fall-through so the scroll
 * loop stays paused until the site declares itself done.
 */
export const JAPSCAN_CHALLENGE_POLICY = /^https:\/\/(?:www\.)?japscan\.[a-z]{2,4}(?:\/|$)/;

export const JAPSCAN_CHALLENGE_DETECTION_SCRIPT = `
    (() => {
        try {
            const overlay = document.querySelector('#jc-overlay');
            let answer = false;
            let reason = '';
            if (overlay) {
                // Present: only a rendered overlay blocks. Once it is hidden by CSS the
                // puzzle was solved, whatever window.__captcha.needed still says.
                const style = window.getComputedStyle(overlay);
                answer = style.display !== 'none'
                    && style.visibility !== 'hidden'
                    && parseFloat(style.opacity) > 0
                    && overlay.offsetHeight > 0;
                reason = 'overlay:' + (answer ? 'visible' : 'hidden');
            } else {
                // Absent: the site may only be announcing the puzzle so far.
                answer = !!(window.__captcha && window.__captcha.needed === true);
                reason = 'captcha:' + (answer ? 'needed' : 'absent');
            }
            // Relayed into the host console by the [KUMO] prefix filter, next to the poll
            // trace: the trace reported site=Interactive while the widget probe saw neither
            // an overlay node nor a captcha flag in the same document, so the branch which
            // decided the classification has to name itself.
            try {
                console.warn('[KUMO] JapScanChallenge ' + reason + (answer ? ' -> Interactive' : ' -> None'));
            } catch (error) {
                // Diagnostics must never be able to break the detection itself.
            }
            return answer;
        } catch { return false; }
    })()
`;

AddAntiScrapingDetection(async invoke => {
    const result = await invoke<boolean>(JAPSCAN_CHALLENGE_DETECTION_SCRIPT);
    return result ? FetchRedirection.Interactive : undefined;
}, JAPSCAN_CHALLENGE_POLICY);
// Cloudflare's managed challenge on JapScan issues a fresh cf_clearance but never redirects
// the interstitial (the stall documented in CLOUDFLARE.md §7): without the opt-in reload every
// extraction window pins on "Just a moment..." until its timeout. The declaration carries the
// default reload budget and also registers the fork challenge handling (it chains both).
// The two declarations below bound it: once the site solved the challenge itself, reloading it
// is exactly what cancels the validation (see AddConclusiveClearanceRotation).
AddStalledChallengeReload(JAPSCAN_CHALLENGE_POLICY);

// Same cause, other symptom: once Cloudflare releases the request, JapScan's interstitial is
// never replaced, so the window keeps showing "Just a moment..." while the session is already
// unlocked. The platform forbids resolving on a displayed interstitial by default, so the
// connector declares that here a clean content proof is the resolution.
AddInterstitialRetainedAfterRelease(JAPSCAN_CHALLENGE_POLICY);

// Cloudflare's challenge page mounts its Turnstile control inside a CLOSED shadow root on this
// site: `document.querySelectorAll('iframe')` finds nothing, `element.shadowRoot` is null and
// only the hidden `cf-turnstile-response` input remains. The platform therefore read the page
// as "no control rendered" and reloaded it every 12 s, wiping the click in progress — the
// reported "je valide et ça revient". The declaration lets the resource timeline
// (`challenges.cloudflare.com/…/turnstile/f/…`) count as a rendered control.
AddClosedShadowRootWidget(JAPSCAN_CHALLENGE_POLICY);

// A `cf_clearance` rotated by the challenge document itself means the challenge is solved here:
// Cloudflare issues the cookie without ever redirecting the interstitial (CLOUDFLARE.md §7).
// Reloading that document afterwards tears down the solved challenge and it comes back, so the
// stalled-reload check must stand down as soon as this document rotated the clearance.
AddConclusiveClearanceRotation(JAPSCAN_CHALLENGE_POLICY);

/**
 * Résolution Cloudflare déclenchée par l'ouverture d'un favori.
 *
 * Jusqu'ici le défi ne se résolvait qu'en passant par la liste des plugins : la mise à jour
 * de son catalogue ouvre la fenêtre de défi, dont le `cf_clearance` reste ensuite dans la
 * session partagée. Un clic sur un favori JapScan n'ouvrait aucune fenêtre visible : la
 * liste des chapitres revenait vide (403 `cf-mitigated: challenge`) et il fallait d'abord
 * passer par le plugin.
 *
 * Les points d'entrée d'une lecture (Initialize, fiche par URL, liste des chapitres)
 * refont maintenant la requête du parcours plugin (c'est le moteur qui ouvre la fenêtre de
 * défi et rejoue la requête), une seule fois par {@link SESSION_WARMUP_TTL_MS} (voir
 * {@link ShouldWarmUp}).
 */

/** Durée de validité d'une résolution réussie : aucune nouvelle requête pendant ce délai [ms]. */
export const SESSION_WARMUP_TTL_MS = 30 * 60_000;
/** Délai avant de retenter après un échec, pour ne pas relancer une résolution à chaque action [ms]. */
export const SESSION_WARMUP_RETRY_MS = 60_000;

/**
 * Whether the challenge window must be opened again: never resolved yet, resolution older than
 * {@link SESSION_WARMUP_TTL_MS}, and no failure younger than {@link SESSION_WARMUP_RETRY_MS}.
 * @param resolvedAt - Timestamp [ms] of the last successful resolution, `undefined` if none
 * @param failedAt - Timestamp [ms] of the last failed warm-up, `undefined` if none
 * @param now - Current timestamp [ms]
 */
export function ShouldWarmUp(resolvedAt: number | undefined, failedAt: number | undefined, now: number): boolean {
    if (failedAt !== undefined && now - failedAt < SESSION_WARMUP_RETRY_MS) {
        return false;
    }
    return resolvedAt === undefined || now - resolvedAt >= SESSION_WARMUP_TTL_MS;
}

@Common.ImageAjax(true)
export default class extends DecoratableMangaScraper {

    // JapScan présente un challenge interactif (#jc-overlay) qui exige une vraie
    // fenêtre visible — la vérification silencieuse saute donc ce site.
    public override readonly RequiresVisibleBrowserWindow = true;

    readonly #drm = new DRMProvider();
    private readonly chaptersTaskPool = new TaskPool(1, new RateLimit(4, 1));

    /** Moment de la dernière résolution Cloudflare réussie. */
    #warmResolvedAt: number | undefined;
    /** Moment du dernier échec de résolution (garde anti-rafale de fenêtres). */
    #warmFailedAt: number | undefined;
    /** Résolution en cours, partagée par les appels concurrents (plusieurs favoris ouverts). */
    #warmUpInFlight: Promise<void> | undefined;

    public override ValidateMangaURL(url: string): boolean {
        try {
            const u = new URL(url);
            if (!JAPSCAN_CHALLENGE_POLICY.test(`${u.origin}/`)) return false;
            const p = u.pathname.split('/').filter(Boolean);
            return p.length >= 2 && ['manga', 'manhwa', 'bd'].includes(p[0]);
        } catch {
            return false;
        }
    }

    public override async FetchManga(provider: MangaPlugin, url: string): Promise<Manga> {
        // L'ajout d'une URL (TryGetEntry) lit la fiche directement, sans liste de chapitres :
        // c'est le seul autre chemin de lecture qui ne passe pas par FetchChapters.
        await this.WarmUpSession();
        const uri = new URL(url);
        const p = uri.pathname.split('/').filter(Boolean);
        const np = p.length >= 2 ? '/' + p[0] + '/' + p[1] + '/' : uri.pathname;
        const nu = new URL(np, uri.origin);
        return Common.FetchMangaCSS.call(this, provider, nu.href, '#main div.card-body h1', (head: HTMLHeadingElement | null) => ({
            id: np,
            title: head?.innerText?.replace(/man[gh][wu]?a\s+/i, '')?.trim() ?? ''
        }));
    }

    public constructor() {
        super('japscan', 'JapScan', 'https://www.japscan.foo', Tags.Media.Manga, Tags.Media.Manhwa, Tags.Media.Manhua, Tags.Language.French, Tags.Source.Aggregator);
    }

    public override get Icon(): string {
        return icon;
    }

    public override async Initialize(): Promise<void> {
        // Même convention que les autres connecteurs protégés par Cloudflare (CrunchyScan,
        // KuManga) : c'est l'initialisation qui déclenche la validation. Elle est atteinte par
        // le premier usage du site, y compris un clic sur un favori
        // (Manga.Update → MangaPlugin.Initialize → ici).
        //
        // Le warm-up passe AVANT l'amorçage DRM : `DRMProvider.Initialize` ouvre une fenêtre sur
        // une page factice (`/manga/-/`, slug volontairement bidon) qui ne sert qu'à amorcer la
        // session. En session froide, cette fenêtre recevait donc le défi Cloudflare à la place du
        // catalogue, et son échec condamnait toute l'initialisation : la liste des chapitres
        // n'était jamais demandée, l'utilisateur validait une page sans contenu et le clic
        // semblait « revenir ». `/mangas/?p=1` est la requête conçue pour franchir le défi.
        await this.WarmUpSession();
        await this.PrimeDRM();
    }

    /**
     * Amorce la session du module DRM, sur une session déjà passée par le warm-up.
     *
     * `DRMProvider.Initialize` ne fait que charger une page same-origin dans une fenêtre, sans
     * script ni valeur de retour : c'est un amorçage de cookies. Il a été mesuré que
     * `CreateChapterList` réussit sans lui, donc son échec ne doit jamais condamner le parcours —
     * un défi non franchi sur cette page factice n'est pas un motif de renvoyer vers le plugin.
     */
    private async PrimeDRM(): Promise<void> {
        // L'URL est construite dans le module DRM (`/manga/-/`, valeur constante de son
        // amorçage) : la nommer ici est ce qui distingue cette requête d'un favori cassé dans
        // `diagnostics.log`, où elle n'apparaissait que comme
        // `redirect: Interactive url: …/manga/-/`.
        console.warn(`[JapScan] DRM priming window: ${new URL('/manga/-/', this.URI).href}`);
        try {
            await this.#drm.Initialize(this.URI);
        } catch (error) {
            console.warn('[JapScan] DRM priming failed, continuing without it:', error?.message ?? error);
        }
    }

    public override async FetchMangas(provider: MangaPlugin): Promise<Manga[]> {
        return [
            ... await Common.FetchMangasMultiPageCSS.call(this, provider, 'div.mangas-list div.manga-block a', Common.PatternLinkGenerator('/mangas/?p={page}', 1, 1, 500), 2500),
            ... await Common.FetchMangasMultiPageCSS.call(this, provider, 'div.mangas-list div.manga-block a', Common.PatternLinkGenerator('/bds/?p={page}', 1, 1, 500), 2500),
        ];
    }

    /**
     * Résout Cloudflare une fois par session, pour qu'un clic sur un favori valide le défi
     * lui-même au lieu d'exiger un passage par la liste des plugins.
     * Un échec n'est pas bloquant : la liste des chapitres et la fenêtre du lecteur retentent
     * chacune leur propre classification du challenge.
     */
    private async WarmUpSession(): Promise<void> {
        if (!ShouldWarmUp(this.#warmResolvedAt, this.#warmFailedAt, Date.now())) {
            return;
        }
        if (!this.#warmUpInFlight) {
            this.#warmUpInFlight = this.RunWarmUp().finally(() => { this.#warmUpInFlight = undefined; });
        }
        await this.#warmUpInFlight;
    }

    private async RunWarmUp(): Promise<void> {
        const startedAt = Date.now();
        console.log('[JapScan] session warm-up: requesting the catalogue through the challenge recovery');
        try {
            // Même mécanique que le parcours plugin (Plugins → JapScan → catalogue), à la
            // ligne près : une requête ordinaire ; quand Cloudflare la rejette, le moteur
            // ouvre la fenêtre de défi, attend que la clearance arrive, puis rejoue la requête
            // (Fetch → RecoverFromChallenge → retry). Rien de spécifique au connecteur, donc
            // rien qui puisse diverger du parcours qui fonctionne réellement.
            const document = await FetchHTML(new Request(new URL('/mangas/?p=1', this.URI)));
            // Preuve que la session est utilisable : c'est bien le catalogue qui a été servi,
            // pas l'interstitiel. Sans ce contrôle, un rejeu retombé sur le défi serait compté
            // comme une validation (fenêtre fermée, chapitres vides, et rien pour le dire).
            if (!document.querySelector('div.mangas-list, div.manga-block')) {
                throw new Error('catalogue still served as a Cloudflare interstitial');
            }
            this.#warmResolvedAt = Date.now();
            this.#warmFailedAt = undefined;
            console.log(`[JapScan] session warm-up resolved in ${Date.now() - startedAt}ms`);
        } catch (error) {
            this.#warmFailedAt = Date.now();
            console.warn(`[JapScan] session warm-up failed after ${Date.now() - startedAt}ms:`, error?.message ?? error);
        }
    }

    public override async FetchChapters(manga: Manga): Promise<Chapter[]> {
        // Un favori n'ouvre que cette méthode : c'est donc ici que Cloudflare doit être validé,
        // sans passer par la liste des plugins.
        await this.WarmUpSession();
        return this.chaptersTaskPool.Add(async () => {
            const data = await this.#drm.CreateChapterList(new URL(manga.Identifier, this.URI));
            return data.map(({ id, title }) => new Chapter(this, manga, id, title));
        }, Priority.Normal);
    }

    public override async FetchPages(chapter: Chapter): Promise<Page[]> {
        const referer = new URL(chapter.Identifier, this.URI).href;
        // The visible reader window waits for the puzzle, then collects the pages.
        const { links } = await ExtractPagesFromReader(referer);
        // Résumé émis depuis le renderer de l'application, pas depuis la fenêtre du lecteur :
        // celle-ci est fermée dès que son script rend la main, ce qui perd les dernières lignes
        // de console qu'elle émet — la synthèse `-> N pages` de l'extraction n'est jamais
        // arrivée dans `diagnostics.log` (aucun essai avant 3.0.46 ne la contient).
        console.log(`[JapScan] ${new URL(referer).pathname} -> ${links.length} pages (reader)`);
        return links.map(link => new Page(this, chapter, new URL(link), { Referer: referer }));
    }
}
