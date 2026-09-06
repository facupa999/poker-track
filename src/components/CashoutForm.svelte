<script>
  import { replaceCashouts } from '../lib/services/cashoutService.js'
  import { MAX_CASHOUT_AMOUNT, reconcileCashoutAmounts } from '../lib/utils/cashoutAdjustment.js'

  let { sessionId, players, cashouts = [], expectedTotal, disabled = false, onDone } = $props()
  let amounts = $state({})
  let saving = $state(false)
  let error = $state('')
  let resolutionMode = $state('split')
  let responsiblePlayerId = $state('')

  const playerId = (player) => player.userId || player.playerId || player.displayName

  $effect(() => {
    amounts = Object.fromEntries(players.map((player) => {
      const id = playerId(player)
      const amount = cashouts
        .filter((cashout) => cashout.playerId === id)
        .reduce((sum, cashout) => sum + cashout.amount, 0)
      return [id, amount]
    }))
  })

  let playerIds = $derived(players.map(playerId))
  let totalCashouts = $derived(
    Object.values(amounts).reduce((sum, amount) => sum + (Number(amount) || 0), 0)
  )
  let allValid = $derived(players.every((player) => {
    const id = playerId(player)
    const raw = amounts[id]
    const value = Number(raw)
    return raw !== undefined && raw !== ''
      && Number.isSafeInteger(value) && value >= 0 && value <= MAX_CASHOUT_AMOUNT
  }))
  let balanced = $derived(allValid && totalCashouts === expectedTotal)
  let difference = $derived(expectedTotal - totalCashouts)
  let singleCandidates = $derived(players.filter((player) => {
    const id = playerId(player)
    const amount = Number(amounts[id])
    return difference > 0
      ? amount + difference <= MAX_CASHOUT_AMOUNT
      : amount >= Math.abs(difference)
  }))
  let reconciliation = $derived(allValid
    ? reconcileCashoutAmounts({
        amounts,
        playerIds,
        expectedTotal,
        mode: resolutionMode,
        playerId: responsiblePlayerId,
      })
    : { ok: false, reason: 'Completá todos los cash-outs' })
  let canSubmit = $derived(allValid && (balanced || reconciliation.ok))

  $effect(() => {
    if (!singleCandidates.some((player) => playerId(player) === responsiblePlayerId)) {
      responsiblePlayerId = singleCandidates.length > 0 ? playerId(singleCandidates[0]) : ''
    }
  })

  async function handleSubmit(event) {
    event.preventDefault()
    if (!canSubmit || disabled) return
    saving = true
    error = ''
    try {
      const normalized = balanced
        ? Object.fromEntries(Object.entries(amounts).map(([id, amount]) => [id, Number(amount)]))
        : reconciliation.amounts
      await replaceCashouts({ sessionId, amounts: normalized })
      onDone?.()
    } catch (cause) {
      error = cause.message || 'No se pudieron guardar los cash-outs'
    } finally {
      saving = false
    }
  }

  function setAmount(id, value) {
    amounts = { ...amounts, [id]: value }
  }
</script>

