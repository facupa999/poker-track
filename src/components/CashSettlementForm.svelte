<script>
  import { discardPendingCashPayment, pendingCashPayment, recordSettlementCashPayment } from '../lib/services/settlementService.js'
  import { userFacingError } from '../lib/utils/errors.js'
  import { formatMoney } from '../lib/utils/format.js'
  import { MAX_CASHOUT_AMOUNT } from '../lib/utils/cashoutAdjustment.js'
  import { playerKey } from '../../functions/sessionPlayers.js'
  import { transferBalances } from '../../functions/settlement.js'
  import DiscardAttempt from './DiscardAttempt.svelte'
  import Modal from './Modal.svelte'

  /** @type {{sessionId: string, closedAtMs: number|null, players: Player[], transfers: Transfer[], currentUserId: string, isAdmin: boolean, disabled?: boolean}} */
  let { sessionId, closedAtMs, players, transfers, currentUserId, isAdmin, disabled = false } = $props()

  let open = $state(false)
  let saving = $state(false)
  let fromPlayerId = $state('')
  let toPlayerId = $state('')
  /** @type {number | undefined} */
  let amount = $state(undefined)
  let error = $state('')
  let feedback = $state('')
  /** @type {CashPayment | null} */
  let pending = $state(null)

  $effect(() => {
    pending = pendingCashPayment(sessionId)
    open = false
  })

  /** @param {Player} player */
  const playerLabel = (player) => player.seatNumber ? `Lugar ${player.seatNumber} · ${player.displayName}` : player.displayName

  let outstanding = $derived(transferBalances(transfers.filter((transfer) => transfer.status === 'pending')))
  let payers = $derived(players.filter((player) => outstanding.get(playerKey(player)) > 0
    && (isAdmin || player.userId === currentUserId)))
  let receivers = $derived(players.filter((player) => outstanding.get(playerKey(player)) < 0))
  let limit = $derived(Math.min(
    MAX_CASHOUT_AMOUNT,
    outstanding.get(fromPlayerId) ?? 0,
    -(outstanding.get(toPlayerId) ?? 0),
  ))
  let canSubmit = $derived(amount !== undefined && Number.isSafeInteger(amount) && amount > 0 && amount <= limit
    && payers.some((player) => playerKey(player) === fromPlayerId)
    && receivers.some((player) => playerKey(player) === toPlayerId))

  function start() {
    fromPlayerId = payers.some((player) => player.userId === currentUserId)
      ? currentUserId
      : payers.length === 1 ? playerKey(payers[0]) : ''
    toPlayerId = ''
    amount = undefined
    error = ''
    feedback = ''
    open = true
  }

  function discard() {
    discardPendingCashPayment(sessionId)
    pending = null
    error = ''
  }

  /** @param {SubmitEvent} event */
  async function save(event) {
    event.preventDefault()
    if (saving || disabled || (!pending && (!canSubmit || amount === undefined))) return
    const payment = pending ? pendingCashPayment(sessionId) : { sessionId, closedAtMs, fromPlayerId, toPlayerId, amount: Number(amount) }
    if (!payment) {
      pending = null
      return
    }
    saving = true
    error = ''
    feedback = ''
    try {
      await recordSettlementCashPayment(payment)
      open = false
      feedback = `Registraste ${formatMoney(payment.amount)} en efectivo.`
    } catch (cause) {
      if (pendingCashPayment(sessionId)) open = false
      error = userFacingError(cause, 'No se pudo registrar el pago en efectivo')
    } finally {
      pending = pendingCashPayment(sessionId)
      saving = false
    }
  }
</script>

{#if pending && !open}
  <form onsubmit={save}>
    <p role="status">Pago en efectivo sin confirmar por {formatMoney(pending.amount)}. Reintentá para verificarlo sin duplicarlo.</p>
    <button type="submit" disabled={saving || disabled}>{saving ? 'Verificando…' : 'Reintentar pago en efectivo'}</button>
    <DiscardAttempt disabled={saving} onDiscard={discard}
      warning="Revisá antes si el pago ya figura en la liquidación. Descartar solo borra el intento de este dispositivo y no anula un pago registrado." />
  </form>
{:else if payers.length > 0 && receivers.length > 0}
  <button class="cash-button" onclick={start} {disabled}>Registrar pago en efectivo</button>
{/if}
{#if error && !open}<p class="error" role="alert">{error}</p>{/if}
{#if feedback}<p class="feedback" role="status">{feedback}</p>{/if}

{#if open}
  <Modal title="Registrar pago en efectivo" onClose={() => open = false} closeDisabled={saving}>
    <p class="hint">Registrá el efectivo que ya se entregó. La aplicación actualizará las transferencias pendientes.</p>
    <form onsubmit={save}>
      <fieldset disabled={saving || disabled}>
        {#if isAdmin}
          <label for="cash-payer">Quién pagó</label>
          <select id="cash-payer" bind:value={fromPlayerId} required>
            <option value="">Elegí quién pagó</option>
            {#each payers as player (playerKey(player))}
              <option value={playerKey(player)}>{playerLabel(player)}</option>
            {/each}
          </select>
        {/if}
        <label for="cash-receiver">Quién recibió</label>
        <select id="cash-receiver" bind:value={toPlayerId} required>
          <option value="">Elegí quién recibió</option>
          {#each receivers as player (playerKey(player))}
            <option value={playerKey(player)}>{playerLabel(player)}</option>
          {/each}
        </select>
        <label for="cash-amount">Monto en pesos</label>
        <input id="cash-amount" type="number" inputmode="numeric" min="1" max={Math.max(1, limit)} step="1" bind:value={amount} aria-describedby={limit > 0 ? 'cash-limit' : undefined} required />
        {#if limit > 0}<p class="hint" id="cash-limit">Máximo para este pago: {formatMoney(limit)}</p>{/if}
      </fieldset>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      <div class="actions">
        <button type="button" class="secondary" onclick={() => open = false} disabled={saving}>Volver</button>
        <button type="submit" disabled={saving || disabled || !canSubmit}>{saving ? 'Guardando…' : 'Confirmar pago en efectivo'}</button>
      </div>
    </form>
  </Modal>
{/if}

<style>
  form, fieldset { display: grid; gap: 0.55rem; }
  fieldset { border: 0; min-width: 0; }
  label { font-size: 0.85rem; font-weight: 650; }
  input, select, button { min-height: 44px; min-width: 0; padding: 0.5rem 0.75rem; border-radius: var(--radius-sm); }
  input, select { width: 100%; border: 1px solid var(--border); }
  button { color: white; background: var(--primary); border: 1px solid transparent; font-size: 0.85rem; font-weight: 700; }
  button:disabled { opacity: 0.55; }
  .cash-button, .secondary { color: var(--link); border-color: var(--border); background: var(--surface-alt); }
  .actions { display: flex; justify-content: flex-end; gap: 0.55rem; flex-wrap: wrap; margin-top: 0.35rem; }
  .hint, .error, .feedback { font-size: 0.85rem; }
  .hint { color: var(--text-secondary); }
  .error { color: var(--danger); }
  .feedback { color: var(--success); margin-block: 0.5rem; }
</style>
