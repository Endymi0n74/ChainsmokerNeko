<script lang="ts">
    import { onMount } from 'svelte';
    import { fade } from 'svelte/transition';
    import { Button, Tag, Tile } from 'carbon-components-svelte';

    import {
        ErrorMessage,
        FranimeApiClient,
        IsSupportedPlayer,
        ResolveEpisodeStream
    } from '../../../../engine/franime';
    import type {
        FranimeAnime,
        FranimeEpisode,
        FranimeSeason,
        ResolvedStream
    } from '../../../../engine/franime';
    import { FranimeDownloads } from '../../stores/FranimeDownloads.svelte';

    let animes = $state<FranimeAnime[]>([]);
    let catalogLoading = $state(true);
    let catalogError = $state('');
    let query = $state('');

    let selectedAnime = $state<FranimeAnime | null>(null);
    let selectedSeasonIndex = $state(0);
    let selectedEpisodeIndex = $state(0);
    let selectedLang = $state('');
    let selectedPlayerIndex = $state(0);

    let resolving = $state(false);
    let resolveError = $state('');
    let resolved = $state<ResolvedStream | null>(null);

    const ffmpegStatus = $derived(FranimeDownloads.status);
    const ffmpegChecked = $derived(FranimeDownloads.checked);
    const bridgeAvailable = $derived(FranimeDownloads.bridgeAvailable);
    const download = $derived(FranimeDownloads.download);

    const filteredAnimes = $derived.by(() => {
        const needle = query.trim().toLowerCase();
        if (!needle) {
            return animes;
        }
        return animes.filter(anime => {
            const haystack = [ anime.title, anime.titleO ?? '', ...Object.values(anime.titles ?? {}) ].join(' ').toLowerCase();
            return haystack.includes(needle);
        });
    });
    const seasons = $derived<FranimeSeason[]>(selectedAnime?.saisons ?? []);
    const selectedSeason = $derived<FranimeSeason | null>(seasons[selectedSeasonIndex] ?? null);
    const episodes = $derived<FranimeEpisode[]>(selectedSeason?.episodes ?? []);
    const selectedEpisode = $derived<FranimeEpisode | null>(episodes[selectedEpisodeIndex] ?? null);
    const availableLangs = $derived<string[]>(Object.keys(selectedEpisode?.lang ?? {}));
    const players = $derived<string[]>(selectedEpisode?.lang?.[selectedLang]?.lecteurs ?? []);
    const selectedPlayer = $derived<string>(players[selectedPlayerIndex] ?? '');
    const canResolve = $derived(!resolving && !!selectedAnime && !!selectedEpisode && !!selectedLang && IsSupportedPlayer(selectedPlayer));
    const progressPercent = $derived.by(() => {
        const bytes = download?.progress?.bytes;
        const total = download?.totalBytes;
        if (bytes === undefined || !total || total <= 0) {
            return null;
        }
        return Math.min(100, Math.round(bytes / total * 100));
    });

    onMount(() => {
        FranimeDownloads.Initialize();
        void LoadCatalog();
    });

    async function LoadCatalog(force = false): Promise<void> {
        catalogLoading = true;
        catalogError = '';
        try {
            animes = await FranimeApiClient.LoadCatalog(force);
        } catch (error) {
            catalogError = ErrorMessage(error);
        } finally {
            catalogLoading = false;
        }
    }

    function SyncEpisodeSelection(): void {
        const episode = selectedAnime?.saisons?.[selectedSeasonIndex]?.episodes?.[selectedEpisodeIndex];
        const langs = Object.keys(episode?.lang ?? {});
        selectedLang = langs.includes('vf') ? 'vf' : langs[0] ?? '';
        const lecteurs = episode?.lang?.[selectedLang]?.lecteurs ?? [];
        const firstSupported = lecteurs.findIndex(player => IsSupportedPlayer(player));
        selectedPlayerIndex = firstSupported >= 0 ? firstSupported : 0;
        resolved = null;
        resolveError = '';
    }

    function SelectAnime(anime: FranimeAnime): void {
        selectedAnime = anime;
        selectedSeasonIndex = 0;
        selectedEpisodeIndex = 0;
        SyncEpisodeSelection();
    }

    function PickSeason(index: number): void {
        selectedSeasonIndex = index;
        selectedEpisodeIndex = 0;
        SyncEpisodeSelection();
    }

    function PickEpisode(index: number): void {
        selectedEpisodeIndex = index;
        SyncEpisodeSelection();
    }

    function PickLang(lang: string): void {
        selectedLang = lang;
        const lecteurs = selectedAnime?.saisons?.[selectedSeasonIndex]?.episodes?.[selectedEpisodeIndex]?.lang?.[lang]?.lecteurs ?? [];
        const firstSupported = lecteurs.findIndex(player => IsSupportedPlayer(player));
        selectedPlayerIndex = firstSupported >= 0 ? firstSupported : 0;
        resolved = null;
        resolveError = '';
    }

    function PickPlayer(index: number): void {
        selectedPlayerIndex = index;
        resolved = null;
        resolveError = '';
    }

    async function Resolve(): Promise<void> {
        if (!selectedAnime || !selectedEpisode || !selectedLang || resolving) {
            return;
        }
        resolving = true;
        resolveError = '';
        resolved = null;
        try {
            resolved = await ResolveEpisodeStream(selectedAnime.id, selectedSeasonIndex, selectedEpisodeIndex, selectedLang, selectedPlayerIndex);
        } catch (error) {
            resolveError = ErrorMessage(error);
        } finally {
            resolving = false;
        }
    }

    function TargetFolder(): string {
        const title = selectedAnime?.title ?? 'Inconnu';
        return `FRAnime/${title}/Saison ${selectedSeasonIndex + 1}`;
    }

    function TargetFileName(): string {
        const season = String(selectedSeasonIndex + 1).padStart(2, '0');
        const episode = String(selectedEpisodeIndex + 1).padStart(2, '0');
        const suffix = [ selectedLang.toUpperCase(), resolved?.host ?? 'flux' ].filter(Boolean).join(' - ');
        return `S${season}E${episode} - ${suffix}.mp4`;
    }

    async function StartDownload(): Promise<void> {
        if (!resolved || download?.running) {
            return;
        }
        await FranimeDownloads.Start(resolved.url, TargetFolder(), TargetFileName(), resolved.sizeBytes);
    }

    async function CancelDownload(): Promise<void> {
        await FranimeDownloads.Cancel();
    }

    function PosterURL(anime: FranimeAnime): string | undefined {
        const raw = anime.affiche_small || anime.affiche;
        if (!raw) {
            return undefined;
        }
        if (/^https?:\/\//i.test(raw)) {
            return raw;
        }
        return raw.startsWith('/') ? `https://franime.fr${raw}` : undefined;
    }

    function LangLabel(lang: string): string {
        const normalized = lang.toLowerCase();
        if (normalized === 'vf') {
            return 'VF';
        }
        if (normalized === 'vo') {
            return 'VO';
        }
        if (normalized === 'vostfr') {
            return 'VOSTFR';
        }
        return lang.toUpperCase();
    }

    function FormatBytes(bytes?: number): string {
        if (bytes === undefined || !Number.isFinite(bytes)) {
            return '—';
        }
        const units = [ 'o', 'Ko', 'Mo', 'Go' ];
        let value = bytes;
        let unit = 0;
        while (value >= 1024 && unit < units.length - 1) {
            value /= 1024;
            unit++;
        }
        return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
    }

    function FormatDuration(seconds?: number): string {
        if (seconds === undefined || !Number.isFinite(seconds)) {
            return '—';
        }
        const total = Math.max(0, Math.floor(seconds));
        const hours = Math.floor(total / 3600);
        const minutes = Math.floor(total % 3600 / 60);
        const rest = total % 60;
        const pad = (part: number) => String(part).padStart(2, '0');
        return hours > 0 ? `${hours}:${pad(minutes)}:${pad(rest)}` : `${minutes}:${pad(rest)}`;
    }
