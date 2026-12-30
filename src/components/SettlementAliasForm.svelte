<script>
  import Modal from './Modal.svelte'
  import { getSettlementAlias, setSettlementAlias } from '../lib/services/settlementAliasService.js'
  import { userFacingError } from '../lib/utils/errors.js'
  import { readDraft, writeDraft } from '../lib/utils/localDraft.js'

  let { sessionId, userId, disabled = false } = $props()
  // The alias rarely changes, so the last one used on this device is offered in the next game.
  let rememberedKey = $derived(`pokertrack:settlement-alias:${userId}`)
  let open = $state(false)
  let alias = $state('')
  let savedAlias = $state('')
  let loading = $state(false)
  let loaded = $state(false)
  let saving = $state(false)
  let error = $state('')
  let feedback = $state('')

  async function show() {
    open = true
    loading = true
    error = ''
    feedback = ''
    try {
      savedAlias = await getSettlementAlias(sessionId)
      alias = savedAlias || readDraft(rememberedKey) || ''
      loaded = true
    } catch (cause) {
      loaded = false
      error = userFacingError(cause, 'No se pudo cargar tu alias')
    } finally {
      loading = false
    }
  }

  /** @param {string} value */
  async function save(value) {
    if (saving || loading || !loaded || disabled) return
    saving = true
    error = ''
    try {
      savedAlias = await setSettlementAlias(sessionId, value)
      writeDraft(rememberedKey, savedAlias || null)
      open = false
      feedback = savedAlias ? 'Alias guardado para esta partida.' : 'Alias quitado de la partida.'
    } catch (cause) {
      error = userFacingError(cause, 'No se pudo guardar el alias')
    } finally {
      saving = false
    }
  }
</script>

<button class="secondary" onclick={show} {disabled}>Mi alias de cobro</button>
{#if feedback}<p class="status" role="status">{feedback}</p>{/if}

{#if open}
  <Modal title="Mi alias de cobro" onClose={() => open = false} closeDisabled={saving || loading}>
    <p id="settlement-alias-help" class="hint">Solo podrán ver el alias quienes tengan un pago pendiente con vos en esta partida.</p>
    {#if loading}<p class="hint" role="status">Cargando alias…</p>{/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if loaded && !loading}
      <form onsubmit={(event) => { event.preventDefault(); save(alias) }}>
        <label for="settlement-alias">Alias</label>
        <input
          id="settlement-alias"
          type="text"
          bind:value={alias}
          maxlength="64"
          autocapitalize="none"
          spellcheck="false"
          autocomplete="off"
          aria-describedby="settlement-alias-help"
          required
          disabled={disabled || saving}
        />
        {#if !savedAlias && alias && alias === readDraft(rememberedKey)}
          <p class="hint">Es el último que usaste. Guardalo para compartirlo en esta partida.</p>
        {/if}
        <div class="actions">
          {#if savedAlias}
            <button type="button" class="secondary" onclick={() => save('')} disabled={disabled || saving}>Quitar alias</button>
          {/if}
          <button type="submit" disabled={disabled || saving || !alias.trim() || alias.trim() === savedAlias}>
            {saving ? 'Guardando…' : 'Guardar alias'}
          </button>
        </div>
      </form>
    {/if}
    <button type="button" class="secondary" onclick={() => open = false} disabled={saving || loading}>Volver</button>
  </Modal>
{/if}

<style>
  form { display: grid; gap: 0.55rem; }
  label { font-weight: 650; }
  input, button { min-width: 0; min-height: 44px; padding: 0.5rem 0.75rem; border-radius: var(--radius-sm); }
  input { width: 100%; border: 1px solid var(--border); }
  button { background: var(--primary); color: white; border: 1px solid transparent; font-size: 0.85rem; font-weight: 700; }
  button:disabled { opacity: 0.55; }
  .secondary { background: var(--surface-alt); color: var(--link); border-color: var(--border); }
  .actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 0.5rem; }
  .hint, .status, .error { margin: 0; font-size: 0.85rem; overflow-wrap: anywhere; }
  .hint { color: var(--text-secondary); }
  .status { color: var(--success); }
  .error { color: var(--danger); }
</style>
