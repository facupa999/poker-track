<script>
  import { tick } from 'svelte'
  import { replaceCashouts } from '../lib/services/cashoutService.js'
  import { MAX_CASHOUT_AMOUNT, reconcileCashoutAmounts } from '../lib/utils/cashoutAdjustment.js'
  import { userFacingError } from '../lib/utils/errors.js'
  import ClosingProgress from './ClosingProgress.svelte'

  /** @type {{sessionId: string, players: Player[], draft?: Cashout[], cashouts?: Cashout[], edits?: Record<string, number|string>, expectedTotal: number, disabled?: boolean, saveDisabled?: boolean, onDone?: () => void}} */
  let { sessionId, players, draft = [], cashouts = [], edits = $bindable({}), expectedTotal, disabled = false, saveDisabled = false, onDone } = $props()
  let saving = $state(false)
  let error = $state('')
  let resolutionMode = $state('')
  let responsiblePlayerId = $state('')
  let reviewing = $state(false)
  /** @type {HTMLElement} */
  let stepHeading

  /** @param {Player} player */
  const playerId = (player) => player.userId || player.playerId || player.displayName
  /** @param {Player} player */
  const playerLabel = (player) => `Lugar ${player.seatNumber || '—'} · ${player.displayName}`

  let amounts = $derived.by(() => {
    const previous = cashouts.length > 0 ? cashouts : draft
    return Object.fromEntries(players.map((player) => {
      const id = playerId(player)
      if (Object.hasOwn(edits, id)) return [id, edits[id]]
      const saved = previous.filter((cashout) => cashout.playerId === id)
      const amount = saved
        .reduce((sum, cashout) => sum + cashout.amount, 0)
      return [id, saved.length > 0 ? amount : '']
    }))
  })

  let playerIds = $derived(players.map(playerId))
  let totalCashouts = $derived(
    Object.values(amounts).map(Number).reduce((sum, amount) => sum + (amount || 0), 0)
  )
  /** @param {unknown} raw */
  function validAmount(raw) {
    const value = Number(raw)
    return raw !== undefined && raw !== ''
      && Number.isSafeInteger(value) && value >= 0 && value <= MAX_CASHOUT_AMOUNT
  }

  let allValid = $derived(players.every((player) => validAmount(amounts[playerId(player)])))
  let missingPlayers = $derived(players.filter((player) => {
    const raw = amounts[playerId(player)]
    return raw === undefined || raw === ''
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
  /** @type {ReturnType<typeof reconcileCashoutAmounts>} */
  let reconciliation = $derived(allValid
    ? reconcileCashoutAmounts({
        amounts,
        playerIds,
        expectedTotal,
        mode: resolutionMode,
        playerId: responsiblePlayerId,
      })
    : { ok: false, reason: 'Completá todos los cash-outs' })
  let canSubmit = $derived(allValid && reconciliation.ok)

  $effect(() => {
    if (!singleCandidates.some((player) => playerId(player) === responsiblePlayerId)) {
      responsiblePlayerId = singleCandidates.length > 0 ? playerId(singleCandidates[0]) : ''
    }
  })

  /** @param {boolean} next */
  async function changeStep(next) {
    reviewing = next
    await tick()
    stepHeading?.focus()
  }

  /** @param {SubmitEvent} event */
  async function handleSubmit(event) {
    event.preventDefault()
    if (disabled || saving) return
    if (!reviewing) {
      if (allValid) await changeStep(true)
      return
    }
    if (!canSubmit || !reconciliation.ok || saveDisabled) return
    saving = true
    error = ''
    try {
      await replaceCashouts({ sessionId, amounts: reconciliation.amounts })
      onDone?.()
    } catch (cause) {
      error = userFacingError(cause, 'No se pudieron guardar los cash-outs')
    } finally {
      saving = false
    }
  }

  /** @param {string} id @param {string} value */
  function setAmount(id, value) {
    edits = { ...edits, [id]: value }
  }
</script>

<ClosingProgress step={reviewing ? 2 : 1} />
<form class="cashout-form" onsubmit={handleSubmit}>
  <h3 bind:this={stepHeading} tabindex="-1">{reviewing ? 'Revisá los montos antes de liquidar' : 'Fichas finales de cada jugador'}</h3>
  <p class="hint">{reviewing ? 'Comprobá los importes y resolvé cualquier diferencia con el pozo.' : 'Ingresá el valor en pesos de las fichas de cada jugador, incluido cero.'}</p>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <div class="balance" class:balanced>
    <span>Ingresado <strong>${totalCashouts.toLocaleString('es-AR')}</strong></span>
    <span>Pozo <strong>${expectedTotal.toLocaleString('es-AR')}</strong></span>
  </div>
  {#if reviewing && allValid && !balanced}
    <p class="difference" role="status">
      {difference > 0 ? `Faltan $${difference.toLocaleString('es-AR')}` : `Sobran $${Math.abs(difference).toLocaleString('es-AR')}`}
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
          <strong>Ajuste que se aplicará</strong>
          {#each reconciliation.adjustments as adjustment}
            {@const player = players.find((item) => playerId(item) === adjustment.id)}
            <span>{player?.displayName}: {adjustment.amount > 0 ? '+' : '−'}${Math.abs(adjustment.amount).toLocaleString('es-AR')}</span>
          {/each}
        </div>
      {:else if !reconciliation.ok}
        <p class="resolution-error">{reconciliation.reason}</p>
      {/if}
    </fieldset>
  {/if}
  {#if reviewing}
    <div class="review-list">
      {#each players as player}
        {@const id = playerId(player)}
        <div class="review-row"><span>{playerLabel(player)}</span><strong>${Number(reconciliation.ok ? reconciliation.amounts[id] : amounts[id]).toLocaleString('es-AR')}</strong></div>
      {/each}
    </div>
    {#if balanced}<p class="ready" role="status">Los montos coinciden con el pozo. Ya podés calcular la liquidación.</p>{/if}
    <button type="button" class="edit-amounts" onclick={() => changeStep(false)} disabled={saving || disabled}>Volver a los montos</button>
  {:else}
    <p class="hint" id="cashout-entry-status" role="status">
      {missingPlayers.length > 0
        ? `${players.length - missingPlayers.length} de ${players.length} montos ingresados.`
        : allValid
          ? 'Todos los montos están completos. Continuá para revisar el balance.'
          : 'Revisá los montos. Ingresá valores enteros entre $0 y $100.000.000.'}
    </p>
    {#each players as player}
    {@const id = playerId(player)}
    {@const invalid = amounts[id] !== '' && amounts[id] !== undefined && !validAmount(amounts[id])}
    <div class="field">
      <label for="cashout-{id}">{playerLabel(player)}</label>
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
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? 'cashout-entry-status' : undefined}
        disabled={disabled || saving}
        required
      />
    </div>
    {/each}
  {/if}
  {#if reviewing && saveDisabled && !disabled}
    <p class="hint" id="cashout-save-status" role="status">Podés seguir revisando los montos. Para guardar, esperá que la partida vuelva a estar sincronizada.</p>
  {/if}
  <button type="submit" disabled={!(reviewing ? canSubmit && !saveDisabled : allValid) || saving || disabled}
    aria-describedby={reviewing && saveDisabled && !disabled ? 'cashout-save-status' : !reviewing ? 'cashout-entry-status' : undefined}>
    {saving ? 'Guardando...' : !reviewing ? 'Revisar diferencias' : balanced ? 'Calcular liquidación' : 'Aplicar ajuste y calcular liquidación'}
  </button>
</form>

<style>
  .cashout-form { min-width: 0; display: flex; flex-direction: column; gap: 0.8rem; padding: 1rem; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow-sm); }
  h3 { margin: 0; font-size: 1.04rem; letter-spacing: 0; }
  .hint { margin: 0; overflow-wrap: anywhere; font-size: 0.85rem; color: var(--text-secondary); }
  .balance { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 1rem; padding: 0.65rem; border-radius: var(--radius-sm); background: var(--warning-bg); color: var(--warning-text); }
  .balance.balanced { background: var(--success-bg); color: var(--success); }
  .difference { margin: 0; text-align: center; color: var(--warning-text); font-weight: 600; font-size: 0.9rem; }
  .resolution { min-width: 0; display: flex; flex-direction: column; gap: 0.55rem; margin: 0; padding: 0.75rem; border: 1px solid var(--border); border-radius: var(--radius-sm); }
  .resolution legend { padding: 0 0.25rem; font-size: 0.9rem; font-weight: 700; }
  .option { display: flex; align-items: center; gap: 0.5rem; font-size: 0.9rem; }
  .option input { margin: 0; }
  .resolution select { width: 100%; padding: 0.55rem; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface); color: var(--text); }
  .preview { min-width: 0; overflow-wrap: anywhere; display: flex; flex-direction: column; gap: 0.2rem; padding: 0.55rem; border-radius: var(--radius-sm); background: var(--surface-alt); font-size: 0.85rem; }
  .resolution-error { margin: 0; color: var(--danger); font-size: 0.85rem; }
  .field { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
  .field label { min-width: 0; flex: 1; overflow-wrap: anywhere; font-size: 0.95rem; font-weight: 600; }
  .field input { min-width: 0; min-height: 44px; flex: 0 1 130px; width: min(130px, 48%); padding: 0.55rem; border: 1px solid var(--border); border-radius: var(--radius-sm); text-align: right; }
  .field input[aria-invalid="true"] { border-color: var(--danger); }
  button { min-height: 46px; padding: 0.65rem; background: var(--accent); color: white; border: none; border-radius: var(--radius-sm); font-weight: 700; font-size: 0.95rem; }
  button:hover { background: var(--accent-hover); }
  button:disabled { opacity: 0.55; }
  .error { margin: 0; font-size: 0.85rem; color: var(--danger); text-align: center; padding: 0.5rem; background: var(--danger-bg); border-radius: var(--radius-sm); }
  .review-list { display: flex; flex-direction: column; gap: 0.5rem; }
  .review-row { display: flex; justify-content: space-between; gap: 0.75rem; padding: 0.6rem; background: var(--surface-alt); border-radius: var(--radius-sm); font-size: 0.9rem; }
  .review-row span { min-width: 0; overflow-wrap: anywhere; }
  .review-row strong { flex-shrink: 0; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .ready { margin: 0; color: var(--success); font-size: 0.85rem; }
  .edit-amounts { color: var(--text); background: var(--surface-alt); border: 1px solid var(--border); }
  .edit-amounts:hover { background: var(--chip-bg); }
  @media (max-width: 380px) { .field input { flex-basis: 110px; width: 110px; } }
</style>
