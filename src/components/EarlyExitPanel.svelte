<script>
  import {
    correctAdvancePayment,
    correctEarlyExit,
    reactivatePlayer,
    recordAdvancePayment,
    requestEarlyExit,
    resolveAdvancePayment,
    resolveEarlyExit,
  } from '../lib/services/earlyExitService.js'
  import { userFacingError } from '../lib/utils/errors.js'
  import { formatMoney } from '../lib/utils/format.js'

  /** @type {{sessionId: string, players: Player[], earlyExits: ExitRecord[], advancePayments: PaymentRecord[], currentUserId: string, isAdmin: boolean, isSessionAdmin: boolean, inPlay: boolean, disabled?: boolean}} */
  let {
    sessionId,
    players,
    earlyExits,
    advancePayments,
    currentUserId,
    isAdmin,
    isSessionAdmin,
    inPlay,
    disabled = false,
  } = $props()

  /** @type {Record<string, number|string>} */
  let exitAmounts = $state({})
  /** @type {Record<string,string>} */
  let paymentReceivers = $state({})
  /** @type {Record<string,number|string>} */
  let correctionAmounts = $state({})
  /** @type {Record<string,string>} */
  let correctionReceivers = $state({})
  /** @type {Record<string,string>} */
  let correctionReasons = $state({})
  let busyKey = $state('')
  let error = $state('')

  /** @param {Player} player */
  const keyOf = (player) => player.userId || player.playerId || player.displayName
  /** @param {Player} player */
  const stateOf = (player) => player.state || 'active'
  /** @param {Player} player */
  const playerLabel = (player) => `Lugar ${player.seatNumber || '—'} · ${player.displayName}`
  const activePlayers = $derived(players.filter((player) => stateOf(player) === 'active'))
  const currentExits = $derived(earlyExits.filter((exit) => exit.status === 'confirmed'))
  const pendingExits = $derived(earlyExits.filter((exit) => exit.status === 'pending'))
  const auditExits = $derived(earlyExits.filter((exit) => ['rejected', 'superseded'].includes(exit.status)))
  const auditPayments = $derived(advancePayments.filter((payment) => ['cancelled', 'superseded'].includes(payment.status)))

  /** @param {ExitRecord} exit */
  function activePayment(exit) {
    const rootId = exit.rootExitId || exit.id
    return advancePayments.find((payment) =>
      (payment.exitRootId || payment.exitId) === rootId && ['pending', 'confirmed'].includes(payment.status))
  }

  /** @param {ExitRecord} exit */
  function outcomeText(exit) {
    if (exit.result > 0) return `Ganó ${formatMoney(exit.result)}`
    if (exit.result < 0) return `Perdió ${formatMoney(-exit.result)}`
    return 'Quedó empatado'
  }

  /** @param {string} fromPlayerId */
  function candidates(fromPlayerId) {
    return activePlayers.filter((player) => keyOf(player) !== fromPlayerId)
  }

  /** @param {Player} player */
  function mayRequest(player) {
    const id = keyOf(player)
    return inPlay && stateOf(player) === 'active'
      && !(isSessionAdmin && id === currentUserId)
      && ((player.userId && id === currentUserId) || (!player.userId && isAdmin))
  }

  /** @param {ExitRecord} exit */
  function mayRecordPayment(exit) {
    const player = players.find((item) => keyOf(item) === exit.playerId)
    return inPlay && exit.result < 0 && !activePayment(exit)
      && ((player?.userId && exit.playerId === currentUserId) || (!player?.userId && isAdmin))
  }

  /** @param {string} key @param {() => Promise<unknown>} action */
  async function run(key, action) {
    busyKey = key
    error = ''
    try {
      await action()
    } catch (cause) {
      error = userFacingError(cause, 'No se pudo completar la acción')
    } finally {
      busyKey = ''
    }
  }

  /** @param {Player} player */
  function submitExit(player) {
    const playerId = keyOf(player)
    const amount = Number(exitAmounts[playerId])
    if (!Number.isSafeInteger(amount) || amount < 0) return
    run(`exit-${playerId}`, async () => {
      await requestEarlyExit({ sessionId, playerId, cashoutAmount: amount })
      exitAmounts = { ...exitAmounts, [playerId]: '' }
    })
  }

  /** @param {ExitRecord} exit */
  function submitPayment(exit) {
    const options = candidates(exit.playerId)
    const toPlayerId = paymentReceivers[exit.id] || (options[0] ? keyOf(options[0]) : '')
    if (!toPlayerId) return
    run(`payment-${exit.id}`, () => recordAdvancePayment({ exitId: exit.id, toPlayerId }))
  }

  /** @param {ExitRecord} exit */
  function submitExitCorrection(exit) {
    const amount = Number(correctionAmounts[exit.id])
    if (!Number.isSafeInteger(amount) || amount < 0) return
    run(`correct-exit-${exit.id}`, () => correctEarlyExit({ exitId: exit.id, cashoutAmount: amount, reason: correctionReasons[exit.id] || '' }))
  }

  /** @param {PaymentRecord} payment @param {string} reason */
  function submitPaymentCorrection(payment, reason) {
    const options = candidates(payment.fromPlayerId)
    const toPlayerId = correctionReceivers[payment.id] || (options[0] ? keyOf(options[0]) : '')
    if (!toPlayerId) return
    run(`correct-payment-${payment.id}`, () => correctAdvancePayment({ paymentId: payment.id, toPlayerId, reason }))
  }
