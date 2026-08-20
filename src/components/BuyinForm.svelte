<script>
  import { createGuestBuyin, createPlayerBuyin } from '../lib/services/buyinService.js'

  let {
    sessionId,
    currentPlayer = null,
    guestPlayers = [],
    isAdmin,
    hasPending = false,
    disabled = false,
    onAdded,
  } = $props()
  let selectedGuest = $state('')
  let ownAmount = $state('')
  let guestAmount = $state('')
  let ownLoading = $state(false)
  let guestLoading = $state(false)
  let ownError = $state('')
  let guestError = $state('')

  function validAmount(value) {
    const amount = Number(value)
    return Number.isSafeInteger(amount) && amount > 0 && amount <= 100_000_000
  }

  async function handlePlayerSubmit(event) {
    event.preventDefault()
    if (!currentPlayer || !validAmount(ownAmount) || hasPending || disabled) return
    ownLoading = true
    ownError = ''
    try {
      await createPlayerBuyin({ sessionId, amount: Number(ownAmount) })
      ownAmount = ''
      onAdded?.()
    } catch (cause) {
      ownError = cause.message || 'No se pudo cargar la compra'
    } finally {
      ownLoading = false
    }
  }

  async function handleGuestSubmit(event) {
    event.preventDefault()
    if (!selectedGuest || !validAmount(guestAmount) || disabled) return
    guestLoading = true
    guestError = ''
    try {
      await createGuestBuyin({ sessionId, playerId: selectedGuest, amount: Number(guestAmount) })
      guestAmount = ''
      onAdded?.()
    } catch (cause) {
      guestError = cause.message || 'No se pudo cargar la compra del invitado'
    } finally {
      guestLoading = false
    }
  }
</script>

{#if currentPlayer}
  <form onsubmit={handlePlayerSubmit} class="buyin-form">
    <h3>Cargar mi compra</h3>
    <p class="hint">{isAdmin ? 'Se confirma automáticamente.' : 'El admin deberá confirmar tu solicitud.'}</p>
    {#if hasPending}<p class="pending">Ya tenés una compra pendiente.</p>{/if}
    {#if ownError}<p class="error" role="alert">{ownError}</p>{/if}
    <div class="field">
      <label for="own-amount">Monto (ARS)</label>
      <input id="own-amount" type="number" bind:value={ownAmount} min="1" max="100000000" step="1" inputmode="numeric" placeholder="0" disabled={disabled || ownLoading || hasPending} required />
    </div>
    <button type="submit" disabled={!validAmount(ownAmount) || ownLoading || disabled || hasPending}>{ownLoading ? 'Guardando...' : 'Cargar compra'}</button>
  </form>
{/if}

{#if isAdmin && guestPlayers.length > 0}
  <form onsubmit={handleGuestSubmit} class="buyin-form">
    <h3>Agregar compra de invitado</h3>
    <p class="hint">Se confirma automáticamente.</p>
    {#if guestError}<p class="error" role="alert">{guestError}</p>{/if}
    <div class="field">
      <label for="guest-select">Invitado</label>
      <select id="guest-select" bind:value={selectedGuest} disabled={disabled || guestLoading} required>
        <option value="">Seleccionar...</option>
        {#each guestPlayers as player}<option value={player.playerId}>{player.displayName}</option>{/each}
      </select>
    </div>
    <div class="field">
      <label for="guest-amount">Monto (ARS)</label>
      <input id="guest-amount" type="number" bind:value={guestAmount} min="1" max="100000000" step="1" inputmode="numeric" placeholder="0" disabled={disabled || guestLoading} required />
    </div>
    <button type="submit" disabled={!selectedGuest || !validAmount(guestAmount) || guestLoading || disabled}>
      {guestLoading ? 'Guardando...' : 'Agregar compra'}
    </button>
  </form>
{/if}

<style>
  .buyin-form { display: flex; flex-direction: column; gap: 0.75rem; padding: 1rem; background: var(--surface); border-radius: var(--radius); box-shadow: var(--shadow-sm); }
  h3 { margin: 0; font-size: 1rem; }
  .hint { margin: -0.35rem 0 0; color: var(--text-secondary); font-size: 0.85rem; }
  .field { display: flex; flex-direction: column; gap: 0.3rem; }
  .field label { font-size: 0.8rem; color: var(--text-secondary); font-weight: 600; }
  select, input { padding: 0.65rem; border: 1px solid var(--border); border-radius: var(--radius-sm); }
  button { padding: 0.65rem; background: var(--primary); color: white; border: none; border-radius: var(--radius-sm); font-weight: 600; }
  button:disabled { opacity: 0.5; }
  .error, .pending { margin: 0; font-size: 0.85rem; text-align: center; padding: 0.5rem; border-radius: var(--radius-sm); }
  .error { color: var(--danger); background: var(--danger-bg); }
  .pending { color: var(--warning-text); background: var(--warning-bg); }
</style>
