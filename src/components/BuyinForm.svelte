<script>
  import { createAdminBuyin, createPlayerBuyin, discardPendingBuyin, getPendingBuyin, retryPendingBuyin } from '../lib/services/buyinService.js'
  import { userFacingError } from '../lib/utils/errors.js'
  import { formatMoney } from '../lib/utils/format.js'
  import DiscardAttempt from './DiscardAttempt.svelte'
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
    busy = $bindable(false),
    dialog = false,
    disabled = false,
    onAdded,
    onClose,
  } = $props()
  /** @type {string | number | undefined} */
  let amount = $state('')
  /** @type {{playerId?: string, amount: number} | null} */
  let recovery = $state(null)
  let error = $state('')
  let success = $state('')
  let quickSelection = $state(false)
  let visibleQuickCount = $state(8)
  let quickAmounts = $derived(getQuickBuyinAmounts(averageEntry))
  let quickAmountValid = $derived(!quickSelection || quickAmounts.includes(Number(amount)))

  let selectedHasPending = $derived(Boolean(selectedPlayer) && pendingPlayerIds.includes(selectedPlayer))
  let recoveryPlayer = $derived(players.find((player) => playerKey(player) === recovery?.playerId))

  $effect(() => {
    recovery = getPendingBuyin(sessionId)
  })

  /** @param {unknown} value */
  function validAmount(value) {
    const amount = Number(value)
    return Number.isSafeInteger(amount) && amount > 0 && amount <= 100_000_000
  }

  /** @param {Player} player */
  function playerKey(player) {
    return player.userId || player.playerId || player.displayName
  }

  /** @param {Player} player */
  function playerLabel(player) {
    return `Lugar ${player.seatNumber || '—'} · ${player.displayName}`
  }

  /** @param {number} captureAmount @param {string} playerId @param {() => Promise<unknown>} submit */
  async function save(captureAmount, playerId, submit) {
    const player = players.find((item) => playerKey(item) === playerId)
    busy = true
    error = ''
    success = ''
    try {
      await submit()
      selectedPlayer = ''
      amount = ''
      quickSelection = false
      success = `Compra de ${formatMoney(captureAmount)} agregada${isAdmin && player ? ` a ${player.displayName}` : ''}.`
      onAdded?.(success)
    } catch (cause) {
      error = userFacingError(cause, 'No se pudo cargar la compra')
    } finally {
      recovery = getPendingBuyin(sessionId)
      busy = false
    }
  }

  /** @param {SubmitEvent} event */
  function handleSubmit(event) {
    event.preventDefault()
    if (!validAmount(amount) || !quickAmountValid || disabled || busy || recovery) return
    if (isAdmin && (!selectedPlayer || selectedHasPending)) return
    if (!isAdmin && (!currentPlayer || hasPending)) return
    const value = Number(amount)
    save(value, selectedPlayer, () => isAdmin
      ? createAdminBuyin({ sessionId, playerId: selectedPlayer, amount: value })
      : createPlayerBuyin({ sessionId, amount: value }))
  }

  function retry() {
    if (!recovery || disabled || busy) return
    save(recovery.amount, recovery.playerId ?? '', () => retryPendingBuyin(sessionId))
  }

  function discard() {
    discardPendingBuyin(sessionId)
    recovery = null
    error = ''
  }
</script>

<form onsubmit={handleSubmit} class="buyin-form" class:dialog>
  {#if !dialog}<h3>{isAdmin ? 'Agregar compra' : 'Cargar mi compra'}</h3>{/if}
  <p class="hint">
    {isAdmin
      ? 'Se confirma automáticamente y se notifica al jugador registrado.'
      : 'Tu compra se registra y se confirma en el momento.'}
  </p>
  {#if !isAdmin && hasPending}<p class="pending">Ya tenés una compra pendiente.</p>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if success}<p class="success" role="status">{success}</p>{/if}
  {#if recovery}
    <p class="pending" role="status">
      Quedó una compra sin verificar{recoveryPlayer ? ` de ${recoveryPlayer.displayName}` : ''}. Reintentá para confirmar si se guardó.
    </p>
    <button type="button" onclick={retry} disabled={disabled || busy}>
      {busy ? 'Verificando…' : `Reintentar compra de ${formatMoney(recovery.amount)}`}
    </button>
    <DiscardAttempt disabled={busy} onDiscard={discard}
      warning="Revisá antes si la compra ya figura en la partida. Descartar solo borra el intento de este dispositivo y no anula una compra registrada." />
  {:else}
    {#if isAdmin}
      <div class="field">
        <label for="buyin-player">Jugador</label>
        <select id="buyin-player" bind:value={selectedPlayer} disabled={disabled || busy} required>
          <option value="">Seleccionar...</option>
          {#each players as player}
            <option value={playerKey(player)} disabled={pendingPlayerIds.includes(playerKey(player))}>
              {playerLabel(player)}{pendingPlayerIds.includes(playerKey(player)) ? ' · compra pendiente' : ''}
            </option>
          {/each}
        </select>
      </div>
    {/if}
    <fieldset class="quick-buyins" disabled={disabled || busy || (!isAdmin && hasPending)}>
      <legend>Montos rápidos</legend>
      <p class="quick-hint">Llegan hasta la entrada promedio ({formatMoney(averageEntry)}). También podés escribir otro monto.</p>
      <div class="quick-options">
        {#each quickAmounts.slice(0, visibleQuickCount) as preset}
          <button type="button" class="quick-amount" class:selected={quickSelection && Number(amount) === preset} aria-pressed={quickSelection && Number(amount) === preset} onclick={() => { amount = preset; quickSelection = true; success = '' }}>
            {formatMoney(preset)}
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
      <input id="buyin-amount" type="number" bind:value={amount} oninput={() => quickSelection = false} min="1" max="100000000" step="1" inputmode="numeric" placeholder="0" disabled={disabled || busy || (!isAdmin && hasPending)} required />
    </div>
    <button type="submit" disabled={!validAmount(amount) || !quickAmountValid || busy || disabled || (isAdmin ? !selectedPlayer || selectedHasPending : hasPending)}>
      {busy ? 'Guardando...' : isAdmin ? 'Agregar compra' : 'Cargar compra'}
    </button>
  {/if}
  {#if dialog}
    <button type="button" class="back" onclick={onClose} disabled={busy}>Volver</button>
  {/if}
</form>

<style>
  .buyin-form { display: flex; flex-direction: column; gap: 0.8rem; padding: 1rem; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow-sm); }
  .dialog { padding: 0; border: 0; box-shadow: none; }
  h3 { margin: 0; font-size: 1.04rem; letter-spacing: -0.015em; }
  .hint { margin: -0.35rem 0 0; color: var(--text-secondary); font-size: 0.85rem; }
  .field { display: flex; flex-direction: column; gap: 0.3rem; }
  .field label { font-size: 0.8rem; color: var(--text-secondary); font-weight: 600; }
  select, input { min-height: 44px; min-width: 0; padding: 0.65rem; border: 1px solid var(--border); border-radius: var(--radius-sm); }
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
  .back { color: var(--text); background: var(--surface-alt); border: 1px solid var(--border); }
  .back:hover { background: var(--chip-bg); }
  .quick-amount.selected { background: var(--primary); color: white; border-color: var(--primary); }
  .quick-amount:hover, .more-amounts:hover { background: var(--chip-bg); color: var(--text); }
</style>
