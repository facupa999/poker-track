<script>
  import { markAsPaid } from '../lib/services/settlementService.js'

  let { transfers, sessionId } = $props()

  let paidIds = $state(new Set())

  async function handleMark(id) {
    try {
      await markAsPaid(id)
      paidIds = new Set([...paidIds, id])
    } catch {
      /* silent — no visual feedback needed for background action */
    }
  }
</script>

<div class="transfer-list">
  <h3>Transferencias sugeridas</h3>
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
          {:else}
            <button onclick={() => handleMark(t.id)}>Marcar pagado</button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .transfer-list { padding: 1rem; background: var(--surface); border-radius: var(--radius); box-shadow: var(--shadow-sm); }
  .transfer-list h3 { margin: 0 0 0.75rem; font-size: 1rem; }
  .empty { color: var(--success); text-align: center; font-weight: 600; padding: 1rem; }
  ul { list-style: none; display: flex; flex-direction: column; gap: 0.5rem; }
  .transfer { display: flex; justify-content: space-between; align-items: center; padding: 0.75rem; border: 1px solid var(--border); border-radius: var(--radius-sm); }
  .transfer.paid { background: var(--success-bg); border-color: var(--success); }
  .arrow { display: flex; align-items: center; gap: 0.5rem; font-size: 0.95rem; flex-wrap: wrap; }
  .amt { color: var(--accent); font-weight: 700; }
  .paid-badge { color: var(--success); font-weight: 600; font-size: 0.85rem; }
  button { padding: 0.45rem 0.9rem; background: var(--primary); color: white; border: none; border-radius: var(--radius-sm); cursor: pointer; font-size: 0.85rem; font-weight: 600; }
</style>
