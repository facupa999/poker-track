<script>
  import { Copy, Undo2, Share2 } from '@lucide/svelte'
  import { markAsPaid, markAsUnpaid } from '../lib/services/settlementService.js'
  import { personalTransfers, summarizeTransfers, transferSummaryText } from '../lib/utils/transferSummary.js'
  import { userFacingError } from '../lib/utils/errors.js'

  let { transfers, currentUserId, isAdmin, disabled = false, preliminary = false, sessionName = '' } = $props()
  let error = $state('')
  let confirmingId = $state('')
  let busyId = $state('')
  let copyMessage = $state('')
  let copyFailed = $state(false)
  let shareScope = $state('mine')
  let shareOpen = $state(false)
  let scope = $state('mine')
  let statusFilter = $state('all')
  const money = (amount) => '$' + Number(amount).toLocaleString('es-AR')
  let mine = $derived(personalTransfers(transfers, currentUserId))
  let pendingMine = $derived(mine.filter((transfer) => transfer.status !== 'paid'))
  let toPay = $derived(pendingMine.filter((transfer) => transfer.from === currentUserId).reduce((sum, transfer) => sum + transfer.amount, 0))
  let toReceive = $derived(pendingMine.filter((transfer) => transfer.to === currentUserId).reduce((sum, transfer) => sum + transfer.amount, 0))
  let totals = $derived(summarizeTransfers(transfers))
  let scoped = $derived(scope === 'mine' ? mine : transfers)
  let visible = $derived(scoped.filter((transfer) => statusFilter === 'all'
    || (statusFilter === 'paid' ? transfer.status === 'paid' : transfer.status !== 'paid'))
    .sort((a, b) => Number(a.status === 'paid') - Number(b.status === 'paid')))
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

  async function updatePayment(id, paid) {
    if (busyId || disabled || preliminary) return
    busyId = id
    error = ''
    try {
      if (paid) await markAsPaid(id)
      else await markAsUnpaid(id)
      confirmingId = ''
    } catch (cause) {
      error = userFacingError(cause, paid ? 'No se pudo registrar el pago' : 'No se pudo deshacer el pago')
    } finally {
      busyId = ''
    }
  }

  function canMarkPaid(transfer) {
    return !preliminary && Boolean(transfer.id) && (isAdmin || transfer.from === currentUserId || transfer.to === currentUserId)
  }
</script>

