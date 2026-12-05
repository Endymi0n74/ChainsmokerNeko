<script lang="ts">
    import { Modal, Button } from 'carbon-components-svelte';

    interface Props {
        /** The site which was opened, shown as is in the dialog. */
        url: string;
        /** Called by "Ouvrir le manga": continue to the bookmark. */
        oncontinue: () => void;
        /** Called by "Plus tard" and by the close button. */
        ondismiss: () => void;
    }

    let { url, oncontinue, ondismiss }: Props = $props();
</script>

<Modal
    id="japscan-cloudflare-notice"
    size="sm"
    open
    passiveModal
    modalHeading="JapScan — défi Cloudflare"
    on:close={ondismiss}
>
    <p class="cloudflare-text">
        Une fenêtre vient de s'ouvrir sur <strong>{url}</strong>.
    </p>
    <p class="cloudflare-text">
        Validez-y le défi Cloudflare (la case « Vérifiez que vous êtes humain »), attendez que le
        site s'affiche, puis fermez cette fenêtre. La session de l'application est alors débloquée
        pour JapScan et le manga s'ouvre normalement.
    </p>
    <p class="cloudflare-text">
        Si aucune fenêtre ne s'est ouverte : <strong>Plugins</strong> → <strong>JapScan</strong> →
        le bouton en forme de globe, puis validez le défi de la même façon.
    </p>
    <div class="cloudflare-actions">
        <Button kind="primary" on:click={oncontinue}>Ouvrir le manga</Button>
        <Button kind="ghost" on:click={ondismiss}>Plus tard</Button>
    </div>
</Modal>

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
