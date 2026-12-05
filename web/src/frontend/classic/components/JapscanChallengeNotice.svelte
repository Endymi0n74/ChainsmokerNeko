<script lang="ts">
    import { Modal, Button } from 'carbon-components-svelte';
    import type { Bookmark } from '../../../engine/providers/Bookmark';
    import type { ChallengeNotice } from '../lib/japscan';

    interface Props {
        /** Set when a bookmark waits for the website window; the dialog renders nothing otherwise. */
        notice?: ChallengeNotice;
        /** Called by "Ouvrir le manga": the bookmark may now be opened. */
        onopen: (bookmark: Bookmark) => void;
        /** Called by "Plus tard" and by the close button. */
        ondismiss: () => void;
    }

    let { notice, onopen, ondismiss }: Props = $props();
</script>

{#if notice}
    <Modal
        id="japscan-cloudflare-notice"
        size="sm"
        open
        passiveModal
        modalHeading="{notice.name} — défi Cloudflare"
        on:close={ondismiss}
    >
        <p class="cloudflare-text">
            Une fenêtre vient de s'ouvrir sur <strong>{notice.url}</strong>.
        </p>
        <p class="cloudflare-text">
            Validez-y le défi Cloudflare (la case « Vérifiez que vous êtes humain ») et attendez
            que le site s'affiche : la session de l'application est alors débloquée pour
            {notice.name}, et le manga s'ouvre normalement.
        </p>
        <p class="cloudflare-text">
            Si aucune fenêtre ne s'est ouverte : <strong>Plugins</strong> →
            <strong>{notice.name}</strong> → le bouton en forme de globe, puis validez le défi de la
            même façon.
        </p>
        <div class="cloudflare-actions">
            <Button kind="primary" on:click={() => onopen(notice.bookmark)}>
                Ouvrir le manga
            </Button>
            <Button kind="ghost" on:click={ondismiss}>Plus tard</Button>
        </div>
    </Modal>
{/if}

<style>
    .cloudflare-text {
        margin-bottom: 0.75em;
    }
    .cloudflare-actions {
        display: flex;
        gap: 0.5em;
        margin-top: 0.5em;
    }
</style>
