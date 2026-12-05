<script lang="ts">
    import { Tile, ClickableTile, Tag, Modal, Button } from 'carbon-components-svelte';
    import CaretRight from 'carbon-icons-svelte/lib/CaretRight.svelte';
    import { fade } from 'svelte/transition';
    import {Store as UI } from '../../stores/Stores.svelte';
    import MediaIcon from '../../../../img/media.webp';
    import type { Bookmark } from '../../../../engine/providers/Bookmark';

    /** The connector whose Cloudflare challenge is only validated through the website window. */
    const CHALLENGE_THROUGH_PLUGIN = 'japscan';

    /** Bookmark held back by the info dialog, waiting for the user to acknowledge it. */
    let cloudflareNotice = $state<{ bookmark: Bookmark, url: string } | undefined>();

    function pluginFor(bookmark: Bookmark) {
        if (String(bookmark.Parent?.Identifier) !== CHALLENGE_THROUGH_PLUGIN) {
            return undefined;
        }
        return HakuNeko.PluginController.WebsitePlugins
            .find(website => String(website?.Identifier) === CHALLENGE_THROUGH_PLUGIN);
    }

    function openBookmark(bookmark: Bookmark) {
        UI.selectedPlugin = HakuNeko.BookmarkPlugin;
        UI.selectedMedia = bookmark;
        UI.selectedItem = undefined;
    }

    async function selectBookmark(bookmark: Bookmark) {
        const website = pluginFor(bookmark);
        if (!website) {
            openBookmark(bookmark);
            return;
        }
        // Same window the plugin list opens (Plugins -> JapScan -> "Open website URL"): on this
        // site the challenge is validated there, in a real window, and the `cf_clearance` cookie
        // stays in the shared session - a bookmark click alone lands on the interstitial and the
        // challenge comes back after the tick. The bookmark itself is opened from the dialog, so
        // the user reads why before leaving.
        // `URI` is a URL object: `window.open` and the dialog both want its href.
        const target = new URL(website.URI).href;
        window.open(target, '_blank', 'noopener');
        cloudflareNotice = { bookmark, url: target };
    }
</script>

<div id="bookmarkspage" in:fade>
    <Tile id="bookmarks" class="border">
        {#each window.HakuNeko.BookmarkPlugin.Entries.Value as bookmark (bookmark)}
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
                        {#if value.length > 0}
                            <Tag
                                class="suggestcount"
                                type="outline"
                                icon={CaretRight}
                                interactive
                            >
                                {value.length}
                            </Tag>
                        {/if}
                    {/await}
                </div>
            </ClickableTile>
        {/each}
    </Tile>
</div>

{#if cloudflareNotice}
    <Modal
        id="japscan-cloudflare-notice"
        size="sm"
        open
        passiveModal
        modalHeading="JapScan — défi Cloudflare"
        on:close={() => (cloudflareNotice = undefined)}
    >
        <p class="cloudflare-text">
            Une fenêtre vient de s'ouvrir sur <strong>{cloudflareNotice.url}</strong>.
        </p>
        <p class="cloudflare-text">
            Validez-y le défi Cloudflare (la case « Vérifiez que vous êtes humain »), attendez
            que le site s'affiche, puis fermez cette fenêtre. La session de l'application est
            alors débloquée pour JapScan et le manga s'ouvre normalement.
        </p>
        <p class="cloudflare-text">
            Si aucune fenêtre ne s'est ouverte : <strong>Plugins</strong> → <strong>JapScan</strong>
            → le bouton en forme de globe, puis validez le défi de la même façon.
        </p>
        <div class="cloudflare-actions">
            <Button
                kind="primary"
                on:click={() => {
                    const bookmark = cloudflareNotice.bookmark;
                    cloudflareNotice = undefined;
                    openBookmark(bookmark);
                }}
            >
                Ouvrir le manga
            </Button>
            <Button kind="ghost" on:click={() => (cloudflareNotice = undefined)}>
                Plus tard
            </Button>
        </div>
    </Modal>
{/if}

<style>
    #bookmarkspage {
        padding: 0.5em;
        height: 100%;
    }
    #bookmarkspage :global(#bookmarks) {
        margin-bottom: 1em;
        height: 100%;
    }

    #bookmarkspage :global(#bookmarks) {
        display: grid;
        grid-template-columns: repeat(auto-fit, 10em);
        grid-auto-rows: 10em;
        grid-gap: 0.5em;
        overflow: auto;
    }

    #bookmarkspage :global(#bookmarks .suggesttile) {
        padding: 0;
    }
    #bookmarkspage :global(#bookmarks .suggesttile .bx--tag span) {
        width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    #bookmarkspage :global(#bookmarks .suggesttitle) {
        width: 95%;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    #bookmarkspage :global(#bookmarks .suggestcount) {
        position: absolute;
        bottom: 0;
        right: 0.2em;
    }
    .mediaitem {
        height: 100%;
        position: relative;
        background-size: cover;
        background-repeat: no-repeat;
    }

    .cloudflare-text {
        margin-bottom: 0.75em;
    }
    .cloudflare-actions {
        display: flex;
        gap: 0.5em;
        margin-top: 0.5em;
    }
</style>
