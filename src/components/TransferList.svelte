<script>
  import { markAsPaid, markAsUnpaid } from '../lib/services/settlementService.js'
  import { personalTransfers, transferSummaryText } from '../lib/utils/transferSummary.js'

  let { transfers, currentUserId, isAdmin, disabled = false, preliminary = false, sessionName = '' } = $props()

  let error = $state('')
  let confirmingId = $state('')
  let busyId = $state('')
  let copyMessage = $state('')
  let copyFailed = $state(false)
  let shareScope = $state('mine')
  let shareOpen = $state(false)
  const money = (amount) => '$' + Number(amount).toLocaleString('es-AR')
  let mine = $derived(personalTransfers(transfers, currentUserId))
  let pendingMine = $derived(mine.filter((transfer) => transfer.status !== 'paid'))
  let toPay = $derived(pendingMine.filter((transfer) => transfer.from === currentUserId).reduce((sum, transfer) => sum + transfer.amount, 0))
  let toReceive = $derived(pendingMine.filter((transfer) => transfer.to === currentUserId).reduce((sum, transfer) => sum + transfer.amount, 0))
  let shareText = $derived(transferSummaryText({ transfers: shareScope === 'mine' ? mine : transfers, sessionName, preliminary }))

  async function copy(text, message) {
    copyMessage = ''
    copyFailed = false
    try {
      await navigator.clipboard.writeText(text)
      copyMessage = message
    } catch {
      copyFailed = true
      shareOpen = true
      copyMessage = 'No se pudo copiar. Podés seleccionar el texto del resumen y copiarlo manualmente.'
    }
  }

  async function handleMark(id) {
    if (busyId || disabled || preliminary) return
    busyId = id
    try {
      error = ''
      await markAsPaid(id)
      confirmingId = ''
    } catch {
      error = 'No se pudo marcar la transferencia como pagada'
    } finally {
      busyId = ''
    }
  }

  async function handleUndo(id) {
    if (busyId || disabled || preliminary) return
    busyId = id
    error = ''
    try {
      await markAsUnpaid(id)
    } catch {
      error = 'No se pudo deshacer el pago'
    } finally {
      busyId = ''
    }
  }

  function canMarkPaid(transfer) {
    return !preliminary && Boolean(transfer.id) && (isAdmin || transfer.from === currentUserId || transfer.to === currentUserId)
  }
</script>

