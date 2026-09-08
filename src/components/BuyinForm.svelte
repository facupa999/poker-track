<script>
  import { createAdminBuyin, createPlayerBuyin } from '../lib/services/buyinService.js'
  import { userFacingError } from '../lib/utils/errors.js'
  import { getQuickBuyinAmounts } from '../lib/utils/quickBuyins.js'

  let {
    sessionId,
    currentPlayer = null,
    players = [],
    isAdmin,
    hasPending = false,
    pendingPlayerIds = [],
    averageEntry = 0,
    selectedPlayer = $bindable(''),
    disabled = false,
    onAdded,
  } = $props()
  let amount = $state('')
  let loading = $state(false)
  let error = $state('')
  let success = $state('')
  let quickSelection = $state(false)
  let visibleQuickCount = $state(8)
  let quickAmounts = $derived(getQuickBuyinAmounts(averageEntry))
  let quickAmountValid = $derived(!quickSelection || quickAmounts.includes(Number(amount)))

  let selectedHasPending = $derived(selectedPlayer && pendingPlayerIds.includes(selectedPlayer))

  function validAmount(value) {
    const amount = Number(value)
    return Number.isSafeInteger(amount) && amount > 0 && amount <= 100_000_000
  }

  function playerKey(player) {
    return player.userId || player.playerId || player.displayName
  }

  function playerLabel(player) {
    return `Lugar ${player.seatNumber || '—'} · ${player.displayName}`
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (!validAmount(amount) || !quickAmountValid || disabled || loading) return
    if (isAdmin && (!selectedPlayer || selectedHasPending)) return
    if (!isAdmin && (!currentPlayer || hasPending)) return

    loading = true
    error = ''
    success = ''
    try {
      const savedAmount = Number(amount).toLocaleString('es-AR')
      if (isAdmin) {
        await createAdminBuyin({ sessionId, playerId: selectedPlayer, amount: Number(amount) })
        selectedPlayer = ''
      } else {
        await createPlayerBuyin({ sessionId, amount: Number(amount) })
      }
      amount = ''
      quickSelection = false
      success = isAdmin ? `Compra de $${savedAmount} agregada.` : `Solicitud de $${savedAmount} enviada al admin.`
      onAdded?.()
    } catch (cause) {
      error = userFacingError(cause, 'No se pudo cargar la compra')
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
  {#if success}<p class="success" role="status">{success}</p>{/if}
  {#if isAdmin}
    <div class="field">
      <label for="buyin-player">Jugador</label>
      <select id="buyin-player" bind:value={selectedPlayer} disabled={disabled || loading} required>
        <option value="">Seleccionar...</option>
        {#each players as player}
          <option value={playerKey(player)} disabled={pendingPlayerIds.includes(playerKey(player))}>
            {playerLabel(player)}{pendingPlayerIds.includes(playerKey(player)) ? ' · compra pendiente' : ''}
          </option>
        {/each}
      </select>
    </div>
  {/if}
  <fieldset class="quick-buyins" disabled={disabled || loading || (!isAdmin && hasPending)}>
    <legend>Montos rápidos</legend>
    <p class="quick-hint">Hasta el promedio de entrada: ${averageEntry.toLocaleString('es-AR', { maximumFractionDigits: 2 })}. El monto manual es libre.</p>
    <div class="quick-options">
      {#each quickAmounts.slice(0, visibleQuickCount) as preset}
        <button type="button" class="quick-amount" class:selected={quickSelection && Number(amount) === preset} aria-pressed={quickSelection && Number(amount) === preset} onclick={() => { amount = preset; quickSelection = true; success = '' }}>
          ${preset.toLocaleString('es-AR')}
        </button>
      {/each}
      {#if quickAmounts.length > visibleQuickCount}
        <button type="button" class="more-amounts" onclick={() => visibleQuickCount += 8}>Ver más montos</button>
      {/if}
    </div>
    {#if quickAmounts.length === 0}<p class="quick-hint">No hay montos rápidos disponibles con este promedio. Podés ingresar un monto manual.</p>{/if}
  </fieldset>
  {#if !quickAmountValid}<p class="pending" role="status">El promedio bajó. Elegí otro monto rápido o ingresá un monto manual.</p>{/if}
  <div class="field">
    <label for="buyin-amount">Monto (ARS)</label>
    <input id="buyin-amount" type="number" bind:value={amount} oninput={() => quickSelection = false} min="1" max="100000000" step="1" inputmode="numeric" placeholder="0" disabled={disabled || loading || (!isAdmin && hasPending)} required />
  </div>
  <button type="submit" disabled={!validAmount(amount) || !quickAmountValid || loading || disabled || (isAdmin ? !selectedPlayer || selectedHasPending : hasPending)}>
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
  .success { margin: 0; padding: 0.6rem; border-radius: var(--radius-sm); color: var(--success); background: var(--success-bg); font-size: 0.85rem; }
  .quick-buyins { padding: 0; border: 0; min-width: 0; }
  legend { padding: 0; font-size: 0.9rem; font-weight: 650; }
  .quick-hint { margin: 0.35rem 0 0.6rem; font-size: 0.8rem; color: var(--text-secondary); }
  .quick-options { display: flex; flex-wrap: wrap; gap: 0.45rem; }
  .quick-amount, .more-amounts { padding: 0.55rem 0.8rem; background: var(--surface-alt); color: var(--text); border: 1px solid var(--border); }
  .quick-amount.selected { background: var(--primary); color: white; border-color: var(--primary); }
  .quick-amount:hover, .more-amounts:hover { background: var(--chip-bg); color: var(--text); }
</style>
