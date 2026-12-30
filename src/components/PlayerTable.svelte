<script>
  import { tick } from 'svelte'
  import { confirmBuyin, rejectBuyin, cancelBuyin } from '../lib/services/buyinService.js'
  import { calculateAverageEntry } from '../lib/utils/playerTotals.js'
  import { userFacingError } from '../lib/utils/errors.js'
  import { formatMoney } from '../lib/utils/format.js'

  /** @type {{players: Player[], buyins: (Buyin & {id: string})[], currentUserId: string, isAdmin: boolean, disabled?: boolean, pendingInPanel?: boolean, onBuyin?: (player: Player) => void}} */
  let { players, buyins, currentUserId, isAdmin, disabled = false, pendingInPanel = false, onBuyin } = $props()

  let rows = $derived(
    players.map((p) => {
      const playerBuyins = buyins.filter((b) => b.playerId === (p.userId || p.playerId || p.displayName))
      const total = playerBuyins.reduce((s, b) => s + (b.status === 'confirmed' ? b.amount : 0), 0)
      const pending = playerBuyins.filter((b) => b.status === 'pending')
      return { ...p, buyins: playerBuyins, total, pending }
    })
  )

  let totalPot = $derived(rows.reduce((s, r) => s + r.total, 0))
  let averageEntry = $derived(calculateAverageEntry(rows.map((row) => row.total)))
  let actionError = $state('')
  let busyBuyinId = $state('')
  let cancellingBuyinId = $state('')
  let cancelReason = $state('')
  /** @type {HTMLInputElement | null} */
  let reasonInput = $state(null)
  /** @type {HTMLElement} */
  let cancelTrigger

  /** @param {{id: string}} buyin @param {string} action */
  async function resolveBuyin(buyin, action) {
    actionError = ''
    busyBuyinId = buyin.id
    try {
      if (action === 'confirm') await confirmBuyin(buyin.id)
      else await rejectBuyin(buyin.id)
    } catch (cause) {
      actionError = userFacingError(cause, 'No se pudo actualizar la compra')
    } finally {
      busyBuyinId = ''
    }
  }

  /** @param {string} buyinId @param {HTMLElement} trigger */
  async function beginCancel(buyinId, trigger) {
    cancelTrigger = trigger
    cancellingBuyinId = buyinId
    cancelReason = ''
    actionError = ''
    await tick()
    reasonInput?.focus()
  }

  async function abandonCancel() {
    cancellingBuyinId = ''
    await tick()
    cancelTrigger?.focus()
  }

  async function submitCancel() {
    const reason = cancelReason.trim()
    if (!reason || !cancellingBuyinId || disabled) return
    busyBuyinId = cancellingBuyinId
    actionError = ''
    try {
      await cancelBuyin(cancellingBuyinId, reason)
      cancellingBuyinId = ''
      cancelReason = ''
    } catch (cause) {
      actionError = userFacingError(cause, 'No se pudo cancelar la compra')
    } finally {
      busyBuyinId = ''
    }
  }
</script>

