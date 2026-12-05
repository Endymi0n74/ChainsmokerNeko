<script lang="ts">
    import { Button, ClickableTile, Tile, Tag } from 'carbon-components-svelte';
    import CaretRight from 'carbon-icons-svelte/lib/CaretRight.svelte';
    import BookmarkAdd from 'carbon-icons-svelte/lib/BookmarkAdd.svelte';
    import Renew from 'carbon-icons-svelte/lib/Renew.svelte';

    import { Store as UI } from '../stores/Stores.svelte';

    import type { Bookmark } from '../../../engine/providers/Bookmark';

    import WebsiteWindowNotice from './WebsiteWindowNotice.svelte';
    import { OpenWebsiteWindow, type WebsiteWindowRequest } from '../lib/websiteWindow';

    import MediaIcon from '../../../img/media.webp';

    import { Key as GlobalKey } from '../../../engine/SettingsGlobal';
    import type { Check } from '../../../engine/SettingsManager';

    import type {
        MediaContainer,
        MediaItem,
    } from '../../../engine/providers/MediaPlugin';

    const setting = HakuNeko.SettingsManager.OpenScope().Get<Check>(GlobalKey.CheckNewContent);
    let checkNewContent = $state(setting.Value);
    setting.Subscribe(value => {
        if(value) refreshSuggestions();
        checkNewContent = value;
    });

    let suggestions = $state<Bookmark[]>([]);
    let isRefreshing = $state(false);
    async function refreshSuggestions(force = false) {
        if (isRefreshing) return;
        isRefreshing = true;
        if (force) {
            // Manual trigger: skip the period throttle, but still respect the
            // "silent" setting (no window for Cloudflare-visible sites).
            await HakuNeko.BookmarkPlugin.RefreshFlagsIfDue(true);
        } else {
            await new Promise((resolve) => setTimeout(resolve, 1000));
            // Lazy content check: fetch bookmark chapters only here (once per
            // configured period), never at app startup — this avoids opening the
            // Cloudflare challenge window on launch.
            await HakuNeko.BookmarkPlugin.RefreshFlagsIfDue();
        }
        suggestions = await HakuNeko.BookmarkPlugin.GetEntriesWithUnflaggedContent();
        isRefreshing = false;
    }
    refreshSuggestions();

    HakuNeko.BookmarkPlugin.Entries.Subscribe(() => refreshSuggestions());
    HakuNeko.ItemflagManager.ContainerFlagsEventChannel.Subscribe(() => refreshSuggestions());

    /** Website window opened for a bookmark; set while the info dialog waits for the user. */
    let websiteWindow = $state<WebsiteWindowRequest>();
    /** Bookmark held back by the info dialog, waiting for the user to acknowledge it. */
    let pendingBookmark = $state<Bookmark>();

    async function openBookmark(bookmark: Bookmark) {
        let unFlaggedContent = await bookmark.GetUnflaggedContent();
        UI.selectedPlugin = HakuNeko.BookmarkPlugin;
        UI.selectedMedia = bookmark;
        UI.selectedItem = unFlaggedContent[
            unFlaggedContent.length - 1
        ] as MediaContainer<MediaItem>;
    }

    async function selectBookmark(bookmark: Bookmark) {
        const request = await OpenWebsiteWindow(bookmark);
        if (request) {
            pendingBookmark = bookmark;
            websiteWindow = request;
            return;
        }
        await openBookmark(bookmark);
    }
</script>

{#if checkNewContent}
    <Tile id="Suggestions" class="border">
        <ClickableTile
            id="Continue"
            on:click={() => (UI.contentscreen = '/bookmarks')}
        >
            <h4 style="text-align:center;">
                Continue
                <BookmarkAdd size={24} />
            </h4>
        </ClickableTile>
        <Button
            id="RefreshSuggestions"
            kind="ghost"
            size="small"
            icon={Renew}
            iconDescription="Check for new chapters now"
            tooltipPosition="bottom"
            tooltipAlignment="end"
            disabled={isRefreshing}
            onclick={() => refreshSuggestions(true)}
        />
        {#each suggestions as bookmark (bookmark)}
            <ClickableTile
                class="suggesttile"
                light
                on:click={() => selectBookmark(bookmark)}
            >
                <div
                    class="mediaitem"
                    style="background-image: url({bookmark.Icon ?? MediaIcon});"
                >
                    <Tag class="suggesttitle" type="outline" interactive>
                        <span title={bookmark.Title}>{bookmark.Title}</span>
                    </Tag>

                    {#await bookmark.GetUnflaggedContent() then value}
                        <Tag
                            class="suggestcount"
                            type="outline"
                            icon={CaretRight}
                            interactive
                        >
                            {value.length}
                        </Tag>
                    {/await}
                </div>
            </ClickableTile>
        {/each}
    </Tile>
{/if}

<WebsiteWindowNotice
    request={websiteWindow}
    onvalidated={() => {
        const bookmark = pendingBookmark;
        websiteWindow = undefined;
        pendingBookmark = undefined;
        if (bookmark) {
            void openBookmark(bookmark);
        }
    }}
    ondismiss={() => {
        websiteWindow = undefined;
        pendingBookmark = undefined;
    }}
/>

<style>
    :global(#Suggestions) {
        display: grid;
        grid-template-columns: repeat(auto-fit, 10em);
        grid-gap: 0.5em;
        overflow-y: hidden;
        max-height: 18em;
    }

    :global(#Suggestions .suggesttile) {
        height: 8em;
        padding: 0;
    }
    :global(#Suggestions .suggesttile .bx--tag span) {
        width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    :global(#Suggestions .suggesttitle) {
        width: 95%;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    :global(#Suggestions .suggestcount) {
        position: absolute;
        bottom: 0;
        right: 0.2em;
    }
    .mediaitem {
        height: 100%;
        position: relative;
        background-position: center;
        background-size: contain;
        background-repeat: no-repeat;
    }
</style>