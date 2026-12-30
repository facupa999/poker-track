<script>
  /** @type {{warning: string, disabled?: boolean, onDiscard: () => void}} */
  let { warning, disabled = false, onDiscard } = $props()
  let confirming = $state(false)
</script>

{#if confirming}
  <div class="discard" role="group" aria-label="Confirmar descarte del intento">
    <p role="status">{warning}</p>
    <div class="actions">
      <button type="button" onclick={() => confirming = false} {disabled}>Volver</button>
      <button type="button" class="danger" onclick={onDiscard} {disabled}>Confirmar descarte</button>
    </div>
  </div>
{:else}
  <button type="button" onclick={() => confirming = true} {disabled}>Descartar intento</button>
{/if}

<style>
  .discard { display: grid; gap: 0.6rem; padding: 0.7rem; border: 1px solid var(--border); border-radius: var(--radius-sm); }
  p { margin: 0; color: var(--text-secondary); font-size: 0.85rem; }
  .actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 0.55rem; }
  button { min-height: 44px; padding: 0.5rem 0.75rem; color: var(--text); background: var(--surface-alt); border: 1px solid var(--border); border-radius: var(--radius-sm); font-size: 0.85rem; font-weight: 700; }
  button:disabled { opacity: 0.55; }
  .danger { color: var(--danger); border-color: currentColor; }
</style>
