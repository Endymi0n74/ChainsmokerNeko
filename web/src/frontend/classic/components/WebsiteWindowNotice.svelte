<script lang="ts">
    import { Modal, Button } from 'carbon-components-svelte';
    import type { WebsiteWindowRequest } from '../lib/websiteWindow';

    interface Props {
        /** Set when a website window was opened; the dialog renders nothing otherwise. */
        request?: WebsiteWindowRequest;
        /** Called by "J'ai validé le défi": the caller may now carry on. */
        onvalidated: () => void;
        /** Called by "Plus tard" and by the close button. */
        ondismiss: () => void;
    }

    let { request, onvalidated, ondismiss }: Props = $props();
</script>

{#if request}
    <Modal
        id="website-window-notice"
        size="sm"
        open
        passiveModal
        modalHeading="{request.name} — fenêtre du site"
        on:close={ondismiss}
    >
        <p class="website-text">
            {#if request.reused}
                La fenêtre de {request.name} est déjà ouverte : elle a été réutilisée sans
                recharger la page.
            {:else if request.opened}
                Une fenêtre vient de s'ouvrir sur <strong>{request.url}</strong>.
            {:else}
                Le navigateur a bloqué l'ouverture de la fenêtre de {request.name}. Autorisez les
                fenêtres pop-up pour ChainsmokerNeko, puis recliquez.
            {/if}
        </p>
        {#if request.opened}
            <p class="website-text">
                Validez-y le défi du site s'il est encore affiché, attendez que son contenu
                s'affiche, puis cliquez sur « J'ai validé le défi » : la session de l'application
                est alors débloquée pour {request.name}, et le manga s'ouvre normalement.
            </p>
            <p class="website-text">
                Si aucune fenêtre ne s'est ouverte : <strong>Plugins</strong> →
                <strong>{request.name}</strong> → le bouton en forme de globe, puis validez le défi
                de la même façon.
            </p>
        {/if}
        <div class="website-actions">
            <Button kind="primary" on:click={onvalidated}>
                J'ai validé le défi
            </Button>
            <Button kind="ghost" on:click={ondismiss}>Plus tard</Button>
        </div>
    </Modal>
{/if}

<style>
    .website-text {
        margin-bottom: 0.75em;
    }
    .website-actions {
        display: flex;
        gap: 0.5em;
        margin-top: 0.5em;
    }
</style>
