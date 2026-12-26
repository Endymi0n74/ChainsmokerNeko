<script lang="ts">
    import { onMount, tick } from 'svelte';
    import { fade } from 'svelte/transition';
    import { Button, Tag, Tile } from 'carbon-components-svelte';

    import {
        ErrorMessage,
        FranimeApiClient,
        IsSupportedPlayer,
        ResolveEpisodeStream
    } from '../../../../engine/franime';
    import type {
        FfmpegMediaFile,
        FranimeAnime,
        FranimeEpisode,
        FranimeQueueItem,
        FranimeQueueRequest,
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
    let selectedVariantIndex = $state(0);
    let queueNotice = $state('');
    let folderError = $state('');
    let folderNotice = $state('');
    let choosingFolder = $state(false);
    let refreshingMedia = $state(false);
    let playingItem = $state<PlaybackItem | null>(null);
    let playerError = $state('');
    let playerDialog = $state<HTMLDivElement | null>(null);
    let lastFocused: HTMLElement | null = null;

    interface PlaybackItem {
        id: string;
        title: string;
        outputPath: string;
    }

    const ffmpegStatus = $derived(FranimeDownloads.status);
    const ffmpegChecked = $derived(FranimeDownloads.checked);
    const bridgeAvailable = $derived(FranimeDownloads.bridgeAvailable);
    const queueItems = $derived(FranimeDownloads.items);
    const mediaFiles = $derived(FranimeDownloads.mediaFiles);
    const canDownload = $derived(bridgeAvailable && ffmpegStatus?.available === true);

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
    const variants = $derived(resolved?.variants ?? []);
    const selectedVariant = $derived(variants[selectedVariantIndex] ?? null);
    const activeURL = $derived(selectedVariant ? selectedVariant.url : resolved?.url ?? '');
    const activeLabel = $derived(selectedVariant ? selectedVariant.label : resolved?.label);
    const activeHeight = $derived(selectedVariant ? selectedVariant.height : resolved?.height);
    const activeSize = $derived(selectedVariant ? selectedVariant.sizeBytes : resolved?.sizeBytes);
    const activeEstimated = $derived(selectedVariant ? selectedVariant.estimatedSize === true : resolved?.estimatedSize === true);
    const activeQualityLabel = $derived(activeHeight !== undefined ? `${activeHeight}p` : activeLabel);

    onMount(() => {
        FranimeDownloads.Initialize();
        void RefreshMedia();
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
        selectedVariantIndex = 0;
        try {
            resolved = await ResolveEpisodeStream(selectedAnime.id, selectedSeasonIndex, selectedEpisodeIndex, selectedLang, selectedPlayerIndex);
            selectedVariantIndex = 0;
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
        const suffix = [ selectedLang.toUpperCase(), resolved?.host ?? 'flux', activeQualityLabel ].filter(Boolean).join(' - ');
        return `S${season}E${episode} - ${suffix}.mp4`;
    }

    function SelectVariant(index: number): void {
        selectedVariantIndex = index;
    }

    async function EnqueueResolved(): Promise<void> {
        if (!resolved || !selectedAnime || !activeURL) {
            return;
        }
        const added = await FranimeDownloads.Enqueue([ {
            animeId: selectedAnime.id,
            animeTitle: selectedAnime.title,
            seasonIndex: selectedSeasonIndex,
            episodeIndex: selectedEpisodeIndex,
            episodeTitle: selectedEpisode?.title,
            lang: selectedLang,
            playerIndex: selectedPlayerIndex,
            playerName: resolved.host,
            folder: TargetFolder(),
            fileName: TargetFileName(),
            url: activeURL,
            sizeBytes: activeSize,
            qualityHeight: activeHeight,
            qualityLabel: activeQualityLabel
        } ]);
        queueNotice = added > 0 ? 'Épisode ajouté à la file.' : 'Cet épisode est déjà dans la file.';
    }

    async function EnqueueSeason(): Promise<void> {
        if (!selectedAnime) {
            return;
        }
        const list = seasons[selectedSeasonIndex]?.episodes ?? [];
        if (list.length === 0) {
            queueNotice = 'Aucun épisode à ajouter pour cette saison.';
            return;
        }
        const seasonNumber = String(selectedSeasonIndex + 1).padStart(2, '0');
        const folder = `FRAnime/${selectedAnime.title}/Saison ${selectedSeasonIndex + 1}`;
        const qualityHeight = resolved ? activeHeight : undefined;
        const qualityLabel = resolved ? activeQualityLabel : undefined;
        const requests: FranimeQueueRequest[] = [];
        let skipped = 0;
        list.forEach((episode, index) => {
            const langs = Object.keys(episode.lang ?? {});
            const lang = langs.includes(selectedLang) ? selectedLang : langs.includes('vf') ? 'vf' : langs[0] ?? '';
            const lecteurs = lang ? episode.lang?.[lang]?.lecteurs ?? [] : [];
            const playerIndex = lecteurs.findIndex(player => IsSupportedPlayer(player));
            if (!lang || playerIndex < 0) {
                skipped += 1;
                return;
            }
            const player = lecteurs[playerIndex].trim().toLowerCase();
            const episodeNumber = String(index + 1).padStart(2, '0');
            const qualitySuffix = qualityLabel ? ` - ${qualityLabel}` : '';
            requests.push({
                animeId: selectedAnime.id,
                animeTitle: selectedAnime.title,
                seasonIndex: selectedSeasonIndex,
                episodeIndex: index,
                episodeTitle: episode.title,
                lang,
                playerIndex,
                playerName: player,
                folder,
                fileName: `S${seasonNumber}E${episodeNumber} - ${lang.toUpperCase()} - ${player}${qualitySuffix}.mp4`,
                qualityHeight,
                qualityLabel
            });
        });
        const added = await FranimeDownloads.Enqueue(requests);
        const skippedText = skipped > 0 ? ` (${skipped} sans lecteur supporté)` : '';
        if (added > 0) {
            const plural = added > 1 ? 's' : '';
            queueNotice = `${added} épisode${plural} ajouté${plural} à la file${skippedText}.`;
        } else if (skipped > 0) {
            queueNotice = `Aucun épisode ajouté : ${skipped} sans lecteur supporté.`;
        } else {
            queueNotice = 'Les épisodes de cette saison sont déjà dans la file.';
        }
    }

    async function CancelActive(): Promise<void> {
        await FranimeDownloads.CancelActive();
    }

    async function OpenFolder(folder: string): Promise<void> {
        folderError = '';
        try {
            await FranimeDownloads.OpenFolder(folder);
        } catch (error) {
            folderError = ErrorMessage(error);
        }
    }

    async function ChooseFolder(): Promise<void> {
        if (choosingFolder) {
            return;
        }
        choosingFolder = true;
        folderError = '';
        folderNotice = '';
        try {
            const result = await FranimeDownloads.ChooseFolder();
            if (!result.cancelled) {
                folderNotice = 'Dossier de destination enregistré.';
            }
        } catch (error) {
            folderError = ErrorMessage(error);
        } finally {
            choosingFolder = false;
        }
    }

    async function RefreshMedia(): Promise<void> {
        if (refreshingMedia) {
            return;
        }
        refreshingMedia = true;
        try {
            await FranimeDownloads.RefreshMedia();
        } finally {
            refreshingMedia = false;
        }
    }

    function OpenPlayer(id: string, title: string, outputPath: string): void {
        if (!outputPath) {
            return;
        }
        playerError = '';
        lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        playingItem = { id, title, outputPath };
    }

    function PlayItem(item: FranimeQueueItem): void {
        if (!item.outputPath) {
            return;
        }
        const episode = EpisodeLabel(item);
        const title = `${episode} · ${item.animeTitle}${item.episodeTitle ? ` — ${item.episodeTitle}` : ''}`;
        OpenPlayer(item.id, title, item.outputPath);
    }

    function PlayMediaFile(file: FfmpegMediaFile): void {
        OpenPlayer(file.path, file.name, file.path);
    }

    function ClosePlayer(): void {
        playingItem = null;
        playerError = '';
    }

    function MediaURL(path: string): string {
        return `${location.origin}/franime/media?path=${encodeURIComponent(path)}`;
    }

    function ParentFolder(path: string): string {
        const parent = path.replace(/[\\/][^\\/]*$/, '');
        return /^[A-Za-z]:$/.test(parent) ? `${parent}\\` : parent;
    }

    $effect(() => {
        if (!playingItem) {
            return;
        }
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        void tick().then(() => playerDialog?.focus());
        const handler = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                ClosePlayer();
            }
        };
        document.addEventListener('keydown', handler);
        return () => {
            document.removeEventListener('keydown', handler);
            document.body.style.overflow = previousOverflow;
            lastFocused?.focus();
        };
    });

    function EpisodeLabel(item: FranimeQueueItem): string {
        const season = String(item.seasonIndex + 1).padStart(2, '0');
        const episode = String(item.episodeIndex + 1).padStart(2, '0');
        return `S${season}E${episode}`;
    }

    function QueuePercent(item: FranimeQueueItem): number | null {
        const bytes = item.progress?.bytes;
        if (bytes === undefined || !item.totalBytes || item.totalBytes <= 0) {
            return null;
        }
        return Math.min(100, Math.round(bytes / item.totalBytes * 100));
    }

    function QueueQualityLabel(item: FranimeQueueItem): string {
        return item.qualityLabel ?? (item.qualityHeight !== undefined ? `${item.qualityHeight}p` : '');
    }

    function QueueStatusLabel(item: FranimeQueueItem): string {
        switch (item.status) {
            case 'queued':
                return 'En attente';
            case 'resolving':
                return item.attempt > 1
                    ? `Nouvelle tentative ${item.attempt} / ${item.maxAttempts} : résolution d'une nouvelle URL…`
                    : 'Résolution du flux…';
            case 'downloading':
                return item.attempt > 1 ? `Téléchargement (tentative ${item.attempt} / ${item.maxAttempts})` : 'Téléchargement';
            case 'done':
                return 'Terminé';
            case 'cancelled':
                return 'Annulé';
            case 'failed':
                return 'Échec';
        }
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
            <strong>filemoon</strong>, <strong>sendvid</strong> et <strong>vidmoly</strong>, puis téléchargement avec le ffmpeg embarqué.
            Choisis le dossier de destination et lis les vidéos enregistrées dans le lecteur intégré.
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
        {#if ffmpegChecked && bridgeAvailable && ffmpegStatus}
            <div class="actions">
                <Button size="small" kind="secondary" disabled={choosingFolder} onclick={ChooseFolder}>
                    {choosingFolder ? 'Choix du dossier…' : 'Choisir le dossier…'}
                </Button>
                <Button size="small" kind="ghost" onclick={() => OpenFolder('')}>Ouvrir le dossier de destination</Button>
            </div>
        {/if}
        {#if folderNotice}
            <p class="meta">{folderNotice}</p>
        {/if}
        {#if folderError}
            <p class="notice error">{folderError}</p>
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
                        <div class="actions">
                            <h5>Épisodes</h5>
                            <Button size="small" kind="secondary" disabled={!canDownload} onclick={EnqueueSeason}>
                                Ajouter la saison à la file
                            </Button>
                        </div>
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
                            {#if activeLabel && activeLabel !== `${activeHeight}p`}· {activeLabel}{/if}
                            {#if activeHeight}· {activeHeight}p{/if}
                            · {resolved.kind.toUpperCase()}
                            {#if activeSize}· {activeEstimated ? '≈ ' : ''}{FormatBytes(activeSize)}{#if activeEstimated} (estimée){/if}{/if}
                        </p>
                        {#if variants.length > 1}
                            <h5>Qualité</h5>
                            <div class="chips">
                                {#each variants as variant, index (variant.url)}
                                    <button type="button" class="chip" class:active={selectedVariantIndex === index} onclick={() => SelectVariant(index)}>
                                        {variant.label}{#if variant.sizeBytes} · {variant.estimatedSize ? '≈ ' : ''}{FormatBytes(variant.sizeBytes)}{/if}
                                    </button>
                                {/each}
                            </div>
                        {/if}
                        <code class="stream-url">{activeURL}</code>

                        {#if !bridgeAvailable}
                            <p class="meta">Le téléchargement ffmpeg nécessite la variante Rust de ChainsmokerNeko.</p>
                        {:else if ffmpegStatus && !ffmpegStatus.available}
                            <p class="notice error">{ffmpegStatus.error ?? 'ffmpeg est introuvable.'}</p>
                        {:else}
                            <div class="actions">
                                <Button size="small" kind="primary" onclick={EnqueueResolved}>
                                    Ajouter à la file
                                </Button>
                            </div>
                        {/if}

                    </div>
                {/if}
            {/if}

        </Tile>
    </div>

    <Tile class="border download-panel">
        <div class="catalog-head">
            <h4>File de téléchargement</h4>
            {#if queueItems.length > 0}
                <div class="actions">
                    <span class="meta">{queueItems.length} élément{queueItems.length > 1 ? 's' : ''}</span>
                    <Button size="small" kind="ghost" onclick={() => FranimeDownloads.ClearFinished()}>Vider les terminés</Button>
                </div>
            {/if}
        </div>
        {#if queueNotice}
            <p class="meta">{queueNotice}</p>
        {/if}
        {#if queueItems.length === 0}
            <p class="meta">Aucun téléchargement en file. Résous un flux puis « Ajouter à la file », ou utilise « Ajouter la saison à la file ».</p>
        {:else}
            <div class="queue-list">
                {#each queueItems as item (item.id)}
                    <div class="queue-item">
                        <div class="queue-head">
                            <span class="queue-title">
                                {EpisodeLabel(item)} · {item.animeTitle}{#if item.episodeTitle} — {item.episodeTitle}{/if}
                            </span>
                            <span class="meta">{LangLabel(item.lang)} · {item.playerName}{#if QueueQualityLabel(item)} · {QueueQualityLabel(item)}{/if} · {QueueStatusLabel(item)}</span>
                        </div>
                        {#if item.status === 'resolving' || item.status === 'downloading'}
                            {#if item.status === 'downloading'}
                                <progress max="100" value={QueuePercent(item) ?? undefined} aria-label="Progression du téléchargement"></progress>
                                <p class="meta">
                                    {#if item.progress?.bytes !== undefined}
                                        {FormatBytes(item.progress.bytes)}{#if item.totalBytes} / {FormatBytes(item.totalBytes)} ({QueuePercent(item) ?? 0} %){/if}
                                    {/if}
                                    {#if item.progress?.timeSeconds !== undefined}· durée {FormatDuration(item.progress.timeSeconds)}{/if}
                                    {#if item.progress?.speed}· vitesse {item.progress.speed}{/if}
                                </p>
                            {/if}
                            <p class="meta"><code>{item.outputPath || `${item.folder}/${item.fileName}`}</code></p>
                            <div class="actions">
                                <Button size="small" kind="tertiary" onclick={CancelActive}>Annuler</Button>
                            </div>
                        {:else if item.status === 'queued'}
                            <p class="meta"><code>{item.folder}/{item.fileName}</code></p>
                            <div class="actions">
                                <Button size="small" kind="ghost" onclick={() => FranimeDownloads.Remove(item.id)}>Retirer</Button>
                            </div>
                        {:else if item.status === 'done'}
                            <p class="notice success">Vidéo enregistrée : <code>{item.outputPath || `${item.folder}/${item.fileName}`}</code></p>
                            <div class="actions">
                                {#if item.outputPath}
                                    <Button size="small" kind="primary" onclick={() => PlayItem(item)}>Lire</Button>
                                {/if}
                                <Button size="small" kind="ghost" onclick={() => OpenFolder(item.outputPath ? ParentFolder(item.outputPath) : item.folder)}>Ouvrir le dossier</Button>
                                <Button size="small" kind="ghost" onclick={() => FranimeDownloads.Remove(item.id)}>Retirer</Button>
                            </div>
                        {:else}
                            {#if item.error}
                                <p class="notice error">{item.error}</p>
                            {:else}
                                <p class="meta">Téléchargement annulé.</p>
                            {/if}
                            <div class="actions">
                                <Button size="small" kind="tertiary" onclick={() => FranimeDownloads.Retry(item.id)}>Réessayer</Button>
                                <Button size="small" kind="ghost" onclick={() => FranimeDownloads.Remove(item.id)}>Retirer</Button>
                            </div>
                        {/if}
                    </div>
                {/each}
            </div>
        {/if}
    </Tile>

    <Tile class="border download-panel">
        <div class="catalog-head">
            <h4>Vidéos enregistrées</h4>
            <div class="actions">
                <span class="meta">{mediaFiles.length} vidéo{mediaFiles.length > 1 ? 's' : ''}</span>
                <Button size="small" kind="ghost" disabled={refreshingMedia} onclick={RefreshMedia}>
                    {refreshingMedia ? 'Actualisation…' : 'Actualiser'}
                </Button>
            </div>
        </div>
        {#if mediaFiles.length === 0}
            <p class="meta">Aucune vidéo enregistrée dans le dossier de destination. Les vidéos téléchargées apparaissent ici, même après avoir vidé la file.</p>
        {:else}
            <div class="queue-list">
                {#each mediaFiles as file (file.path)}
                    <div class="queue-item">
                        <div class="queue-head">
                            <span class="queue-title">{file.name}</span>
                            <span class="meta">{FormatBytes(file.size)}</span>
                        </div>
                        <p class="meta"><code>{file.folder}</code></p>
                        <div class="actions">
                            <Button size="small" kind="primary" onclick={() => PlayMediaFile(file)}>Lire</Button>
                            <Button size="small" kind="ghost" onclick={() => OpenFolder(file.folder || ParentFolder(file.path))}>Ouvrir le dossier</Button>
                        </div>
                    </div>
                {/each}
            </div>
        {/if}
    </Tile>

    {#if playingItem}
        <div class="player-overlay" role="dialog" aria-modal="true" aria-label="Lecteur vidéo">
            <div class="player-dialog" tabindex="-1" bind:this={playerDialog}>
                <div class="player-head">
                    <h4>{playingItem.title}</h4>
                    <Button size="small" kind="ghost" onclick={ClosePlayer}>Fermer</Button>
                </div>
                {#if playerError}
                    <p class="notice error">{playerError}</p>
                {:else if playingItem.outputPath}
                    {#key playingItem.id}
                        <!-- svelte-ignore a11y_media_has_caption -->
                        <video
                            class="player-video"
                            src={MediaURL(playingItem.outputPath)}
                            controls
                            autoplay
                            playsinline
                            onerror={() => (playerError = 'Lecture impossible : le fichier est introuvable ou illisible.')}
                        ></video>
                    {/key}
                {:else}
                    <p class="notice error">Fichier introuvable.</p>
                {/if}
            </div>
        </div>
    {/if}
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
    :global(.download-panel progress) {
        width: 100%;
        height: 0.6em;
        margin: 0.35em 0;
    }
    .queue-list {
        display: flex;
        flex-direction: column;
        gap: 0.75em;
    }
    .queue-item {
        border: 1px solid var(--cds-border-subtle-01);
        padding: 0.6em 0.75em;
        display: flex;
        flex-direction: column;
        gap: 0.35em;
    }
    .queue-head {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        gap: 0.5em;
    }
    .queue-title {
        font-weight: 600;
    }
    .player-overlay {
        position: fixed;
        inset: 0;
        z-index: 10000;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 1.5em;
        background-color: rgba(0, 0, 0, 0.75);
        -webkit-app-region: no-drag;
    }
    .player-dialog {
        width: min(1100px, 96vw);
        max-height: 94vh;
        overflow: auto;
        padding: 0.75em;
        display: flex;
        flex-direction: column;
        gap: 0.6em;
        background-color: var(--cds-layer-01);
        color: var(--cds-text-01);
        border: 1px solid var(--cds-border-subtle-01);
    }
    .player-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.75em;
    }
    .player-head h4 {
        margin: 0;
        font-size: 0.95em;
    }
    .player-dialog:focus {
        outline: none;
    }
    .player-video {
        width: 100%;
        max-height: 75vh;
        background-color: #000;
    }
</style>
