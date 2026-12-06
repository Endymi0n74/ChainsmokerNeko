<script lang="ts">
    // UI: Carbon
    import {
        ComboBox,
        Button,
        Search,
        Loading,
        InlineNotification,
    } from 'carbon-components-svelte';

    import BookmarkFilled from 'carbon-icons-svelte/lib/BookmarkFilled.svelte';
    import UpdateNow from 'carbon-icons-svelte/lib/UpdateNow.svelte';
    import CopyLink from 'carbon-icons-svelte/lib/CopyLink.svelte';
    import type {
        ComboBoxItem,
    } from 'carbon-components-svelte/src/ComboBox/ComboBox.svelte';
    // Svelte
    import { onMount } from 'svelte';
    import { fade } from 'svelte/transition';
    // UI: Components
    import Media from './Media.svelte';
    import Tracker from './Tracker.svelte';
    import WebsiteWindowNotice from './WebsiteWindowNotice.svelte';
    // UI : Stores
    import {Store as UI } from '../stores/Stores.svelte';
    import { GlobalSettings, Settings } from '../stores/Settings.svelte';
    // Hakuneko Engine
    import type {
        MediaContainer,
        MediaChild,
    } from '../../../engine/providers/MediaPlugin';
    import type { MediaInfoTracker } from '../../../engine/trackers/IMediaInfoTracker';
    import { Exception } from '../../../engine/Error';
    import { FrontendResourceKey as R } from '../../../i18n/ILocale';
    import { resizeBar } from '../lib/actions';
    import { IsEditablePasteTarget, ParseClipboardURL } from '../lib/clipboard';
    import { OpenWebsiteWindowForURL, type WebsiteWindowRequest } from '../lib/websiteWindow';
    import type { MediaContainer2 } from '../Types';
    import { SetFuseCollection, SearchFuse } from '../../../engine/FuseSearch';

    // Plugins selection
    let currentPlugin: MediaContainer<MediaChild> = $state();
    let loadPlugin: Promise<MediaContainer<MediaChild>> = $state();

    let disablePluginRefresh = false;

    // TODO: implement favorites
    let pluginsFavorites = ['sheep-scanlations'];

    type ComboBoxItemWithValue = ComboBoxItem & {
        value: MediaContainer<MediaChild>;
        isFavorite: boolean;
    }
    const orderedPlugins: MediaContainer<MediaChild>[] = HakuNeko.PluginController.WebsitePlugins.toSorted((a, b) => {
            return (
                // sort by favorite
                (pluginsFavorites.includes(a.Identifier) ? 0 : 1) -
                    (pluginsFavorites.includes(b.Identifier) ? 0 : 1) ||
                //sort by string
                a.Title.localeCompare(b.Title)
            );
        });
    const pluginsCombo: ComboBoxItemWithValue[] = [
        {
            id: HakuNeko.BookmarkPlugin.Identifier,
            text: HakuNeko.BookmarkPlugin.Title,
            value : HakuNeko.BookmarkPlugin,
            isFavorite: true
        },
        ...orderedPlugins.map((plugin) => {
            return {
                id: plugin.Identifier,
                text: plugin.Title,
                value: plugin,
                isFavorite: pluginsFavorites.includes(plugin.Identifier),
            };
        }),
    ];

    let pluginDropdownSelected: string = $state();

    // Medias list
    let medias: MediaContainer<MediaChild>[] = $state([]);
    let mediaNameFilter = $state('');
    let debouncedMediaFilter = $state('');

    let filteredmedias: MediaContainer<MediaChild>[] = $state([]);

    // Debounce the filter input: re-filtering (and fuzzily searching) tens of
    // thousands of titles on every keystroke is expensive.
    // Substring filtering (default) is fast (~5 ms), so a short debounce keeps
    // typing responsive; fuzzy search runs in a web worker and takes ~200 ms
    // itself, so it keeps a longer debounce to avoid stacking searches.
    $effect(() => {
        mediaNameFilter;
        const delay = Settings.FuzzySearch.Value ? 200 : 120;
        const timeout = setTimeout(() => debouncedMediaFilter = mediaNameFilter, delay);
        return () => clearTimeout(timeout);
    });

    // `medias` is already sorted alphabetically in `loadMedias`, so filtering
    // preserves the order without re-sorting the whole list on each keystroke.
    // The fuzzy search runs in a web worker to keep the UI thread responsive.
    let fuzzyRequestSequence = 0;
    $effect(() => {
        medias;
        debouncedMediaFilter;
        const query = debouncedMediaFilter;
        const fuzzy = Settings.FuzzySearch.Value;
        const requestID = ++fuzzyRequestSequence;
        if (query === '') {
            filteredmedias = medias;
            return;
        }
        if (fuzzy) {
            SearchFuse(query).then((indices) => {
                if (requestID !== fuzzyRequestSequence) return; // superseded by a newer search
                const fuzzyItems = indices.map((index) => medias[index]);
                const mediasInPlugin = medias.filter((item) => item.Parent.Title.toLowerCase().includes(query.toLowerCase()));
                filteredmedias = [...new Set([...fuzzyItems, ...mediasInPlugin])];
            });
        } else {
            filteredmedias = filterMedia(query);
        }
    });

    loadPlugin = loadMedias(UI.selectedPlugin);
    $effect(() => {
        const previousPlugin = currentPlugin;
        loadPlugin = Promise.resolve(UI.selectedPlugin);
        currentPlugin = UI.selectedPlugin;
        pluginDropdownSelected = currentPlugin?.Identifier;
        if (!disablePluginRefresh && !currentPlugin?.IsSameAs(previousPlugin))
            loadMedias(UI.selectedPlugin);
        disablePluginRefresh = false;
    });


    async function loadMedias(
        plugin: MediaContainer<MediaChild>,
    ): Promise<MediaContainer<MediaChild>> {
        if (!plugin) return;
        const loadedmedias =
            (plugin.Entries.Value as MediaContainer<MediaChild>[]) ?? [];
        // Sort once when the list is loaded; filtering below preserves this order.
        const sortedmedias = loadedmedias.toSorted((a, b) =>
            a.Title.localeCompare(b.Title)
        );
        SetFuseCollection(sortedmedias.map((item) => item.Title));
        medias = sortedmedias;
        return plugin;
    }

    /**
    * Filters the media items by title or plugin's name
    * @param {string} mediaNameFilter - The filter string to match
    * @returns {MediaContainer<MediaChild>[]} - An array of media items that match the filter criteria
    */
    function filterMedia(mediaNameFilter: string): MediaContainer<MediaChild>[] {
        if (mediaNameFilter === '') return medias;
        const mediasInPlugin: MediaContainer<MediaChild>[] = medias.filter((item) => item.Parent.Title.toLowerCase().includes(mediaNameFilter.toLowerCase()));
        const filteredMedia: MediaContainer<MediaChild>[] = medias.filter((item) =>
            item.Title.toLowerCase().includes(mediaNameFilter.toLowerCase())
        );
        // Remove duplicates
        return [...new Set([...filteredMedia, ...mediasInPlugin])];
    }

    let isTrackerModalOpen = $state(false);
    let selectedTracker: MediaInfoTracker = $state();

    function shouldFilterPlugin(item: any, value: string) {
        if (!value) return true;
        return item.text.toLowerCase().includes(value.toLowerCase());
    }

    async function onUpdateMediaEntriesClick() {
        filteredmedias = []
        UI.selectedMedia = undefined;
        UI.selectedItem= undefined;
        loadPlugin = updatePlugin(UI.selectedPlugin);
    }

    async function updatePlugin(plugin: MediaContainer<MediaChild>): Promise<MediaContainer<MediaChild>> {
        await plugin.Update();
        return loadMedias(UI.selectedPlugin);
    }

    /** What a pasted link should do once its media was resolved. */
    type PasteMode = 'select' | 'bookmark';
    interface PendingPaste {
        link: string;
        mode: PasteMode;
    }

    /** Error of the last paste attempt: surfaced in the media list instead of the console only. */
    let pasteError = $state<{ name: string, message: string } | undefined>();
    /** Confirmation of the last bookmark paste, shown above the media list. */
    let pasteNotice = $state<{ kind: 'success' | 'info', message: string } | undefined>();
    /** `true` while a paste attempt is resolving its link (which may include a Cloudflare challenge window). */
    let isPasting = $state(false);
    /** Website window opened for a pasted link; set while the info dialog waits for the user. */
    let websiteWindow = $state<WebsiteWindowRequest>();
    /** Pasted link and action held back until the website's challenge is validated. */
    let pendingPaste = $state<PendingPaste>();

    /** Keeps the bookmark list current when a bookmark is added or removed anywhere. */
    function onBookmarksChanged() {
        if (currentPlugin?.IsSameAs(HakuNeko.BookmarkPlugin)) {
            void loadMedias(HakuNeko.BookmarkPlugin);
        }
    }

    onMount(() => {
        document.addEventListener('media-paste-url', onMediaPasteURL);
        document.addEventListener('paste', onBookmarkPaste);
        HakuNeko.BookmarkPlugin.Entries.Subscribe(onBookmarksChanged);
        return () => {
            document.removeEventListener('media-paste-url', onMediaPasteURL);
            document.removeEventListener('paste', onBookmarkPaste);
            HakuNeko.BookmarkPlugin.Entries.Unsubscribe(onBookmarksChanged);
        };
    });

    /** Ctrl+V outside a text field adds the copied manga link to the bookmarks. */
    function onBookmarkPaste(event: ClipboardEvent) {
        const target = event.target as Element | null;
        if (event.defaultPrevented || isPasting || websiteWindow || IsEditablePasteTarget(event.target)
            || target?.closest?.('.bx--modal')) {
            return;
        }
        const text = event.clipboardData?.getData('text/plain') || event.clipboardData?.getData('text');
        const link = ParseClipboardURL(text);
        if (!link) {
            return;
        }
        event.preventDefault();
        void pasteClipboardLink(link.href, 'bookmark');
    }

    async function onMediaPasteURL(_event: Event) {
        await pasteClipboardLink(undefined, 'select');
    }

    /** Reads or receives a link, opens the site window when required, then resolves the link. */
    async function pasteClipboardLink(link: string | undefined, mode: PasteMode) {
        if (isPasting || websiteWindow) {
            return;
        }
        // Taken before the clipboard read: the read is asynchronous, so two fast clicks would
        // otherwise both pass the guard and open two windows.
        isPasting = true;
        pasteError = undefined;
        pasteNotice = undefined;
        try {
            const target = new URL(link ?? await navigator.clipboard.readText()).href;
            // A site which only works through its window gets that window first: resolving the
            // link straight away hands it to the engine, which meets the site's challenge in its
            // own window and falls back on it. Same window and dialog as clicking a bookmark.
            const request = await OpenWebsiteWindowForURL(target);
            if (request) {
                pendingPaste = { link: target, mode };
                websiteWindow = request;
                return;
            }
            await resolvePastedLink(target, mode);
        } catch (error) {
            reportPasteError(error);
        } finally {
            // Also releases the guard when the dialog took over: the link then waits for the user.
            isPasting = false;
        }
    }

    /** Resolves a pasted link into its media, then selects it or adds it to the bookmarks. */
    async function resolvePastedLink(link: string, mode: PasteMode) {
        let media: MediaContainer<MediaChild>;
        for (const website of HakuNeko.PluginController.WebsitePlugins) {
            media = await website.TryGetEntry(link);
            if (media) {
                break;
            }
        }
        if (!media) {
            throw new Exception(R.Frontend_Media_PasteLink_NotFoundError, link);
        }
        if (mode === 'bookmark') {
            const alreadyBookmarked = HakuNeko.BookmarkPlugin.IsBookmarked(media);
            if (!alreadyBookmarked) {
                // The website container erases its child type, but a resolved entry is the manga
                // container expected by the bookmark plugin.
                await HakuNeko.BookmarkPlugin.Add(media as unknown as MediaContainer<MediaContainer<MediaChild>>);
            }
            pasteNotice = {
                kind: alreadyBookmarked ? 'info' : 'success',
                message: alreadyBookmarked
                    ? GlobalSettings.Locale.Frontend_Media_BookmarkPaste_Already(media.Title)
                    : GlobalSettings.Locale.Frontend_Media_BookmarkPaste_Added(media.Title),
            };
            return;
        }
        UI.selectedItem= undefined;
        mediaNameFilter = '';
        if (!UI.selectedPlugin?.IsSameAs(media.Parent)) {
            disablePluginRefresh = true;
            UI.selectedPlugin = media.Parent;
        }
        if (!UI.selectedMedia?.IsSameAs(media)) {
            UI.selectedMedia = media;
            medias = [media];
            loadPlugin = Promise.resolve(media.Parent);
        }
    }

    /** Runs the resolution the dialog held back, with the list's progress feedback. */
    async function validatePastedLink(pending: PendingPaste) {
        isPasting = true;
        pasteError = undefined;
        pasteNotice = undefined;
        try {
            await resolvePastedLink(pending.link, pending.mode);
        } catch (error) {
            reportPasteError(error);
        } finally {
            isPasting = false;
        }
    }

    function reportPasteError(error: unknown) {
        console.warn(error);
        pasteError = {
            name: error instanceof Error ? error.name : 'Error',
            message: error instanceof Error ? error.message : String(error),
        };
    }

    async function selectPlugin(item: string) {
        UI.selectedPlugin = [HakuNeko.BookmarkPlugin, ...orderedPlugins].find(
            (plugin) => plugin.Identifier === item,
        );
    }

    let medialistref : HTMLElement = $state();
    let medialistrefHeight = $state(0);

    // Virtual scroll
    // `.media` is 1.6em tall: 22.4px with Carbon's 0.875rem body font, not the
    // 25.6px a 1rem root would give. Measure a rendered row instead of trusting
    // an assumed font size, so spacers, the rendered slice and the scrollbar all
    // follow the real row height; the list content is re-measured when it is
    // replaced (filter or plugin change).
    const VIRTUAL_ITEM_HEIGHT_FALLBACK = 22.4;
    const VIRTUAL_BUFFER = 15;
    const VIRTUAL_THRESHOLD = 100;
    let virtualItemHeight = $state(VIRTUAL_ITEM_HEIGHT_FALLBACK);
    let scrollTop = $state(0);
    function onMediaListScroll() {
        scrollTop = medialistref?.scrollTop ?? 0;
    }

    $effect(() => {
        // Track the filtered list itself: a filter can replace the rows without changing their count.
        const filtered = filteredmedias;
        if (filtered.length <= VIRTUAL_THRESHOLD) return;
        const row = medialistref?.querySelector<HTMLElement>(':scope > .media');
        if (!row) return;
        const height = row.getBoundingClientRect().height;
        if (height > 0) virtualItemHeight = height;
    });

