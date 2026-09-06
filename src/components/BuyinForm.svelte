<script>
  import { createAdminBuyin, createPlayerBuyin } from '../lib/services/buyinService.js'

  let {
    sessionId,
    currentPlayer = null,
    players = [],
    isAdmin,
    hasPending = false,
    pendingPlayerIds = [],
    disabled = false,
    onAdded,
  } = $props()
  let selectedPlayer = $state('')
  let amount = $state('')
  let loading = $state(false)
  let error = $state('')

  let selectedHasPending = $derived(selectedPlayer && pendingPlayerIds.includes(selectedPlayer))

  function validAmount(value) {
    const amount = Number(value)
    return Number.isSafeInteger(amount) && amount > 0 && amount <= 100_000_000
  }

  function playerKey(player) {
    return player.userId || player.playerId || player.displayName
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (!validAmount(amount) || disabled || loading) return
    if (isAdmin && (!selectedPlayer || selectedHasPending)) return
    if (!isAdmin && (!currentPlayer || hasPending)) return

    loading = true
    error = ''
    try {
      if (isAdmin) {
        await createAdminBuyin({ sessionId, playerId: selectedPlayer, amount: Number(amount) })
        selectedPlayer = ''
      } else {
        await createPlayerBuyin({ sessionId, amount: Number(amount) })
      }
      amount = ''
      onAdded?.()
    } catch (cause) {
      error = cause.message || 'No se pudo cargar la compra'
    } finally {
      loading = false
    }
  }
</script>

<form onsubmit={handleSubmit} class="buyin-form">
  <h3>{isAdmin ? 'Agregar compra' : 'Cargar mi compra'}</h3>
  <p class="hint">
    {isAdmin
      ? 'Se confirma automáticamente y se notifica al jugador registrado.'
      : 'El admin deberá confirmar tu solicitud.'}
  </p>
  {#if !isAdmin && hasPending}<p class="pending">Ya tenés una compra pendiente.</p>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if isAdmin}
    <div class="field">
      <label for="buyin-player">Jugador</label>
      <select id="buyin-player" bind:value={selectedPlayer} disabled={disabled || loading} required>
        <option value="">Seleccionar...</option>
        {#each players as player}
          <option value={playerKey(player)} disabled={pendingPlayerIds.includes(playerKey(player))}>
            {player.displayName}{pendingPlayerIds.includes(playerKey(player)) ? ' · compra pendiente' : ''}
          </option>
        {/each}
      </select>
    </div>
  {/if}
  <div class="field">
    <label for="buyin-amount">Monto (ARS)</label>
    <input id="buyin-amount" type="number" bind:value={amount} min="1" max="100000000" step="1" inputmode="numeric" placeholder="0" disabled={disabled || loading || (!isAdmin && hasPending)} required />
  </div>
  <button type="submit" disabled={!validAmount(amount) || loading || disabled || (isAdmin ? !selectedPlayer || selectedHasPending : hasPending)}>
    {loading ? 'Guardando...' : isAdmin ? 'Agregar compra' : 'Cargar compra'}
  </button>
</form>

<style>
  .buyin-form { display: flex; flex-direction: column; gap: 0.8rem; padding: 1rem; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow-sm); }
  h3 { margin: 0; font-size: 1.04rem; letter-spacing: -0.015em; }
  .hint { margin: -0.35rem 0 0; color: var(--text-secondary); font-size: 0.85rem; }
  .field { display: flex; flex-direction: column; gap: 0.3rem; }
  .field label { font-size: 0.8rem; color: var(--text-secondary); font-weight: 600; }
  select, input { padding: 0.65rem; border: 1px solid var(--border); border-radius: var(--radius-sm); }
  button { min-height: 46px; padding: 0.65rem; background: var(--primary); color: white; border: none; border-radius: var(--radius-sm); font-weight: 700; }
  button:hover { background: var(--primary-hover); }
  button:disabled { opacity: 0.5; }
  .error, .pending { margin: 0; font-size: 0.85rem; text-align: center; padding: 0.5rem; border-radius: var(--radius-sm); }
  .error { color: var(--danger); background: var(--danger-bg); }
  .pending { color: var(--warning-text); background: var(--warning-bg); }
</style>