<div class="player-cards">
  <div class="pot-summary">
    <div><span>Pozo total</span><strong>{formatMoney(totalPot)}</strong></div>
    <div><span>Entrada promedio</span><strong>{formatMoney(averageEntry)}</strong></div>
  </div>
  {#if actionError}<p class="action-error" role="alert">{actionError}</p>{/if}
  {#each rows as row}
    <div class="player-card">
      <div class="card-header">
        <span class="name">
          {#if row.seatNumber}<span class="seat">Lugar {row.seatNumber}</span>{/if}
          {row.displayName}
          {#if !row.userId}<span class="badge">invitado</span>{/if}
          {#if row.userId === currentUserId}<span class="badge">vos</span>{/if}
          {#if (row.state || 'active') === 'departed'}<span class="state-badge departed">retirado</span>{/if}
          {#if row.state === 'exit_pending'}<span class="state-badge pending-exit">salida pendiente</span>{/if}
          {#if isAdmin && row.pending.length > 0}
            <span class="pending-badge">{row.pending.length} pend.</span>
          {/if}
        </span>
        <span class="total">{formatMoney(row.total)}</span>
      </div>
      <div class="card-body">
        <div class="buyins">
          {#each row.buyins as b}
            <span class="chip {b.status}">
              <span class="amount">{formatMoney(b.amount)}</span>
              {#if b.status === 'confirmed'}
                <span class="ok" aria-hidden="true">✓</span><span class="sr-only">confirmada</span>
                {#if b.cancellationRequest}<span class="pend">Cancelación pendiente</span>{/if}
                {#if (row.state || 'active') === 'active' && (isAdmin || (row.userId === currentUserId && !b.cancellationRequest))}
                  <button
                    class="btn-cancel-chip"
                    onclick={(event) => beginCancel(b.id, event.currentTarget)}
                    title={isAdmin ? 'Cancelar compra' : 'Solicitar cancelación'}
                    aria-label={`${isAdmin ? 'Cancelar' : 'Solicitar cancelación de'} compra de ${formatMoney(b.amount)} de ${row.displayName}`}
                    disabled={disabled || busyBuyinId === b.id}
                  >✗</button>
                {/if}
              {:else if b.status === 'pending'}<span class="pend" aria-hidden="true">⏳</span><span class="sr-only">pendiente</span>
              {:else if b.status === 'rejected'}<span class="no" aria-hidden="true">✗</span><span class="sr-only">rechazada</span>
              {:else if b.status === 'cancelled'}
                <span class="reason">{b.cancelReason ? `Cancelada: ${b.cancelReason}` : 'Cancelada'}</span>
              {/if}
            </span>
          {/each}
        </div>
        {#if onBuyin && (row.state || 'active') === 'active' && (isAdmin || row.userId === currentUserId)}
          <button class="add-buyin" onclick={() => onBuyin(row)} aria-label={row.pending.length > 0 ? `Compra pendiente de ${row.displayName}` : `Agregar compra para ${row.displayName}`} disabled={disabled || row.pending.length > 0}>
            {row.pending.length > 0 ? 'Compra pendiente' : '+ Compra'}
          </button>
        {/if}
      </div>
      {#if row.buyins.some((buyin) => buyin.id === cancellingBuyinId)}
        <div class="cancel-panel">
          <label for="cancel-reason-{cancellingBuyinId}">Motivo de cancelación</label>
          <input id="cancel-reason-{cancellingBuyinId}" bind:this={reasonInput} bind:value={cancelReason} maxlength="240" disabled={busyBuyinId === cancellingBuyinId} />
          <div class="cancel-actions">
            <button class="btn-secondary" onclick={abandonCancel} disabled={busyBuyinId === cancellingBuyinId}>Volver</button>
            <button class="btn-reject" onclick={submitCancel} disabled={!cancelReason.trim() || busyBuyinId === cancellingBuyinId || disabled}>{isAdmin ? 'Cancelar compra' : 'Solicitar cancelación'}</button>
          </div>
        </div>
      {/if}
      {#if isAdmin && !pendingInPanel && row.pending.length > 0}
        <div class="admin-pending">
          <span>Solicitudes pendientes</span>
          {#each row.pending as buyin}
            <div class="pending-item">
              <span class="pending-amount">{formatMoney(buyin.amount)}</span>
              <span class="pending-actions">
                <button class="btn-confirm" onclick={() => resolveBuyin(buyin, 'confirm')} disabled={disabled || busyBuyinId === buyin.id}>✓ Confirmar</button>
                <button class="btn-reject" onclick={() => resolveBuyin(buyin, 'reject')} disabled={disabled || busyBuyinId === buyin.id}>✗ Rechazar</button>
              </span>
            </div>
          {/each}
        </div>
      {/if}
    </div>
  {/each}
</div>

<style>
  .player-cards { display: flex; flex-direction: column; gap: 0.5rem; }
  .card-body { display: flex; align-items: flex-end; justify-content: space-between; gap: 0.5rem; }
  .card-body:not(:has(.chip, button)) { display: none; }
  .add-buyin { flex: none; min-height: 44px; padding: 0.5rem 0.75rem; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface-alt); color: var(--link); font-weight: 650; }
  .add-buyin:disabled { opacity: 0.5; }

  .player-card {
    background: var(--surface);
    border-radius: var(--radius);
    box-shadow: var(--shadow-sm);
    border: 1px solid var(--border);
    padding: 0.9rem 1rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .card-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
  }

  .name {
    min-width: 0;
    flex: 1;
    font-weight: 600;
    font-size: 1rem;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
    overflow-wrap: anywhere;
  }

  .badge {
    font-size: 0.65rem;
    color: var(--text-secondary);
    background: var(--surface-alt);
    padding: 0.1rem 0.35rem;
    border-radius: 4px;
  }

  .state-badge { font-size: 0.65rem; padding: 0.1rem 0.35rem; border-radius: 4px; }
  .state-badge.departed { color: var(--text-secondary); background: var(--surface-alt); }
  .state-badge.pending-exit { color: var(--warning-text); background: var(--warning-bg); }

  .seat {
    font-size: 0.72rem;
    color: white;
    background: var(--primary);
    padding: 0.15rem 0.4rem;
    border-radius: 4px;
  }

  .pending-badge {
    font-size: 0.7rem;
    color: var(--warning-text);
    background: var(--warning-bg);
    padding: 0.1rem 0.4rem;
    border-radius: 4px;
  }

  .total {
    flex-shrink: 0;
    font-weight: 780;
    font-size: 1.12rem;
    font-variant-numeric: tabular-nums;
  }

  .buyins {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .chip {
    min-width: 0;
    max-width: 100%;
    font-size: 0.82rem;
    padding: 0.25rem 0.55rem;
    border-radius: 999px;
    background: var(--chip-bg);
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.2rem;
    overflow-wrap: anywhere;
  }

  .chip.confirmed { background: var(--success-bg); }
  .chip.rejected { background: var(--danger-bg); }
  .chip.cancelled { background: var(--chip-bg); color: var(--text-secondary); }
  .chip.cancelled .amount { text-decoration: line-through; }
  .reason { font-size: 0.75rem; }
  .btn-cancel-chip {
    background: none;
    border: none;
    color: var(--danger);
    cursor: pointer;
    width: 44px;
    height: 44px;
    margin: -0.35rem -0.4rem -0.35rem 0;
    font-size: 0.78rem;
    padding: 0;
    line-height: 1;
    opacity: 0.85;
  }
  .btn-cancel-chip:hover { opacity: 1; }
  .btn-cancel-chip:disabled { opacity: 0.35; }

  .ok { color: var(--success); }
  .pend { color: var(--warning); }
  .no { color: var(--danger); }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }

  .pot-summary {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.5rem 1.5rem;
    padding: 0.8rem 1rem;
    background: linear-gradient(135deg, var(--primary), color-mix(in srgb, var(--primary) 74%, var(--success)));
    color: white;
    border-radius: var(--radius);
    box-shadow: var(--shadow);
  }

  .pot-summary div { display: flex; flex-direction: column; gap: 0.1rem; }
  .pot-summary span { font-size: 0.8rem; opacity: 0.85; }
  .pot-summary strong { font-size: 1.35rem; line-height: 1.2; font-variant-numeric: tabular-nums; }

  .admin-pending { display: flex; flex-direction: column; gap: 0.4rem; color: var(--text-secondary); font-size: 0.85rem; }

  .pending-item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0.6rem 0.75rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    margin-bottom: 0.5rem;
  }

  .pending-amount {
    font-weight: 600;
    font-size: 1rem;
  }

  .pending-actions {
    display: flex;
    gap: 0.5rem;
  }

  .btn-confirm, .btn-reject {
    min-height: 44px;
    padding: 0.5rem 1rem;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    font-size: 0.85rem;
    font-weight: 600;
  }

  .btn-confirm { background: var(--primary); color: white; }
  .btn-reject { background: var(--surface); color: var(--danger); border-color: var(--border); }
  .btn-confirm:hover { background: var(--primary-hover); }
  .btn-reject:hover { background: var(--danger-bg); }
  .action-error { color: var(--danger); background: var(--danger-bg); padding: 0.6rem; border-radius: var(--radius-sm); font-size: 0.85rem; }
  .cancel-panel { display: flex; flex-direction: column; gap: 0.45rem; padding: 0.65rem; background: var(--danger-bg); border-radius: var(--radius-sm); }
  .cancel-panel label { color: var(--danger); font-size: 0.82rem; font-weight: 600; }
  .cancel-panel input { padding: 0.55rem; border: 1px solid var(--border); border-radius: var(--radius-sm); }
  .cancel-actions { display: flex; justify-content: flex-end; gap: 0.5rem; }
  .btn-secondary { min-height: 44px; padding: 0.5rem 1rem; border: none; border-radius: var(--radius-sm); background: var(--surface-alt); color: var(--text); }
  .btn-confirm:disabled, .btn-reject:disabled, .btn-secondary:disabled { opacity: 0.5; }
</style>