</script>

<div id="franimepage" in:fade>
    <Tile class="border franime-header">
        <div class="header-line">
            <h3>FRAnime</h3>
            {#if ffmpegChecked}
                {#if ffmpegStatus?.available}
                    <Tag type="green">ffmpeg prêt</Tag>
                {:else}
                    <Tag type="red">ffmpeg introuvable</Tag>
                {/if}
            {/if}
        </div>
        <p>
            Catalogue, épisodes et résolution des flux des lecteurs <strong>uqload</strong>,
            <strong>filemoon</strong> et <strong>sendvid</strong>, puis téléchargement avec le ffmpeg embarqué.
        </p>
        {#if ffmpegChecked && ffmpegStatus}
            {#if ffmpegStatus.available}
                <p class="meta">
                    {ffmpegStatus.version ?? 'ffmpeg'} — dossier de destination :
                    <code>{ffmpegStatus.downloadDirectory}</code>
                </p>
            {:else if bridgeAvailable}
                <p class="notice error">{ffmpegStatus.error ?? 'ffmpeg est introuvable.'}</p>
            {:else}
                <p class="meta">Téléchargement indisponible hors variante Rust (résolution disponible).</p>
            {/if}
        {/if}
    </Tile>

    <div class="franime-layout">
        <Tile class="border catalog">
            <div class="catalog-head">
                <h4>Catalogue</h4>
                <Button size="small" kind="ghost" disabled={catalogLoading} onclick={() => LoadCatalog(true)}>Actualiser</Button>
            </div>
            <input class="search" type="search" placeholder="Rechercher un anime…" bind:value={query} aria-label="Rechercher un anime" />
            {#if catalogLoading}
                <p class="meta">Chargement du catalogue FRAnime…</p>
            {:else if catalogError}
                <div class="notice error">
                    <p>{catalogError}</p>
                    <Button size="small" kind="tertiary" onclick={() => LoadCatalog(true)}>Réessayer</Button>
                </div>
            {:else}
                <p class="meta">{filteredAnimes.length} anime{filteredAnimes.length > 1 ? 's' : ''}</p>
                <div class="anime-list">
                    {#each filteredAnimes as anime (anime.id)}
                        <button type="button" class="anime-item" class:active={selectedAnime?.id === anime.id} onclick={() => SelectAnime(anime)}>
                            {#if PosterURL(anime)}
                                <img src={PosterURL(anime)} alt="" loading="lazy" />
                            {:else}
                                <span class="poster-empty" aria-hidden="true">{anime.title.slice(0, 1).toUpperCase()}</span>
                            {/if}
                            <span class="anime-title" title={anime.title}>{anime.title}</span>
                        </button>
                    {/each}
                </div>
            {/if}
        </Tile>

        <Tile class="border details">
            {#if !selectedAnime}
                <p class="meta">Sélectionnez un anime dans le catalogue pour afficher ses saisons et épisodes.</p>
            {:else}
                <div class="anime-head">
                    <h4>{selectedAnime.title}</h4>
                    <div class="tags">
                        {#if selectedAnime.format}<Tag type="outline">{selectedAnime.format}</Tag>{/if}
                        {#if selectedAnime.status}<Tag type="outline">{selectedAnime.status}</Tag>{/if}
                        {#if selectedAnime.note}<Tag type="outline">{selectedAnime.note}</Tag>{/if}
                    </div>
                </div>
                {#if selectedAnime.titleO}
                    <p class="meta">{selectedAnime.titleO}</p>
                {/if}
                {#if selectedAnime.description}
                    <p class="description">{selectedAnime.description}</p>
                {/if}

                {#if seasons.length === 0}
                    <p class="notice error">Aucune saison disponible pour cet anime.</p>
                {:else}
                    <h5>Saisons</h5>
                    <div class="chips">
                        {#each seasons as season, index (index)}
                            <button type="button" class="chip" class:active={selectedSeasonIndex === index} onclick={() => PickSeason(index)}>
                                {season.title || `Saison ${index + 1}`}
                            </button>
                        {/each}
                    </div>

                    {#if episodes.length === 0}
                        <p class="meta">Aucun épisode dans cette saison.</p>
                    {:else}
                        <h5>Épisodes</h5>
                        <div class="episodes">
                            {#each episodes as _episode, index (index)}
                                <button type="button" class="chip small" class:active={selectedEpisodeIndex === index} onclick={() => PickEpisode(index)}>
                                    {index + 1}
                                </button>
                            {/each}
                        </div>
                        <p class="meta">
                            {selectedEpisode?.title || `Épisode ${selectedEpisodeIndex + 1}`} ({selectedEpisodeIndex + 1} / {episodes.length})
                        </p>

                        <h5>Langue</h5>
                        {#if availableLangs.length === 0}
                            <p class="meta">Aucune langue disponible pour cet épisode.</p>
                        {:else}
                            <div class="chips">
                                {#each availableLangs as lang (lang)}
                                    <button type="button" class="chip" class:active={selectedLang === lang} onclick={() => PickLang(lang)}>
                                        {LangLabel(lang)}
                                    </button>
                                {/each}
                            </div>

                            <h5>Lecteurs</h5>
                            {#if players.length === 0}
                                <p class="meta">Aucun lecteur pour cette langue.</p>
                            {:else}
                                <div class="chips">
                                    {#each players as player, index (index)}
                                        <button
                                            type="button"
                                            class="chip"
                                            class:active={selectedPlayerIndex === index}
                                            class:unsupported={!IsSupportedPlayer(player)}
                                            disabled={!IsSupportedPlayer(player)}
                                            title={IsSupportedPlayer(player) ? player : `${player} (non supporté)`}
                                            onclick={() => PickPlayer(index)}
                                        >
                                            {player}{#if !IsSupportedPlayer(player)} · non supporté{/if}
                                        </button>
                                    {/each}
                                </div>
                                <div class="actions">
                                    <Button size="small" kind="primary" disabled={!canResolve} onclick={Resolve}>
                                        {resolving ? 'Résolution en cours…' : 'Résoudre le flux'}
                                    </Button>
                                    {#if resolving}
                                        <span class="meta">API FRAnime : une requête toutes les 1,5 s maximum.</span>
                                    {/if}
                                </div>
                                {#if resolveError}
                                    <p class="notice error">{resolveError}</p>
                                {/if}
                            {/if}
                        {/if}
                    {/if}
                {/if}

                {#if resolved}
                    <div class="resolved">
                        <h5>Flux résolu</h5>
                        <p class="meta">
                            Hébergeur : <strong>{resolved.host}</strong>
                            {#if resolved.label && resolved.label !== `${resolved.height}p`}· {resolved.label}{/if}
                            {#if resolved.height}· {resolved.height}p{/if}
                            · {resolved.kind.toUpperCase()}
                            {#if resolved.sizeBytes}· {FormatBytes(resolved.sizeBytes)}{/if}
                        </p>
                        <code class="stream-url">{resolved.url}</code>

                        {#if !bridgeAvailable}
                            <p class="meta">Le téléchargement ffmpeg nécessite la variante Rust de ChainsmokerNeko.</p>
                        {:else if ffmpegStatus && !ffmpegStatus.available}
                            <p class="notice error">{ffmpegStatus.error ?? 'ffmpeg est introuvable.'}</p>
                        {:else}
                            <div class="actions">
                                <Button size="small" kind="primary" disabled={download?.running} onclick={StartDownload}>
                                    Télécharger avec ffmpeg
                                </Button>
                            </div>
                        {/if}

                    </div>
                {/if}
            {/if}

            {#if download}
                <div class="resolved download-panel">
                    <h5>Téléchargement ffmpeg</h5>
                    <p class="meta"><code>{download.folder}/{download.fileName}</code></p>
                    {#if download.running}
                        <progress max="100" value={progressPercent ?? undefined} aria-label="Progression du téléchargement"></progress>
                        <p class="meta">
                            {#if download.progress?.bytes !== undefined}
                                {FormatBytes(download.progress.bytes)}{#if download.totalBytes} / {FormatBytes(download.totalBytes)} ({progressPercent ?? 0} %){/if}
                            {/if}
                            {#if download.progress?.timeSeconds !== undefined}· durée {FormatDuration(download.progress.timeSeconds)}{/if}
                            {#if download.progress?.speed}· vitesse {download.progress.speed}{/if}
                        </p>
                        <div class="actions">
                            <Button size="small" kind="tertiary" onclick={CancelDownload}>Annuler</Button>
                        </div>
                    {:else if download.cancelled}
                        <p class="meta">Téléchargement annulé.</p>
                    {:else if download.error}
                        <p class="notice error">{download.error}</p>
                    {:else if download.outputPath}
                        <p class="notice success">Vidéo enregistrée : <code>{download.outputPath}</code></p>
                    {/if}
                </div>
            {/if}
        </Tile>
    </div>
</div>

<style>
    #franimepage {
        padding: 0.5em;
        display: flex;
        flex-direction: column;
        gap: 1em;
    }
    :global(.franime-header h3) {
        margin: 0;
    }
    .header-line {
        display: flex;
        align-items: center;
        gap: 0.75em;
        flex-wrap: wrap;
    }
    .franime-layout {
        display: grid;
        grid-template-columns: minmax(15em, 22em) 1fr;
        gap: 1em;
        align-items: start;
    }
    @media (max-width: 900px) {
        .franime-layout {
            grid-template-columns: 1fr;
        }
    }
    :global(.catalog) {
        display: flex;
        flex-direction: column;
        gap: 0.5em;
        min-height: 0;
    }
    .catalog-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.5em;
    }
    .catalog-head h4,
    :global(.details h4),
    :global(.details h5) {
        margin: 0;
    }
    :global(.details h5) {
        margin-top: 1em;
        margin-bottom: 0.35em;
    }
    .search {
        width: 100%;
        padding: 0.45em 0.6em;
        background-color: var(--cds-field-01);
        color: var(--cds-text-01);
        border: none;
        border-bottom: 1px solid var(--cds-border-strong-01);
        font: inherit;
    }
    .anime-list {
        display: flex;
        flex-direction: column;
        gap: 0.2em;
        max-height: 65vh;
        overflow-y: auto;
        padding-right: 0.2em;
    }
    .anime-item {
        display: flex;
        align-items: center;
        gap: 0.6em;
        width: 100%;
        padding: 0.35em 0.5em;
        border: none;
        border-left: 3px solid transparent;
        background: transparent;
        color: var(--cds-text-01);
        text-align: left;
        cursor: pointer;
        font: inherit;
    }
    .anime-item:hover {
        background-color: var(--cds-hover-ui);
    }
    .anime-item.active {
        background-color: var(--cds-hover-ui);
        border-left-color: var(--cds-interactive);
    }
    .anime-item img,
    .poster-empty {
        width: 2.6em;
        height: 3.6em;
        object-fit: cover;
        flex-shrink: 0;
        background-color: var(--cds-ui-03);
    }
    .poster-empty {
        display: flex;
        align-items: center;
        justify-content: center;
        font-weight: 600;
    }
    .anime-title {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .anime-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 0.75em;
        flex-wrap: wrap;
    }
    .tags {
        display: flex;
        gap: 0.35em;
        flex-wrap: wrap;
    }
    .description {
        margin: 0.5em 0 0;
        font-size: 0.9em;
        opacity: 0.85;
        max-height: 6.5em;
        overflow-y: auto;
        white-space: pre-line;
    }
    .meta {
        margin: 0.25em 0;
        font-size: 0.85em;
        opacity: 0.8;
    }
    .chips {
        display: flex;
        gap: 0.35em;
        flex-wrap: wrap;
    }
    .chip {
        padding: 0.3em 0.7em;
        border: 1px solid var(--cds-border-subtle-01);
        background-color: transparent;
        color: var(--cds-text-01);
        cursor: pointer;
        font: inherit;
        font-size: 0.85em;
        border-radius: 0.9em;
    }
    .chip.small {
        padding: 0.2em 0.55em;
        min-width: 2.2em;
    }
    .chip:hover:not(:disabled) {
        background-color: var(--cds-hover-ui);
    }
    .chip.active {
        background-color: var(--cds-interactive);
        border-color: var(--cds-interactive);
        color: #ffffff;
    }
    .chip.unsupported,
    .chip:disabled {
        opacity: 0.45;
        cursor: not-allowed;
        text-decoration: line-through;
    }
    .episodes {
        display: flex;
        gap: 0.3em;
        flex-wrap: wrap;
        max-height: 10em;
        overflow-y: auto;
        padding: 0.15em 0;
    }
    .actions {
        display: flex;
        align-items: center;
        gap: 0.6em;
        flex-wrap: wrap;
        margin-top: 0.9em;
    }
    .notice {
        margin: 0.5em 0;
        padding: 0.5em 0.65em;
        font-size: 0.85em;
        border-left: 3px solid var(--cds-interactive);
        background-color: var(--cds-layer-01);
    }
    .notice.error {
        border-left-color: var(--cds-support-error);
    }
    .notice.success {
        border-left-color: var(--cds-support-success);
    }
    .resolved {
        margin-top: 1em;
        padding-top: 0.75em;
        border-top: 1px solid var(--cds-border-subtle-01);
    }
    .stream-url {
        display: block;
        margin: 0.35em 0;
        padding: 0.4em 0.5em;
        max-height: 4.5em;
        overflow: auto;
        font-size: 0.75em;
        word-break: break-all;
        background-color: var(--cds-layer-01);
    }
    .download-panel progress {
        width: 100%;
        height: 0.6em;
        margin: 0.35em 0;
    }
</style>
