import { Tags } from '../Tags';
import icon from './JapScan.webp';
import { DecoratableMangaScraper, type Manga, Chapter, Page, type MangaPlugin } from '../providers/MangaPlugin';
import * as Common from './decorators/Common';
import { AddAntiScrapingDetection, FetchRedirection } from '../platform/AntiScrapingDetection';
import { AddStalledChallengeReload } from '../platform/ChallengeReload';
import { FetchWindowScript } from '../platform/FetchProvider';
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
// the interstitial (the same stall documented for CrunchyScan in CLOUDFLARE.md §7): without
// the opt-in reload every extraction window pins on "Just a moment..." until its timeout.
// `AddStalledChallengeReload` also registers the fork challenge handling (it chains both).
AddStalledChallengeReload(JAPSCAN_CHALLENGE_POLICY);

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
 * demandent maintenant la même fenêtre visible, une seule fois par
 * {@link SESSION_WARMUP_TTL_MS} (voir {@link ShouldWarmUp}).
 */

/** Budget de la fenêtre de défi [ms], aligné sur celui de la reprise de challenge du moteur. */
export const SESSION_WARMUP_BUDGET_MS = 180_000;
/** Temps laissé à Cloudflare pour peindre son interstitiel avant l'exécution du script [ms]. */
export const SESSION_WARMUP_SETTLE_MS = 3_000;
/** Durée de validité d'une résolution réussie : aucune fenêtre rouverte pendant ce délai [ms]. */
export const SESSION_WARMUP_TTL_MS = 30 * 60_000;
/** Délai avant de retenter après un échec, pour ne pas ouvrir une fenêtre à chaque action [ms]. */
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
        await this.#drm.Initialize(this.URI);
        // Même convention que les autres connecteurs protégés par Cloudflare (CrunchyScan,
        // KuManga) : c'est l'initialisation qui déclenche la validation. Elle est atteinte par
        // le premier usage du site, y compris un clic sur un favori
        // (Manga.Update → MangaPlugin.Initialize → ici).
        await this.WarmUpSession();
    }

    public override async FetchMangas(provider: MangaPlugin): Promise<Manga[]> {
        return [
            ... await Common.FetchMangasMultiPageCSS.call(this, provider, 'div.mangas-list div.manga-block a', Common.PatternLinkGenerator('/mangas/?p={page}', 1, 1, 500), 2500),
            ... await Common.FetchMangasMultiPageCSS.call(this, provider, 'div.mangas-list div.manga-block a', Common.PatternLinkGenerator('/bds/?p={page}', 1, 1, 500), 2500),
        ];
    }

    /**
     * Ouvre la fenêtre de défi une fois par session, pour qu'un clic sur un favori valide
     * Cloudflare lui-même au lieu d'exiger un passage par la liste des plugins.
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
        console.log('[JapScan] session warm-up: opening the challenge window');
        try {
            // Signature réelle : FetchWindowScript(request, script, delay, timeout, show).
            // La fenêtre doit être visible (show = true) : Cloudflare ne délivre `cf_clearance`
            // que dans une fenêtre affichée, et l'interstitiel JapScan n'apparaît qu'après le
            // chargement — une fenêtre cachée se refermait donc avant lui. `delay` (3 s) est
            // appliqué après le `Show()` interne (qui attend déjà 1,5 s) ; `timeout` (180 s,
            // même budget que `CHALLENGE_RECOVERY_BUDGET`) ne borne que la phase de
            // classification, car dès qu'un défi est classé Interactive le moteur remplace le
            // minuteur par sa propre fenêtre de résolution (150 s). Fermer la fenêtre n'émet
            // aucun événement : la promesse ne se dénoue qu'à ce minuteur, d'où le catch
            // ci-dessous — la liste des chapitres et le lecteur ont chacun leur propre fenêtre.
            await FetchWindowScript<void>(new Request(new URL('/mangas/?p=1', this.URI)), 'true', SESSION_WARMUP_SETTLE_MS, SESSION_WARMUP_BUDGET_MS, true);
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
        return links.map(link => new Page(this, chapter, new URL(link), { Referer: referer }));
    }
}
