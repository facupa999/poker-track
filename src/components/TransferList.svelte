<script>
  import { markAsPaid } from '../lib/services/settlementService.js'

  let { transfers, currentUserId, isAdmin, disabled = false } = $props()

  let paidIds = $state(new Set())
  let error = $state('')

  async function handleMark(id) {
    try {
      error = ''
      await markAsPaid(id)
      paidIds = new Set([...paidIds, id])
    } catch {
      error = 'No se pudo marcar la transferencia como pagada'
    }
  }

  function canMarkPaid(transfer) {
    return Boolean(transfer.id) && (isAdmin || transfer.from === currentUserId || transfer.to === currentUserId)
  }
</script>

<div class="transfer-list">
  <h3>Transferencias sugeridas</h3>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if transfers.length === 0}
    <p class="empty">No hay transferencias necesarias (todos saldados)</p>
  {:else}
    <ul>
      {#each transfers as t}
        <li class="transfer {t.status === 'paid' || paidIds.has(t.id) ? 'paid' : ''}">
          <span class="arrow">
            <strong>{t.fromName}</strong>
            <span class="amt">→ ${t.amount.toLocaleString()} →</span>
            <strong>{t.toName}</strong>
          </span>
          {#if t.status === 'paid' || paidIds.has(t.id)}
            <span class="paid-badge">✓ Pagado</span>
          {:else if canMarkPaid(t)}
            <button onclick={() => handleMark(t.id)} disabled={disabled}>Marcar pagado</button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .transfer-list { padding: 1rem; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow-sm); }
  .transfer-list h3 { margin: 0 0 0.75rem; font-size: 1.04rem; letter-spacing: -0.015em; }
  .empty { color: var(--success); text-align: center; font-weight: 600; padding: 1rem; }
  ul { list-style: none; display: flex; flex-direction: column; gap: 0.5rem; }
  .transfer { display: flex; justify-content: space-between; align-items: center; padding: 0.75rem; border: 1px solid var(--border); border-radius: var(--radius-sm); }
  .transfer.paid { background: var(--success-bg); border-color: var(--success); }
  .arrow { display: flex; align-items: center; gap: 0.5rem; font-size: 0.95rem; flex-wrap: wrap; }
  .amt { color: var(--accent); font-weight: 780; font-variant-numeric: tabular-nums; }
  .paid-badge { color: var(--success); font-weight: 600; font-size: 0.85rem; }
  .error { color: var(--danger); font-size: 0.85rem; margin-bottom: 0.75rem; }
  button { padding: 0.5rem 0.9rem; background: var(--primary); color: white; border: none; border-radius: var(--radius-sm); cursor: pointer; font-size: 0.85rem; font-weight: 700; }
  button:hover { background: var(--primary-hover); }
  button:disabled { opacity: 0.5; }
</style>
