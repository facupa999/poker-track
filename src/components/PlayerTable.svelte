<script>
  import { confirmBuyin, rejectBuyin, cancelBuyin } from '../lib/services/buyinService.js'
  import { calculateAverageEntry } from '../lib/utils/playerTotals.js'

  let { players, buyins, currentUserId, isAdmin } = $props()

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

  async function resolveBuyin(buyin, action) {
    actionError = ''
    try {
      if (action === 'confirm') await confirmBuyin(buyin.id)
      else await rejectBuyin(buyin.id)
    } catch {
      actionError = 'No se pudo actualizar la compra. Intentá de nuevo.'
    }
  }
</script>

<div class="player-cards">
  {#if actionError}<p class="action-error">{actionError}</p>{/if}
  {#each rows as row}
    <div class="player-card">
      <div class="card-header">
        <span class="name">
          {#if row.seatNumber}<span class="seat">Lugar {row.seatNumber}</span>{/if}
          {row.displayName}
          {#if !row.userId}<span class="badge">inv</span>{/if}
          {#if isAdmin && row.pending.length > 0}
            <span class="pending-badge">{row.pending.length} pend.</span>
          {/if}
        </span>
        <span class="total">${row.total.toLocaleString()}</span>
      </div>
  {#if row.buyins.length > 0}
    <div class="buyins">
      {#each row.buyins as b}
        <span class="chip {b.status}">
          ${b.amount.toLocaleString()}
          {#if b.status === 'confirmed'}
            <span class="ok">✓</span>
            {#if isAdmin}
              <button
                class="btn-cancel-chip"
                onclick={async () => {
                  const reason = prompt('Motivo de cancelación:')
                  if (reason) {
                    try { await cancelBuyin(b.id, reason) } catch {}
                  }
                }}
                title="Cancelar compra"
              >✗</button>
            {/if}
          {:else if b.status === 'pending'}<span class="pend">⏳</span>
          {:else if b.status === 'rejected'}<span class="no">✗</span>
          {:else if b.status === 'cancelled'}
            <span class="canc">—</span>
            {#if b.cancelReason}
              <span class="reason" title="{b.cancelReason}">ⓘ</span>
            {/if}
          {/if}
        </span>
      {/each}
    </div>
  {/if}
      {#if isAdmin && row.pending.length > 0}
        <div class="admin-pending">
          <span>Solicitudes pendientes</span>
          {#each row.pending as buyin}
            <div class="pending-item">
              <span class="pending-amount">${buyin.amount.toLocaleString()}</span>
              <span class="pending-actions">
                <button class="btn-confirm" onclick={() => resolveBuyin(buyin, 'confirm')}>✓ Confirmar</button>
                <button class="btn-reject" onclick={() => resolveBuyin(buyin, 'reject')}>✗ Rechazar</button>
              </span>
            </div>
          {/each}
        </div>
      {/if}
    </div>
  {/each}

  <div class="pot-summary">
    <div class="pot-row">
      <span>Pozo total</span>
      <strong>${totalPot.toLocaleString()}</strong>
    </div>
    <div class="average-row">
      <span>Entrada promedio</span>
      <strong>${averageEntry.toLocaleString()}</strong>
    </div>
  </div>
</div>

<style>
  .player-cards { display: flex; flex-direction: column; gap: 0.5rem; }

  .player-card {
    background: var(--surface);
    border-radius: var(--radius);
    box-shadow: var(--shadow-sm);
    padding: 0.75rem 1rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .card-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .name {
    font-weight: 600;
    font-size: 1rem;
    display: flex;
    align-items: center;
    gap: 0.35rem;
  }

  .badge {
    font-size: 0.65rem;
    color: var(--text-secondary);
    background: var(--surface-alt);
    padding: 0.1rem 0.35rem;
    border-radius: 4px;
  }

  .seat {
    font-size: 0.72rem;
    color: white;
    background: var(--primary);
    padding: 0.15rem 0.4rem;
    border-radius: 4px;
  }

  .pending-badge {
    font-size: 0.7rem;
    color: var(--warning);
    background: var(--warning-bg);
    padding: 0.1rem 0.4rem;
    border-radius: 4px;
  }

  .total {
    font-weight: 700;
    font-size: 1.1rem;
  }

  .buyins {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .chip {
    font-size: 0.8rem;
    padding: 0.2rem 0.5rem;
    border-radius: 6px;
    background: var(--chip-bg);
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
  }

  .chip.confirmed { background: var(--success-bg); }
  .chip.rejected { background: var(--danger-bg); }
  .chip.cancelled { background: var(--chip-bg); color: var(--text-secondary); text-decoration: line-through; }
  .reason { cursor: help; font-size: 0.75rem; color: var(--text-secondary); }
  .btn-cancel-chip {
    background: none;
    border: none;
    color: var(--danger);
    cursor: pointer;
    font-size: 0.7rem;
    padding: 0 0 0 0.15rem;
    line-height: 1;
    opacity: 0.6;
  }
  .btn-cancel-chip:hover { opacity: 1; }

  .ok { color: var(--success); }
  .pend { color: var(--warning); }
  .no { color: var(--danger); }
  .canc { color: var(--text-secondary); }

  .pot-summary {
    background: var(--primary);
    color: white;
    border-radius: var(--radius);
    overflow: hidden;
  }

  .pot-row, .average-row { display: flex; justify-content: space-between; align-items: center; padding: 0.75rem 1rem; }
  .pot-row { font-size: 1rem; }
  .pot-row strong { font-size: 1.15rem; }
  .average-row { border-top: 1px solid rgba(255,255,255,0.2); font-size: 0.9rem; }
  .average-row strong { font-size: 1rem; }

  .admin-pending { display: flex; flex-direction: column; gap: 0.4rem; color: var(--text-secondary); font-size: 0.85rem; }

  .pending-item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0.6rem 0.75rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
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
    padding: 0.5rem 1rem;
    border: none;
    border-radius: var(--radius-sm);
    font-size: 0.85rem;
    font-weight: 600;
  }

  .btn-confirm { background: var(--success); color: white; }
  .btn-reject { background: var(--danger); color: white; }
  .action-error { color: var(--danger); background: var(--danger-bg); padding: 0.6rem; border-radius: var(--radius-sm); font-size: 0.85rem; }
</style>
