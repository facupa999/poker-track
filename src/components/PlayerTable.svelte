<script>
  import { confirmBuyin, rejectBuyin, cancelBuyin } from '../lib/services/buyinService.js'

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
</script>

<div class="player-cards">
  {#each rows as row}
    <div class="player-card">
      <div class="card-header">
        <span class="name">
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
    </div>
  {/each}

  <div class="pot-row">
    <span>Pozo total</span>
    <strong>${totalPot.toLocaleString()}</strong>
  </div>
</div>

{#if !isAdmin}
  {@const myRow = rows.find((r) => r.userId === currentUserId)}
  {#if myRow?.pending.length}
    <div class="confirm-section">
      <h3>Tus compras pendientes</h3>
      {#each myRow.buyins.filter((b) => b.status === 'pending') as buyin}
        <div class="pending-item">
          <span class="pending-amount">${buyin.amount.toLocaleString()}</span>
          <span class="pending-actions">
            <button class="btn-confirm" onclick={async () => { try { await confirmBuyin(buyin.id) } catch {} }}>✓ Confirmar</button>
            <button class="btn-reject" onclick={async () => { try { await rejectBuyin(buyin.id) } catch {} }}>✗ Rechazar</button>
          </span>
        </div>
      {/each}
    </div>
  {/if}
{/if}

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
    background: #f3f4f6;
    padding: 0.1rem 0.35rem;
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

  .pot-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0.75rem 1rem;
    background: var(--primary);
    color: white;
    border-radius: var(--radius);
    font-size: 1rem;
  }

  .pot-row strong { font-size: 1.15rem; }

  .confirm-section {
    margin-top: 0.5rem;
    padding: 1rem;
    background: var(--surface);
    border-radius: var(--radius);
    box-shadow: var(--shadow-sm);
  }

  .confirm-section h3 {
    margin: 0 0 0.75rem;
    font-size: 1rem;
  }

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
</style>
