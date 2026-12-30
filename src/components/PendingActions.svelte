<script>
  import { confirmBuyin, rejectBuyin, resolveBuyinCancellation } from '../lib/services/buyinService.js'
  import { resolveEarlyExit, resolveAdvancePayment } from '../lib/services/earlyExitService.js'
  import { userFacingError } from '../lib/utils/errors.js'
  import { formatMoney } from '../lib/utils/format.js'

  /** @type {{players: Player[], buyins: (Buyin & {id:string})[], earlyExits: ExitRecord[], advancePayments: PaymentRecord[], disabled?: boolean}} */
  let { buyins, earlyExits, advancePayments, players, disabled = false } = $props()
  let busyKey = $state('')
  let error = $state('')
  let message = $state('')
  /** @param {string} id */
  const nameOf = (id) => players.find((player) =>
    (player.userId || player.playerId || player.displayName) === id)?.displayName || 'Jugador'

  let pending = $derived([
    ...buyins.filter((item) => item.status === 'pending').map((item) => ({
      key: `buyin-${item.id}`, id: item.id, type: 'buyin', label: 'Compra',
      detail: `${nameOf(item.playerId)} solicita ${formatMoney(item.amount)}`,
    })),
    ...buyins.filter((item) => item.cancellationRequest).map((item) => ({
      key: `cancel-buyin-${item.id}`, id: item.id, type: 'cancel-buyin', label: 'Cancelar compra',
      detail: `${nameOf(item.playerId)} · ${formatMoney(item.amount)} · ${item.cancellationRequest?.reason}`,
    })),
    ...earlyExits.filter((item) => item.status === 'pending').map((item) => ({
      key: `exit-${item.id}`, id: item.id, type: 'exit', label: 'Salida anticipada',
      detail: `${nameOf(item.playerId)} retira ${formatMoney(item.cashoutAmount)}`,
    })),
    ...advancePayments.filter((item) => item.status === 'pending').map((item) => ({
      key: `payment-${item.id}`, id: item.id, type: 'payment', label: 'Pago anticipado',
      detail: `${nameOf(item.fromPlayerId)} → ${nameOf(item.toPlayerId)} · ${formatMoney(item.amount)}`,
    })),
  ])

  $effect(() => {
    if (!message && !(error && pending.length === 0)) return
    const timer = setTimeout(() => {
      message = ''
      error = ''
    }, 6000)
    return () => clearTimeout(timer)
  })

  /** @param {{key: string, id: string, type: string, label: string}} item @param {boolean} accept */
  async function resolve(item, accept) {
    if (disabled || busyKey) return
    busyKey = item.key
    error = ''
    message = ''
    try {
      if (item.type === 'buyin') await (accept ? confirmBuyin(item.id) : rejectBuyin(item.id))
      else if (item.type === 'cancel-buyin') await resolveBuyinCancellation(item.id, accept)
      else if (item.type === 'exit') await resolveEarlyExit({ exitId: item.id, decision: accept ? 'confirmed' : 'rejected' })
      else await resolveAdvancePayment({ paymentId: item.id, decision: accept ? 'confirmed' : 'cancelled' })
      message = `${item.label}: ${accept ? 'confirmación guardada' : item.type === 'payment' ? 'pago cancelado' : 'solicitud rechazada'}.`
    } catch (cause) {
      error = userFacingError(cause, 'No se pudo resolver el pendiente')
    } finally {
      busyKey = ''
    }
  }
</script>

{#if pending.length > 0 || busyKey || error}
  <section class="pending-panel" aria-labelledby="pending-title">
    <div class="heading">
      <h2 id="pending-title">Pendientes de la mesa</h2>
      <span class="count">{pending.length}</span>
    </div>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if pending.length > 0}<p class="hint">Resolvé estas solicitudes para poder iniciar el cierre.</p>{/if}
    <ul>
      {#each pending as item (item.key)}
        <li>
          <div class="detail"><span class="label">{item.label}</span><strong>{item.detail}</strong></div>
          <div class="actions">
            <button onclick={() => resolve(item, true)} disabled={disabled || Boolean(busyKey)} aria-label={`Confirmar: ${item.detail}`}>
              {busyKey === item.key ? 'Guardando...' : item.type === 'payment' ? 'Confirmar recepción' : 'Confirmar'}
            </button>
            <button class="secondary" onclick={() => resolve(item, false)} disabled={disabled || Boolean(busyKey)} aria-label={`${item.type === 'payment' ? 'Cancelar' : 'Rechazar'}: ${item.detail}`}>
              {item.type === 'payment' ? 'Cancelar pago' : 'Rechazar'}
            </button>
          </div>
        </li>
      {/each}
    </ul>
  </section>
{/if}
{#if message}<p class="feedback" role="status">{message}</p>{/if}

<style>
  .pending-panel { padding: 1rem; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow-sm); }
  .heading { display: flex; align-items: center; justify-content: space-between; gap: 0.6rem; }
  h2 { margin: 0; font-size: 1.04rem; }
  .count { border-radius: 999px; padding: 0.2rem 0.6rem; color: var(--warning-text); background: var(--warning-bg); font-weight: 750; }
  p { margin: 0.5rem 0 0; font-size: 0.85rem; }
  .hint, .label { color: var(--text-secondary); }
  .feedback { margin: 0; padding: 0.6rem; color: var(--success); background: var(--success-bg); border-radius: var(--radius-sm); }
  .error { color: var(--danger); }
  ul { display: flex; flex-direction: column; gap: 0.6rem; margin-top: 0.75rem; list-style: none; }
  li { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.6rem; padding: 0.75rem; background: var(--surface-alt); border-radius: var(--radius-sm); }
  .detail { display: flex; flex-direction: column; gap: 0.25rem; min-width: 0; overflow-wrap: anywhere; }
  .label { font-size: 0.75rem; }
  strong { font-size: 0.9rem; }
  .actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
  button { min-height: 44px; padding: 0.55rem 0.75rem; border: 1px solid transparent; border-radius: var(--radius-sm); color: white; background: var(--primary); font-weight: 650; }
  .secondary { color: var(--danger); background: var(--surface); border-color: var(--border); }
  button:disabled { opacity: 0.5; }
</style>