<form class="cashout-form" onsubmit={handleSubmit}>
  <h3>Cash-outs — Stack final de cada jugador</h3>
  <p class="hint">Ingresá cuánto se lleva cada uno en efectivo, incluido cero.</p>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <div class="balance" class:balanced>
    <span>Ingresado <strong>${totalCashouts.toLocaleString()}</strong></span>
    <span>Pozo <strong>${expectedTotal.toLocaleString()}</strong></span>
  </div>
  {#if allValid && !balanced}
    <p class="difference" role="status">
      {difference > 0 ? `Faltan $${difference.toLocaleString()}` : `Sobran $${Math.abs(difference).toLocaleString()}`}
    </p>
    <fieldset class="resolution">
      <legend>¿Cómo querés resolver la diferencia?</legend>
      <label class="option">
        <input type="radio" name="resolution" value="split" bind:group={resolutionMode} disabled={disabled || saving} />
        Repartirla entre todos
      </label>
      <label class="option">
        <input type="radio" name="resolution" value="single" bind:group={resolutionMode} disabled={disabled || saving || singleCandidates.length === 0} />
        Que se encargue un jugador
      </label>
      {#if resolutionMode === 'single'}
        <select bind:value={responsiblePlayerId} disabled={disabled || saving || singleCandidates.length === 0} aria-label="Jugador responsable de la diferencia">
          {#each singleCandidates as player}
            <option value={playerId(player)}>{player.displayName}</option>
          {/each}
        </select>
        {#if singleCandidates.length === 0}
          <p class="resolution-error">Ningún jugador puede absorber toda la diferencia sin dejar un cash-out inválido.</p>
        {/if}
      {/if}
      {#if reconciliation.ok && reconciliation.adjustments.length > 0}
        <div class="preview" role="status">
          <strong>Ajuste que se aplicará:</strong>
          {#each reconciliation.adjustments as adjustment}
            {@const player = players.find((item) => playerId(item) === adjustment.id)}
            <span>{player?.displayName}: {adjustment.amount > 0 ? '+' : '−'}${Math.abs(adjustment.amount).toLocaleString()}</span>
          {/each}
        </div>
      {:else if !reconciliation.ok}
        <p class="resolution-error">{reconciliation.reason}</p>
      {/if}
    </fieldset>
  {/if}
  {#each players as player}
    {@const id = playerId(player)}
    <div class="field">
      <label for="cashout-{id}">{player.displayName}</label>
      <input
        id="cashout-{id}"
        type="number"
        value={amounts[id] ?? ''}
        oninput={(event) => setAmount(id, event.currentTarget.value)}
        min="0"
        max="100000000"
        step="1"
        inputmode="numeric"
        placeholder="0"
        disabled={disabled || saving}
        required
      />
    </div>
  {/each}
  <button type="submit" disabled={!canSubmit || saving || disabled}>
    {saving ? 'Guardando...' : balanced ? 'Calcular liquidación' : 'Resolver diferencia y calcular liquidación'}
  </button>
</form>

<style>
  .cashout-form { display: flex; flex-direction: column; gap: 0.8rem; padding: 1rem; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow-sm); }
  h3 { margin: 0; font-size: 1.04rem; letter-spacing: -0.015em; }
  .hint { margin: 0; font-size: 0.85rem; color: var(--text-secondary); }
  .balance { display: flex; justify-content: space-between; gap: 1rem; padding: 0.65rem; border-radius: var(--radius-sm); background: var(--warning-bg); color: var(--warning-text); }
  .balance.balanced { background: var(--success-bg); color: var(--success); }
  .difference { margin: 0; text-align: center; color: var(--warning-text); font-weight: 600; font-size: 0.9rem; }
  .resolution { display: flex; flex-direction: column; gap: 0.55rem; margin: 0; padding: 0.75rem; border: 1px solid var(--border); border-radius: var(--radius-sm); }
  .resolution legend { padding: 0 0.25rem; font-size: 0.9rem; font-weight: 700; }
  .option { display: flex; align-items: center; gap: 0.5rem; font-size: 0.9rem; }
  .option input { margin: 0; }
  .resolution select { width: 100%; padding: 0.55rem; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface); color: var(--text); }
  .preview { display: flex; flex-direction: column; gap: 0.2rem; padding: 0.55rem; border-radius: var(--radius-sm); background: var(--surface-alt); font-size: 0.85rem; }
  .resolution-error { margin: 0; color: var(--danger); font-size: 0.85rem; }
  .field { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
  .field label { font-size: 0.95rem; font-weight: 600; }
  .field input { width: 130px; padding: 0.55rem; border: 1px solid var(--border); border-radius: var(--radius-sm); text-align: right; }
  button { min-height: 46px; padding: 0.65rem; background: var(--accent); color: white; border: none; border-radius: var(--radius-sm); font-weight: 700; font-size: 0.95rem; }
  button:hover { background: var(--accent-hover); }
  button:disabled { opacity: 0.55; }
  .error { margin: 0; font-size: 0.85rem; color: var(--danger); text-align: center; padding: 0.5rem; background: var(--danger-bg); border-radius: var(--radius-sm); }
</style>