</script>

{#if isTrackerModalOpen}
    <div>
        <Tracker
            {isTrackerModalOpen}
            media={UI.selectedMedia}
            tracker={selectedTracker}
            on:close={() => (isTrackerModalOpen = false)}
        />
    </div>
{/if}
<div id="Media" transition:fade>
    <div id="MediaTitle">
        <h5>Media List</h5>
        <Button
            role="paste"
            icon={CopyLink}
            size="small"
            kind="ghost"
            tooltipPosition="right"
            tooltipAlignment="center"
            iconDescription="Paste media link (Ctrl+V adds to bookmarks)"
            disabled={isPasting}
            onclick={onMediaPasteURL}
        />
    </div>
    <div id="Plugin">
        <ComboBox
            id="PluginSelect"
            placeholder="Select a Plugin"
            bind:selectedId={pluginDropdownSelected}
            on:clear={async() => (UI.selectedPlugin = undefined)}
            on:select={async(event) => selectPlugin(event.detail.selectedId)}
            size="sm"
            clearFilterOnOpen
            shouldFilterItem={shouldFilterPlugin}
            items={pluginsCombo}
            let:item
        >
                {@const plugin = item as ComboBoxItemWithValue}
                {#if plugin.value.IsSameAs(HakuNeko.BookmarkPlugin)}
                <BookmarkFilled class="dropdown icon bookmarks" size={32} />
                    <div class="dropdown title favorite">{plugin.value.Title}</div>
                    <div>Your bookmarked medias</div>
                {:else}
                    <img class="dropdown icon" alt={plugin.value.Title} src={plugin.value.Icon}/>
                    <div class="dropdown title" class:favorite={plugin.isFavorite}>{plugin.value.Title}</div>
                    <div>{plugin.value.URI}</div>
                {/if}
                </ComboBox> 
        <Button
            id="MediaUpdateButton"
            icon={UpdateNow}
            size="small"
            tooltipPosition="top"
            tooltipAlignment="center"
            iconDescription="Update"
            style="float: right;"
            onclick={onUpdateMediaEntriesClick}
        />
    </div>

    <div id="MediaFilter">
        <Search id="MediaFilterSearch" size="sm" bind:value={mediaNameFilter} />
    </div>
    <div id="MediaList" class="list" class:no-scroll={currentPlugin?.IsSameAs(HakuNeko.BookmarkPlugin)} bind:this={medialistref} bind:clientHeight={medialistrefHeight} onscroll={onMediaListScroll}>
        {#if isPasting}
            <div class="loading center">
                <div><Loading withOverlay={false} /></div>
                <div>... resolving link</div>
            </div>
        {/if}
        {#if pasteNotice}
            <div class="notice">
                <InlineNotification
                    lowContrast
                    kind={pasteNotice.kind}
                    title={pasteNotice.message}
                    on:close={() => (pasteNotice = undefined)}
                />
            </div>
        {/if}
        {#if pasteError}
            <div class="error">
                <InlineNotification
                    lowContrast
                    title={pasteError.name}
                    subtitle={pasteError.message}
                    on:close={() => (pasteError = undefined)}
                />
            </div>
        {/if}
        {#await loadPlugin}
            <div class="loading center">
                <div><Loading withOverlay={false} /></div>
                <div>... medias</div>
            </div>
        {:catch error}
            <div class="error">
                <InlineNotification
                    lowContrast
                    title={error.name}
                    subtitle={error.message}
                />
            </div>
        {/await}
        {#if filteredmedias.length > VIRTUAL_THRESHOLD && !currentPlugin?.IsSameAs(HakuNeko.BookmarkPlugin)}
            {@const start = Math.max(0, Math.floor(scrollTop / virtualItemHeight) - VIRTUAL_BUFFER)}
            {@const end = Math.min(filteredmedias.length, Math.ceil((scrollTop + medialistrefHeight) / virtualItemHeight) + VIRTUAL_BUFFER)}
            <div style="height:{start * virtualItemHeight}px" aria-hidden="true"></div>
            {#each filteredmedias.slice(start, end) as MediaContainer2[] as item (item)}
                <Media media={item} />
            {/each}
            <div style="height:{Math.max(0, (filteredmedias.length - end) * virtualItemHeight)}px" aria-hidden="true"></div>
        {:else}
            {#each (filteredmedias as MediaContainer2[]) as item (item)}
                <Media media={item} />
            {/each}
        {/if}
    </div>
    <div id="MediaCount">
        Medias : {filteredmedias.length}/{medias.length}
    </div>
    <div
        role="separator"
        aria-orientation="vertical"
        class="resize"
        use:resizeBar={{orientation:'vertical'}}
    > </div>

</div>

<WebsiteWindowNotice
    request={websiteWindow}
    onvalidated={() => {
        const pending = pendingPaste;
        websiteWindow = undefined;
        pendingPaste = undefined;
        if (pending) {
            void validatePastedLink(pending);
        }
    }}
    ondismiss={() => {
        websiteWindow = undefined;
        pendingPaste = undefined;
    }}
/>

<style>
    #Media {
        min-height: 0;
        height: 100%;
        display: grid;
        grid-template-columns: 1fr 4px;
        grid-template-rows: 2.2em 2.2em 2.2em 1fr 2em;
        gap: 0.3em 0.3em;
        grid-template-areas:
            'MediaTitle Empty'
            'Plugin Resize'
            'MediaFilter Resize'
            'MediaList Resize'
            'MediaCount Resize';
        grid-area: Media;
        min-width: 22em;
    }
    #Plugin {
        grid-area: Plugin;
        display: grid;
        grid-template-columns: 1fr auto;
    }
    #Plugin .dropdown.icon {
        width: 2em;
        height: 2em;
        float:left;
        margin-right: 0.5em;
        border-radius: 20%;
    }

    #Plugin :global(.dropdown.icon.bookmarks) {
        width: 2em;
        height: 2em;
        float:left;
        margin-right: 0.5em;
    }
    #Plugin .dropdown.title {
        font-weight: bold;
    }
    #Plugin .dropdown.title.favorite::before{
        content:"⭐";
    }
    #Plugin :global(.bx--list-box__menu-item)    {
        height: 3.5em;
    }
    #Plugin :global(.bx--list-box__menu-item__option)    {
        height: 3em;
    }
    #MediaFilter {
        grid-area: MediaFilter;
        display: grid;
        grid-template-columns: 1fr auto;
    }
    #MediaList {
        grid-area: MediaList;
        box-sizing: border-box;
        width: 100%;
        overflow-x: hidden;
        overflow-y: auto;
        background-color: var(--cds-field-01);
        user-select: none;
    }
    #MediaList.no-scroll {
        overflow-y: visible;
    }
    #MediaList .loading {
        width: 100%;
        height: 100%;
    }
    #MediaList :global(.items) {
        flex: 1;
        overflow-x: hidden !important;
    }
    #MediaCount {
        grid-area: MediaCount;
        margin: 0.25em;
    }
    #MediaTitle h5 {
        display: inline-block;
        height: 100%;
        padding-top: 0.3em;
    }
    .error,
    .notice {
        position: sticky;
        top: 0;
        z-index: 2;
        padding: 0 1em 0 1em;
    }
    .resize {
        grid-area: Resize;
        width:4px;
        cursor: col-resize;
    }
    .resize:hover {
            background-color:var(--cds-ui-02);
    }
</style>