<section class="transfer-list" aria-labelledby="payments-title">
  <div class="personal-summary">
    <h3 id="payments-title">{preliminary ? 'Tu liquidación preliminar' : 'Tus pagos y cobros'}</h3>
    {#if preliminary}<p class="preview-note">Esperá el cierre definitivo antes de pagar. Estos importes todavía pueden cambiar.</p>{/if}
    <div class="personal-totals" aria-live="polite">
      <div><span>{preliminary ? 'Te correspondería pagar' : 'Te falta pagar'}</span><strong>{money(toPay)}</strong></div>
      <div><span>{preliminary ? 'Te correspondería recibir' : 'Te falta recibir'}</span><strong>{money(toReceive)}</strong></div>
    </div>
    {#if pendingMine.length === 0}<p class="settled">{preliminary ? 'No te corresponden transferencias en esta liquidación preliminar.' : mine.length > 0 ? 'Tus transferencias están saldadas.' : 'No tenés pagos ni cobros en esta partida.'}</p>{/if}
  </div>

  {#if !preliminary}
    <div class="table-progress" aria-live="polite">
      <div><strong>{totals.pendingCount === 0 ? 'Mesa saldada' : `${totals.pendingCount} pago${totals.pendingCount === 1 ? '' : 's'} pendiente${totals.pendingCount === 1 ? '' : 's'}`}</strong><span>{money(totals.pendingAmount)} por pagar</span></div>
      {#if totals.totalCount > 0}<progress value={totals.paidCount} max={totals.totalCount} aria-label="Pagos completados de la mesa"></progress>{/if}
      <p>{totals.paidCount} de {totals.totalCount} pagos registrados · {money(totals.paidAmount)} pagados</p>
    </div>
  {/if}

  <div class="payment-filters">
    <fieldset class="scope" disabled={Boolean(busyId)}>
      <legend class="sr-only">Ver transferencias</legend>
      <label class:active={scope === 'mine'}><input type="radio" name="payment-scope" value="mine" bind:group={scope} onchange={() => confirmingId = ''} />Mis pagos y cobros</label>
      <label class:active={scope === 'all'}><input type="radio" name="payment-scope" value="all" bind:group={scope} onchange={() => confirmingId = ''} />Toda la mesa</label>
    </fieldset>
    {#if !preliminary}
      <select aria-label="Estado de pagos" bind:value={statusFilter} onchange={() => confirmingId = ''} disabled={Boolean(busyId)}>
        <option value="all">Todos los estados</option>
        <option value="pending">Pendientes</option>
        <option value="paid">Pagados</option>
      </select>
    {/if}
  </div>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if visible.length === 0}
    <p class="empty">{transfers.length === 0 ? 'No se necesitan transferencias.' : 'No hay transferencias para esta vista.'}</p>
  {:else}
    <ul>
      {#each visible as t (t.id || `${t.from}:${t.to}`)}
        <li class="transfer" class:paid={t.status === 'paid'}>
          <div class="transfer-details">
            <span class="direction">{t.from === currentUserId ? 'Pagás a' : t.to === currentUserId ? 'Recibís de' : 'Paga'} <strong>{t.from === currentUserId ? t.toName : t.fromName}</strong></span>
            {#if t.from !== currentUserId && t.to !== currentUserId}<span class="recipient">A {t.toName}</span>{/if}
            <div class="amount-row"><strong class="amount">{money(t.amount)}</strong><button class="icon-button" onclick={() => copy(String(t.amount), 'Importe copiado.')} aria-label={`Copiar importe de ${money(t.amount)}`} title="Copiar importe"><Copy size={17} aria-hidden="true" /></button></div>
          </div>
          <div class="payment-actions">
            {#if t.status === 'paid'}
              <span class="paid-badge">Pagado</span>
              {#if canMarkPaid(t)}<button class="icon-button" onclick={() => updatePayment(t.id, false)} disabled={disabled || Boolean(busyId)} aria-label={`Deshacer pago de ${t.fromName} a ${t.toName}`} title="Deshacer pago"><Undo2 size={18} aria-hidden="true" /></button>{/if}
            {:else if canMarkPaid(t)}
              {#if confirmingId === t.id}
                <button class="secondary" onclick={() => confirmingId = ''} disabled={disabled || Boolean(busyId)}>Volver</button>
                <button onclick={() => updatePayment(t.id, true)} disabled={disabled || Boolean(busyId)}>{busyId === t.id ? 'Guardando...' : t.to === currentUserId ? 'Confirmar cobro' : 'Confirmar pago'}</button>
              {:else}
                <button onclick={() => confirmingId = t.id} disabled={disabled || Boolean(busyId)}>{t.to === currentUserId ? 'Marcar recibido' : 'Marcar pagado'}</button>
              {/if}
            {:else}
              <span class="pending-badge">{preliminary ? 'Por liquidar' : 'Pendiente'}</span>
            {/if}
          </div>
        </li>
      {/each}
    </ul>
  {/if}
  <details class="share-summary" bind:open={shareOpen}>
    <summary><Share2 size={17} aria-hidden="true" />Compartir resumen</summary>
    <label for="summary-scope">Incluir en el resumen</label>
    <select id="summary-scope" bind:value={shareScope}>
      <option value="mine">Mis pagos y cobros</option>
      <option value="all">Toda la mesa</option>
    </select>
    <pre>{shareText}</pre>
    <div class="share-actions">
      <button onclick={() => copy(shareText, 'Resumen copiado.')}><Copy size={17} aria-hidden="true" />Copiar resumen</button>
      <a href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer">Compartir por WhatsApp</a>
    </div>
  </details>
  {#if copyMessage}<p class="copy-feedback" class:error={copyFailed} role={copyFailed ? 'alert' : 'status'}>{copyMessage}</p>{/if}
</section>

<style>
  .transfer-list { padding-block: 0.5rem; }
  h3 { margin: 0 0 0.75rem; font-size: 1.04rem; letter-spacing: 0; }
  .personal-summary { padding-block: 0.5rem 1rem; }
  .preview-note { margin-bottom: 0.75rem; color: var(--warning-text); font-size: 0.85rem; }
  .personal-totals { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.75rem; }
  .personal-totals div { display: flex; flex-direction: column; gap: 0.25rem; }
  .personal-totals span { font-size: 0.8rem; color: var(--text-secondary); }
  .personal-totals strong { font-size: 1.5rem; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
  .settled { margin-top: 0.75rem; color: var(--success); font-size: 0.85rem; }
  .table-progress { padding-block: 0.85rem; border-block: 1px solid var(--border); }
  .table-progress div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.4rem; font-size: 0.9rem; }
  .table-progress p { color: var(--text-secondary); font-size: 0.8rem; margin-top: 0.35rem; }
  progress { display: block; width: 100%; height: 8px; margin-top: 0.6rem; accent-color: var(--success); }
  .payment-filters { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; margin-block: 1rem; }
  .scope { display: flex; flex: 1 1 auto; border: 1px solid var(--border); border-radius: 6px; padding: 3px; min-width: 0; }
  .scope label { position: relative; flex: 1; display: grid; place-items: center; min-height: 44px; padding: 0.45rem 0.6rem; font-size: 0.8rem; font-weight: 650; cursor: pointer; border-radius: 4px; text-align: center; }
  .scope label.active { color: var(--link); background: var(--success-bg); }
  .scope label:focus-within { outline: 2px solid var(--focus); }
  .scope input, .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  select { min-width: 0; min-height: 44px; padding: 0.5rem; border: 1px solid var(--border); border-radius: 6px; background: var(--surface); color: var(--text); }
  .payment-filters select { flex: 1 1 145px; }
  ul { list-style: none; display: flex; flex-direction: column; gap: 0.5rem; }
  .transfer { display: flex; flex-wrap: wrap; gap: 0.65rem; justify-content: space-between; align-items: center; padding: 0.85rem; background: var(--surface); border: 1px solid var(--border); border-radius: 8px; }
  .transfer.paid { border-left: 3px solid var(--success); }
  .transfer-details { min-width: 0; flex: 1 1 180px; display: flex; flex-direction: column; gap: 0.3rem; overflow-wrap: anywhere; }
  .direction { color: var(--text-secondary); font-size: 0.85rem; }
  .direction strong { color: var(--text); }
  .recipient { color: var(--text-secondary); font-size: 0.82rem; }
  .amount-row { display: flex; align-items: center; gap: 0.5rem; }
  .amount { font-size: 1.15rem; font-variant-numeric: tabular-nums; }
  .payment-actions { display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap; justify-content: flex-end; }
  .paid-badge { color: var(--success); font-weight: 650; font-size: 0.85rem; }
  .pending-badge { color: var(--text-secondary); font-size: 0.85rem; }
  .empty { color: var(--text-secondary); padding-block: 1rem; font-size: 0.9rem; }
  .error { color: var(--danger); font-size: 0.85rem; margin-bottom: 0.75rem; }
  button { display: inline-flex; justify-content: center; align-items: center; gap: 0.45rem; min-height: 44px; padding: 0.5rem 0.9rem; background: var(--primary); color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 0.85rem; font-weight: 700; }
  button:hover { background: var(--primary-hover); }
  button:disabled { opacity: 0.5; }
  .secondary, .icon-button { color: var(--text-secondary); background: var(--surface-alt); border: 1px solid var(--border); }
  .secondary:hover, .icon-button:hover { color: var(--text); background: var(--chip-bg); }
  .icon-button { flex: 0 0 44px; width: 44px; height: 44px; padding: 0; }
  .share-summary { margin-top: 1rem; border-top: 1px solid var(--border); padding-top: 0.75rem; }
  summary { cursor: pointer; min-height: 44px; padding-block: 0.65rem; font-weight: 650; }
  summary :global(svg) { vertical-align: middle; margin-inline: 0.25rem 0.45rem; }
  .share-summary > label { display: block; margin-bottom: 0.35rem; font-size: 0.85rem; }
  .share-summary select { width: 100%; }
  pre { white-space: pre-wrap; overflow-wrap: anywhere; margin-block: 0.75rem; padding: 0.75rem; background: var(--surface-alt); border-radius: 6px; font: inherit; font-size: 0.85rem; user-select: text; }
  .share-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }
  .share-actions a { display: inline-flex; align-items: center; min-height: 44px; padding: 0.5rem 0.9rem; color: var(--link); border: 1px solid var(--border); border-radius: 6px; font-size: 0.85rem; font-weight: 650; text-decoration: none; }
  .copy-feedback { margin-top: 0.75rem; color: var(--success); font-size: 0.85rem; }
  .copy-feedback.error { color: var(--danger); }
  @media (max-width: 380px) { .payment-actions { width: 100%; } .personal-totals strong { font-size: 1.2rem; } }
</style>
