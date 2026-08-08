<script>
  import { createGuestBuyin, createPlayerBuyin } from '../lib/services/buyinService.js'

  let { sessionId, currentPlayer = null, guestPlayers = [], adminId, isAdmin, onAdded } = $props()

  let selectedGuest = $state('')
  let amount = $state('')
  let loading = $state(false)
  let error = $state('')

  async function handlePlayerSubmit(event) {
    event.preventDefault()
    const value = Number(amount)
    if (!currentPlayer || !Number.isSafeInteger(value) || value <= 0) return
    loading = true
    error = ''
    try {
      await createPlayerBuyin({
        sessionId,
        playerId: currentPlayer.userId,
        playerDisplayName: currentPlayer.displayName,
        amount: value,
        isAdmin,
      })
      amount = ''
      onAdded?.()
    } catch (cause) {
      error = cause.message || 'No se pudo cargar la compra'
    } finally {
      loading = false
    }
  }

  async function handleGuestSubmit(event) {
    event.preventDefault()
    const value = Number(amount)
    const guest = guestPlayers.find((player) => player.playerId === selectedGuest)
    if (!guest || !Number.isSafeInteger(value) || value <= 0) return
    loading = true
    error = ''
    try {
      await createGuestBuyin({
        sessionId,
        playerId: guest.playerId,
        playerDisplayName: guest.displayName,
        amount: value,
        adminId,
      })
      amount = ''
      onAdded?.()
    } catch (cause) {
      error = cause.message || 'No se pudo cargar la compra del invitado'
    } finally {
      loading = false
    }
  }
</script>

{#if currentPlayer}
  <form onsubmit={handlePlayerSubmit} class="buyin-form">
    <h3>{isAdmin ? 'Cargar mi compra' : 'Cargar mi compra'}</h3>
    <p class="hint">
      {isAdmin ? 'Tu compra quedará confirmada automáticamente.' : 'El admin deberá confirmar tu solicitud.'}
    </p>
    {#if error}<p class="error">{error}</p>{/if}
    <div class="field">
      <label for="own-amount">Monto (ARS)</label>
      <input id="own-amount" type="number" bind:value={amount} min="1" step="1" inputmode="numeric" placeholder="0" />
    </div>
    <button type="submit" disabled={!amount || loading}>{loading ? 'Guardando...' : 'Cargar compra'}</button>
  </form>
{/if}

{#if isAdmin && guestPlayers.length > 0}
  <form onsubmit={handleGuestSubmit} class="buyin-form">
    <h3>Agregar compra de invitado</h3>
    <p class="hint">Las compras de invitados se confirman automáticamente.</p>
    {#if error}<p class="error">{error}</p>{/if}
    <div class="field">
      <label for="guest-select">Invitado</label>
      <select id="guest-select" bind:value={selectedGuest}>
        <option value="">Seleccionar...</option>
        {#each guestPlayers as player}
          <option value={player.playerId}>{player.displayName}</option>
        {/each}
      </select>
    </div>
    <div class="field">
      <label for="guest-amount">Monto (ARS)</label>
      <input id="guest-amount" type="number" bind:value={amount} min="1" step="1" inputmode="numeric" placeholder="0" />
    </div>
    <button type="submit" disabled={!selectedGuest || !amount || loading}>
      {loading ? 'Guardando...' : 'Agregar compra'}
    </button>
  </form>
{/if}

<style>
  .buyin-form { display: flex; flex-direction: column; gap: 0.75rem; padding: 1rem; background: var(--surface); border-radius: var(--radius); box-shadow: var(--shadow-sm); }
  .buyin-form h3 { margin: 0; font-size: 1rem; }
  .hint { margin: -0.35rem 0 0; color: var(--text-secondary); font-size: 0.85rem; }
  .field { display: flex; flex-direction: column; gap: 0.3rem; }
  .field label { font-size: 0.8rem; color: var(--text-secondary); font-weight: 600; }
  select, input { padding: 0.65rem; border: 1px solid var(--border); border-radius: var(--radius-sm); font-size: 1rem; }
  button { padding: 0.65rem; background: var(--primary); color: white; border: none; border-radius: var(--radius-sm); font-weight: 600; cursor: pointer; }
  button:disabled { opacity: 0.5; }
  .error { font-size: 0.85rem; color: var(--danger); text-align: center; padding: 0.5rem; background: var(--danger-bg); border-radius: var(--radius-sm); }
</style>