</script>

<section class="early-exits">
  <h3>Salidas anticipadas</h3>
  {#if inPlay && isAdmin}
    <p class="hint">Cada jugador pide su salida desde su cuenta y vos la confirmás. Por los invitados la pedís vos.{isSessionAdmin ? ' Para retirarte, primero transferí el rol de admin.' : ''}</p>
  {:else if players.some(mayRequest)}
    <p class="hint">Si te vas antes, anotá tus fichas. El admin confirma el resultado.</p>
  {/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}

  {#each players.filter(mayRequest) as player}
    {@const id = keyOf(player)}
    <div class="request-row">
      <label for="early-exit-{id}">{id === currentUserId ? 'Mis fichas al retirarme' : `Fichas de ${player.displayName} (lugar ${player.seatNumber || '—'})`}</label>
      <div class="inline-form">
        <input
          id="early-exit-{id}"
          type="number"
          min="0"
          max="100000000"
          step="1"
          inputmode="numeric"
          bind:value={exitAmounts[id]}
          disabled={disabled || Boolean(busyKey)}
          placeholder="0"
        />
        <button onclick={() => submitExit(player)} disabled={disabled || Boolean(busyKey) || exitAmounts[id] === undefined || exitAmounts[id] === ''}>
          Solicitar salida
        </button>
      </div>
    </div>
  {/each}

  {#if pendingExits.length > 0}
    <div class="event-list">
      <strong>Esperando confirmación</strong>
      {#each pendingExits as exit}
        <article class="event pending">
          <div><b>{exit.playerDisplayName}</b> retira {formatMoney(exit.cashoutAmount)} · {outcomeText(exit)}</div>
        </article>
      {/each}
    </div>
  {/if}

  {#if currentExits.length > 0}
    <div class="event-list">
      <strong>Salidas confirmadas</strong>
      {#each currentExits as exit}
        {@const payment = activePayment(exit)}
        <article class="event">
          <div class="event-title">
            <b>{exit.playerDisplayName}</b>
            <span class:win={exit.result > 0} class:loss={exit.result < 0}>{outcomeText(exit)}</span>
          </div>
          <span>Fichas retiradas: {formatMoney(exit.cashoutAmount)}</span>
          {#if exit.reenteredAt}<span class="reentered">↩ Reingresó a la partida</span>{/if}
          {#if payment}
            <div class="payment" class:pending={payment.status === 'pending'}>
              <span>Pago a {payment.toPlayerDisplayName}: {formatMoney(payment.amount)} · {payment.status === 'confirmed' ? 'confirmado' : 'pendiente'}</span>
              {#if inPlay && !isAdmin && payment.status === 'pending' && payment.toPlayerId === currentUserId}
                <div class="actions">
                  <button onclick={() => run(`confirm-payment-${payment.id}`, () => resolveAdvancePayment({ paymentId: payment.id, decision: 'confirmed' }))} disabled={disabled || Boolean(busyKey)}>Confirmar recepción</button>
                  <button class="danger" onclick={() => run(`cancel-payment-${payment.id}`, () => resolveAdvancePayment({ paymentId: payment.id, decision: 'cancelled' }))} disabled={disabled || Boolean(busyKey)}>No lo recibí</button>
                </div>
              {/if}
            </div>
          {:else if mayRecordPayment(exit)}
            <span>Si ya se pagó, indicá a quién:</span>
            <div class="inline-form compact">
              <select bind:value={paymentReceivers[exit.id]} disabled={disabled || Boolean(busyKey)} aria-label="Jugador que recibe el pago">
                {#each candidates(exit.playerId) as player}
                  <option value={keyOf(player)}>{playerLabel(player)}</option>
                {/each}
              </select>
              <button onclick={() => submitPayment(exit)} disabled={disabled || Boolean(busyKey) || candidates(exit.playerId).length === 0}>Registrar pago</button>
            </div>
          {/if}
          {#if isAdmin && inPlay}
            {#if players.find((player) => keyOf(player) === exit.playerId)?.latestExitId === exit.id}
              <button class="secondary" onclick={() => run(`reactivate-${exit.playerId}`, () => reactivatePlayer({ sessionId, playerId: exit.playerId }))} disabled={disabled || Boolean(busyKey)}>Reactivar jugador</button>
            {/if}
            <details>
              <summary>Corregir esta salida</summary>
              <div class="admin-tools">
                <input type="text" bind:value={correctionReasons[exit.id]} maxlength="240" placeholder="Motivo (opcional)" aria-label="Motivo de la corrección" disabled={disabled || Boolean(busyKey)} />
                <div class="inline-form compact">
                  <input type="number" inputmode="numeric" min="0" max="100000000" step="1" placeholder={String(exit.cashoutAmount)} bind:value={correctionAmounts[exit.id]} aria-label="Corregir fichas retiradas" disabled={disabled || Boolean(busyKey)} />
                  <button onclick={() => submitExitCorrection(exit)} disabled={disabled || Boolean(busyKey) || correctionAmounts[exit.id] === undefined || correctionAmounts[exit.id] === ''}>Corregir fichas</button>
                </div>
                {#if payment}
                  <div class="inline-form compact">
                    <select bind:value={correctionReceivers[payment.id]} disabled={disabled || Boolean(busyKey)} aria-label="Corregir receptor">
                      {#each candidates(payment.fromPlayerId) as player}
                        <option value={keyOf(player)}>{playerLabel(player)}</option>
                      {/each}
                    </select>
                    <button onclick={() => submitPaymentCorrection(payment, correctionReasons[exit.id] || '')} disabled={disabled || Boolean(busyKey) || candidates(payment.fromPlayerId).length === 0}>Corregir receptor</button>
                  </div>
                {/if}
              </div>
            </details>
          {/if}
        </article>
      {/each}
    </div>
  {/if}

  {#if auditExits.length > 0 || auditPayments.length > 0}
    <details>
      <summary>Historial de correcciones y cancelaciones</summary>
      {#each auditExits as exit}
        <p>{exit.playerDisplayName}: salida por {formatMoney(exit.cashoutAmount)} · {exit.status === 'superseded' ? 'corregida' : 'rechazada'}</p>
      {/each}
      {#each auditPayments as payment}
        <p>{payment.fromPlayerDisplayName} → {payment.toPlayerDisplayName}: {formatMoney(payment.amount)} · {payment.status === 'superseded' ? 'corregido' : 'cancelado'}</p>
      {/each}
    </details>
  {/if}
</section>

<style>
  .early-exits { display: flex; flex-direction: column; gap: 0.8rem; padding: 1rem; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow-sm); }
  h3, p { margin: 0; }
  .hint { color: var(--text-secondary); font-size: 0.85rem; }
  .request-row, .event-list, .event, .payment, .admin-tools { display: flex; flex-direction: column; gap: 0.5rem; }
  .request-row label, .event-list > strong { font-size: 0.9rem; }
  .inline-form { display: flex; gap: 0.5rem; }
  .inline-form input { width: 130px; }
  input, select { min-width: 0; padding: 0.55rem; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface); color: var(--text); }
  select { flex: 1; }
  button { min-height: 44px; padding: 0.55rem 0.85rem; border: none; border-radius: var(--radius-sm); background: var(--primary); color: white; font-weight: 700; }
  button:hover { background: var(--primary-hover); }
  button:disabled { opacity: 0.5; }
  .event { padding: 0.75rem; border: 1px solid var(--border); border-radius: var(--radius-sm); font-size: 0.88rem; }
  .event.pending, .payment.pending { background: var(--warning-bg); }
  .event-title { display: flex; justify-content: space-between; gap: 0.5rem; }
  .event-title span, .event > span { color: var(--text-secondary); }
  .event-title .win { color: var(--success); font-weight: 700; }
  .event-title .loss { color: var(--danger); font-weight: 700; }
  .reentered { color: var(--link) !important; font-weight: 600; }
  .payment { padding: 0.55rem; background: var(--surface-alt); border-radius: var(--radius-sm); }
  .actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }
  .danger { background: var(--surface); color: var(--danger); border: 1px solid var(--border); }
  .secondary { background: var(--surface-alt); color: var(--text); }
  .danger:hover { background: var(--danger-bg); }
  .secondary:hover { background: var(--chip-bg); }
  .compact { flex-wrap: wrap; }
  .compact input { flex: 1; }
  details { font-size: 0.85rem; color: var(--text-secondary); }
  summary { min-height: 44px; padding-block: 0.7rem; cursor: pointer; }
  details p { margin-top: 0.35rem; }
  .error { color: var(--danger); background: var(--danger-bg); padding: 0.6rem; border-radius: var(--radius-sm); }
  /* On phones the section toggle already shows the title. */
  @media (max-width: 520px) { h3 { display: none; } .inline-form { flex-direction: column; } .inline-form input { width: auto; } }
</style>