<div class="transfer-list">
  <section class="personal-summary" aria-labelledby="personal-summary-title">
    <h3 id="personal-summary-title">{preliminary ? 'Tu liquidación preliminar' : 'Tus pagos y cobros'}</h3>
    {#if preliminary}<p class="preview-note">Esperá el cierre definitivo antes de pagar. Estos importes todavía pueden cambiar.</p>{/if}
    <div class="personal-totals">
      <div><span>{preliminary ? 'Te correspondería pagar' : 'Te falta pagar'}</span><strong>{money(toPay)}</strong></div>
      <div><span>{preliminary ? 'Te correspondería recibir' : 'Te falta recibir'}</span><strong>{money(toReceive)}</strong></div>
    </div>
    {#each pendingMine as transfer}
      <p class="personal-payment">
        {transfer.from === currentUserId ? `A ${transfer.toName}: ${money(transfer.amount)}` : `De ${transfer.fromName}: ${money(transfer.amount)}`}
        <button class="copy-amount" onclick={() => copy(String(transfer.amount), 'Importe copiado.')} aria-label={`Copiar importe de ${money(transfer.amount)}`}>Copiar importe</button>
      </p>
    {/each}
    {#if pendingMine.length === 0}<p class="settled">{preliminary ? 'No te corresponden transferencias en esta liquidación preliminar.' : mine.length > 0 ? 'Tus transferencias están saldadas.' : 'No tenés pagos ni cobros en esta partida.'}</p>{/if}
  </section>
  <h3>{preliminary ? 'Transferencias por liquidar' : 'Transferencias de la mesa'}</h3>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if transfers.length === 0}
    <p class="empty">No hay transferencias necesarias (todos saldados)</p>
  {:else}
    <ul>
      {#each transfers as t}
        <li class="transfer {t.status === 'paid' ? 'paid' : ''}">
          <span class="arrow">
            <strong>{t.fromName}</strong>
            <span class="amt">→ ${t.amount.toLocaleString()} →</span>
            <strong>{t.toName}</strong>
          </span>
          {#if t.status === 'paid'}
            <span class="paid-actions">
              <span class="paid-badge">✓ Pagado</span>
              {#if canMarkPaid(t)}<button class="undo" onclick={() => handleUndo(t.id)} disabled={disabled || Boolean(busyId)}>{busyId === t.id ? 'Guardando...' : 'Deshacer'}</button>{/if}
            </span>
          {:else if canMarkPaid(t)}
            {#if confirmingId === t.id}
              <span class="confirm-payment">
                <button class="secondary" onclick={() => confirmingId = ''} disabled={disabled || Boolean(busyId)}>Volver</button>
                <button onclick={() => handleMark(t.id)} disabled={disabled || Boolean(busyId)}>{busyId === t.id ? 'Guardando...' : 'Confirmar pago'}</button>
              </span>
            {:else}
              <button onclick={() => confirmingId = t.id} disabled={disabled || Boolean(busyId)}>Marcar pagado</button>
            {/if}
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  <details class="share-summary" bind:open={shareOpen}>
    <summary>Compartir resumen</summary>
    <label for="summary-scope">Incluir en el resumen</label>
    <select id="summary-scope" bind:value={shareScope}>
      <option value="mine">Mis pagos y cobros</option>
      <option value="all">Toda la mesa</option>
    </select>
    <pre>{shareText}</pre>
    <div class="share-actions">
      <button onclick={() => copy(shareText, 'Resumen copiado.')}>Copiar resumen</button>
      <a href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer">Compartir por WhatsApp</a>
    </div>
  </details>
  {#if copyMessage}<p class="copy-feedback" class:error={copyFailed} role={copyFailed ? 'alert' : 'status'}>{copyMessage}</p>{/if}
</div>

<style>
  .transfer-list { padding: 1rem; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow-sm); }
  .transfer-list h3 { margin: 0 0 0.75rem; font-size: 1.04rem; letter-spacing: -0.015em; }
  .empty { color: var(--success); text-align: center; font-weight: 600; padding: 1rem; }
  ul { list-style: none; display: flex; flex-direction: column; gap: 0.5rem; }
  .transfer { display: flex; flex-wrap: wrap; gap: 0.65rem; justify-content: space-between; align-items: center; padding: 0.75rem; border: 1px solid var(--border); border-radius: var(--radius-sm); }
  .transfer.paid { background: var(--success-bg); border-color: var(--success); }
  .arrow { display: flex; align-items: center; gap: 0.5rem; font-size: 0.95rem; flex-wrap: wrap; }
  .amt { color: var(--accent); font-weight: 780; font-variant-numeric: tabular-nums; }
  .paid-badge { color: var(--success); font-weight: 600; font-size: 0.85rem; }
  .paid-actions { display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap; justify-content: flex-end; }
  .error { color: var(--danger); font-size: 0.85rem; margin-bottom: 0.75rem; }
  button { padding: 0.5rem 0.9rem; background: var(--primary); color: white; border: none; border-radius: var(--radius-sm); cursor: pointer; font-size: 0.85rem; font-weight: 700; }
  button:hover { background: var(--primary-hover); }
  button:disabled { opacity: 0.5; }
  .confirm-payment { display: flex; gap: 0.4rem; flex-wrap: wrap; justify-content: flex-end; }
  .confirm-payment .secondary { color: var(--text); background: var(--surface-alt); border: 1px solid var(--border); }
  .paid-actions .undo { color: var(--text-secondary); background: var(--surface-alt); border: 1px solid var(--border); }
  .personal-summary { margin-bottom: 1.25rem; padding: 1rem; border-radius: var(--radius-sm); background: var(--surface-alt); }
  .preview-note { margin-bottom: 0.75rem; color: var(--warning-text); font-size: 0.85rem; }
  .personal-totals { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.75rem; }
  .personal-totals div { display: flex; flex-direction: column; gap: 0.25rem; }
  .personal-totals span { font-size: 0.8rem; color: var(--text-secondary); }
  .personal-totals strong { font-size: clamp(1rem, 5vw, 1.5rem); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
  .personal-payment { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.5rem; margin-top: 0.75rem; font-size: 0.9rem; }
  button, .share-actions a { min-height: 44px; }
  .copy-amount { background: var(--surface); color: var(--link); border: 1px solid var(--border); }
  .settled { margin-top: 0.75rem; color: var(--success); font-size: 0.85rem; }
  .share-summary { margin-top: 1rem; border-top: 1px solid var(--border); padding-top: 0.75rem; }
  summary { cursor: pointer; min-height: 44px; padding-block: 0.65rem; font-weight: 650; }
  label { display: block; margin-bottom: 0.35rem; font-size: 0.85rem; }
  select { width: 100%; min-height: 44px; padding: 0.5rem; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface); color: var(--text); }
  pre { white-space: pre-wrap; overflow-wrap: anywhere; margin-block: 0.75rem; padding: 0.75rem; background: var(--surface-alt); border-radius: var(--radius-sm); font: inherit; font-size: 0.85rem; user-select: text; }
  .share-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }
  .share-actions a { display: inline-flex; align-items: center; padding: 0.5rem 0.9rem; color: var(--link); border: 1px solid var(--border); border-radius: var(--radius-sm); font-size: 0.85rem; font-weight: 650; text-decoration: none; }
  .copy-feedback { margin-top: 0.75rem; color: var(--success); font-size: 0.85rem; }
  .copy-feedback.error { color: var(--danger); }
</style>
