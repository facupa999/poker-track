<script>
  import { ArrowDownLeft, ArrowRight, ArrowUpRight, Banknote, Check, Copy, Undo2, Share2 } from '@lucide/svelte'
  import { markAllAsPaid, markAsPaid, markAsUnpaid } from '../lib/services/settlementService.js'
  import { getSettlementAlias } from '../lib/services/settlementAliasService.js'
  import { personalTransfers, summarizeTransfers, transferSummaryText } from '../lib/utils/transferSummary.js'
  import { userFacingError } from '../lib/utils/errors.js'
  import { formatMoney } from '../lib/utils/format.js'
  import Modal from './Modal.svelte'
  import SettlementAliasForm from './SettlementAliasForm.svelte'

  /** @type {{sessionId: string, transfers: DisplayTransfer[], currentUserId: string, isAdmin: boolean, disabled?: boolean, preliminary?: boolean, syncing?: boolean, sessionName?: string, cashAction?: import('svelte').Snippet}} */
  let { sessionId, transfers, currentUserId, isAdmin, disabled = false, preliminary = false, syncing = false, sessionName = '', cashAction } = $props()
  let error = $state('')
  let confirmingId = $state('')
  let busyId = $state('')
  let confirmingAll = $state(false)
  let payingAll = $state(false)
  let copyMessage = $state('')
  let copyFailed = $state(false)
  let shareScope = $state('mine')
  let shareOpen = $state(false)
  /** @type {'mine'|'all'|null} */
  let scopeOverride = $state(null)
  let statusFilter = $state('all')
  let aliasTransferId = $state('')
  let alias = $state('')
  let aliasError = $state('')
  let loadingAlias = $state(false)
  let scope = $derived(scopeOverride ?? (isAdmin ? 'all' : 'mine'))
  let mine = $derived(personalTransfers(transfers, currentUserId))
  let pendingMine = $derived(mine.filter((transfer) => transfer.status !== 'paid'))
  let toPay = $derived(pendingMine.filter((transfer) => transfer.from === currentUserId).reduce((sum, transfer) => sum + transfer.amount, 0))
  let toReceive = $derived(pendingMine.filter((transfer) => transfer.to === currentUserId).reduce((sum, transfer) => sum + transfer.amount, 0))
  let totals = $derived(summarizeTransfers(transfers))
  let scoped = $derived(scope === 'mine' ? mine : transfers)
  let canFilterStatus = $derived(!preliminary && totals.paidCount > 0 && totals.pendingCount > 0)
  let status = $derived(canFilterStatus ? statusFilter : 'all')
  let pending = $derived(status === 'paid' ? [] : scoped.filter((transfer) => transfer.status !== 'paid'))
  let paid = $derived(status === 'pending' ? [] : scoped.filter((transfer) => transfer.status === 'paid'))
  let shareText = $derived(transferSummaryText({ transfers: shareScope === 'mine' ? mine : transfers, sessionName, preliminary }))

  /** @param {string} text @param {string} message */
  async function copy(text, message, fromPayment = false) {
    copyMessage = ''
    copyFailed = false
    try {
      await navigator.clipboard.writeText(text)
      copyMessage = message
    } catch {
      copyFailed = true
      if (fromPayment) {
        copyMessage = 'No se pudo copiar. Podés seleccionar el alias y el importe en el pago.'
      } else {
        shareOpen = true
        copyMessage = 'No se pudo copiar. Podés seleccionar el texto del resumen y copiarlo manualmente.'
      }
    }
  }

  /** @param {string} transferId */
  async function toggleAlias(transferId) {
    if (loadingAlias || disabled) return
    if (aliasTransferId === transferId) {
      aliasTransferId = ''
      alias = ''
      aliasError = ''
      return
    }
    aliasTransferId = transferId
    loadingAlias = true
    alias = ''
    aliasError = ''
    try {
      alias = await getSettlementAlias(sessionId, transferId)
    } catch (cause) {
      aliasError = userFacingError(cause, 'No se pudo consultar el alias')
    } finally {
      loadingAlias = false
    }
  }

  /** @param {string} id @param {boolean} paid */
  async function updatePayment(id, paid) {
    if (busyId || disabled || preliminary || syncing) return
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

  async function payAll() {
    if (payingAll || disabled || preliminary || syncing) return
    payingAll = true
    error = ''
    try {
      await markAllAsPaid(sessionId)
      confirmingAll = false
      confirmingId = ''
    } catch (cause) {
      error = userFacingError(cause, 'No se pudieron registrar los pagos')
    } finally {
      payingAll = false
    }
  }

  /** @param {Transfer} transfer */
  function canMarkPaid(transfer) {
    return !preliminary && Boolean(transfer.id) && (isAdmin || transfer.from === currentUserId || transfer.to === currentUserId)
  }
</script>

{#snippet player(/** @type {string} */ name, /** @type {number | undefined} */ seat, /** @type {boolean} */ isYou, /** @type {string} */ label)}
  <div class="player" class:you={isYou}>
    <span class="player-role">{label}</span>
    <strong>{name}</strong>
    {#if isYou || seat}
      <span class="player-meta">{isYou ? 'Vos' : ''}{isYou && seat ? ' · ' : ''}{seat ? `Lugar ${seat}` : ''}</span>
    {/if}
  </div>
{/snippet}

{#snippet transferRows(/** @type {DisplayTransfer[]} */ items)}
  <ul class="transfer-rows">
    {#each items as t (t.id || JSON.stringify([t.from, t.to]))}
      {@const fromName = t.fromDisplayName || t.fromName}
      {@const toName = t.toDisplayName || t.toName}
      {@const actionable = canMarkPaid(t)}
      {@const canViewAlias = !preliminary && Boolean(t.id) && t.from === currentUserId && t.status === 'pending'}
      <li class="transfer" class:paid={t.status === 'paid'} class:actionable class:confirming={actionable && confirmingId === t.id} class:has-alias={canViewAlias}>
        <div class="payment-route">
          {@render player(fromName, t.fromSeatNumber, t.from === currentUserId, 'Paga')}
          <span class="route-arrow" aria-hidden="true"><ArrowRight size={19} /></span>
          {@render player(toName, t.toSeatNumber, t.to === currentUserId, 'Recibe')}
        </div>
        <div class="payment-meta">
          <div class="payment-value">
            <strong class="amount">{formatMoney(t.amount)}</strong>
            {#if t.status === 'paid' && t.method === 'cash'}
              <span class="cash-label"><Banknote size={15} aria-hidden="true" /> Efectivo</span>
            {/if}
          </div>
          <button class="icon-button" onclick={() => copy(String(t.amount), `Importe copiado: ${formatMoney(t.amount)}.`)} aria-label={`Copiar importe de ${fromName} a ${toName}`} title="Copiar importe"><Copy size={17} aria-hidden="true" /></button>
        </div>
        {#if canViewAlias}
          <div class="payment-alias">
            <button
              class="secondary"
              onclick={() => toggleAlias(t.id)}
              disabled={disabled || loadingAlias}
              aria-expanded={aliasTransferId === t.id}
              aria-controls={'payment-alias-' + t.id}
            >{aliasTransferId === t.id ? 'Ocultar alias' : 'Ver alias de cobro'}</button>
            <div class="alias-details" id={'payment-alias-' + t.id} hidden={aliasTransferId !== t.id}>
              {#if aliasTransferId === t.id}
                {#if loadingAlias}
                  <p role="status">Consultando alias…</p>
                {:else if aliasError}
                  <p class="error" role="alert">{aliasError}</p>
                {:else if alias}
                  <p role="status">Alias de cobro <strong>{alias}</strong></p>
                  <button class="secondary" onclick={() => copy(`Alias: ${alias}\nImporte: ${formatMoney(t.amount)}`, 'Alias e importe copiados.', true)} disabled={disabled}>Copiar alias e importe</button>
                {:else}
                  <p role="status">El receptor todavía no compartió un alias para esta partida.</p>
                {/if}
              {/if}
            </div>
          </div>
        {/if}
        {#if actionable}
          <div class="payment-actions">
            {#if t.status === 'paid'}
              {#if t.method === 'cash' && confirmingId === t.id}
                <button class="secondary" onclick={() => confirmingId = ''} disabled={disabled || Boolean(busyId)}>Volver</button>
                <button onclick={() => updatePayment(t.id, false)} disabled={disabled || Boolean(busyId)}>{busyId === t.id ? 'Guardando…' : 'Anular registro y recalcular'}</button>
              {:else}
                <button class="secondary undo" onclick={() => t.method === 'cash' ? confirmingId = t.id : updatePayment(t.id, false)} disabled={disabled || Boolean(busyId)} aria-label={`Deshacer pago de ${fromName} a ${toName}`}><Undo2 size={16} aria-hidden="true" /> Deshacer</button>
              {/if}
            {:else if confirmingId === t.id}
              <button class="secondary" onclick={() => confirmingId = ''} disabled={disabled || Boolean(busyId)}>Volver</button>
              <button onclick={() => updatePayment(t.id, true)} disabled={disabled || Boolean(busyId)}>{busyId === t.id ? 'Guardando…' : t.to === currentUserId ? 'Confirmar cobro' : 'Confirmar pago'}</button>
            {:else}
              <button class="secondary" onclick={() => confirmingId = t.id} disabled={disabled || Boolean(busyId)}><Check size={16} aria-hidden="true" /> {t.to === currentUserId ? 'Marcar recibido' : 'Marcar pagado'}</button>
            {/if}
          </div>
        {/if}
      </li>
    {/each}
  </ul>
{/snippet}

<section class="transfer-list" aria-labelledby="payments-title">
  <div class="toolbar">
    <h3 id="payments-title">{preliminary ? 'Liquidación preliminar' : 'Liquidación final'}</h3>
  </div>
  {#if syncing}
    <p class="empty" role="status">Sincronizando la liquidación final…</p>
  {:else}
    {#if preliminary}<p class="preview-note">Esperá el cierre definitivo antes de pagar. Estos importes todavía pueden cambiar.</p>{/if}
    <div class="overview" aria-live="polite">
      <div class="table-progress">
        <span>{preliminary ? 'Total a liquidar' : totals.pendingCount ? 'Pendiente en la mesa' : 'Mesa saldada'}</span>
        <strong>{formatMoney(totals.pendingAmount)}</strong>
        {#if !preliminary && totals.totalCount > 0}
          <progress value={totals.paidCount} max={totals.totalCount} aria-label="Pagos completados de la mesa"></progress>
          <small>{totals.paidCount} de {totals.totalCount} pagos registrados</small>
        {/if}
      </div>
      <div class="personal-totals">
        <div class="personal-total debit">
          <span><ArrowUpRight size={18} aria-hidden="true" />{preliminary ? 'Pagarías' : 'Te falta pagar'}</span>
          <strong>{formatMoney(toPay)}</strong>
        </div>
        <div class="personal-total credit">
          <span><ArrowDownLeft size={18} aria-hidden="true" />{preliminary ? 'Recibirías' : 'Te falta recibir'}</span>
          <strong>{formatMoney(toReceive)}</strong>
        </div>
      </div>
    </div>
  {/if}
  {#if !preliminary}
    <div class="payment-tools">
      {#if pendingMine.some((transfer) => transfer.to === currentUserId)}
        <SettlementAliasForm {sessionId} userId={currentUserId} disabled={disabled || syncing} />
      {/if}
      {@render cashAction?.()}
      {#if isAdmin && !syncing && totals.pendingCount > 1}
        <button class="secondary" onclick={() => { error = ''; confirmingAll = true }} disabled={disabled || Boolean(busyId)}><Check size={16} aria-hidden="true" /> Marcar todo como pagado</button>
      {/if}
    </div>
  {/if}
  {#if !syncing}
    {#if transfers.length > 0}
      <div class="payment-filters">
        <fieldset class="scope" disabled={Boolean(busyId)}>
          <legend class="sr-only">Ver pagos</legend>
          <label class:active={scope === 'mine'}><input type="radio" name="payment-scope" value="mine" checked={scope === 'mine'} onchange={() => { scopeOverride = 'mine'; confirmingId = '' }} />Mis pagos y cobros</label>
          <label class:active={scope === 'all'}><input type="radio" name="payment-scope" value="all" checked={scope === 'all'} onchange={() => { scopeOverride = 'all'; confirmingId = '' }} />Toda la mesa</label>
        </fieldset>
        {#if canFilterStatus}
          <select aria-label="Estado de pagos" bind:value={statusFilter} onchange={() => confirmingId = ''} disabled={Boolean(busyId)}>
            <option value="all">Todos los estados</option>
            <option value="pending">Pendientes</option>
            <option value="paid">Pagados</option>
          </select>
        {/if}
      </div>
    {/if}
    {#if error && !confirmingAll}<p class="error" role="alert">{error}</p>{/if}
    {#if pending.length === 0 && paid.length === 0}
      <p class="empty">{transfers.length === 0 ? 'No se necesitan transferencias.' : 'No hay pagos para esta vista.'}</p>
    {/if}
    {#if pending.length > 0}
      <div class="payment-group">
        <h4><span class="status-dot" aria-hidden="true"></span>{preliminary ? 'Transferencias previstas' : 'Pendientes'} <span class="group-count">{pending.length}</span></h4>
        {@render transferRows(pending)}
      </div>
    {/if}
    {#if paid.length > 0}
      <div class="payment-group">
        <h4><Check size={16} aria-hidden="true" />Pagados <span class="group-count">{paid.length}</span></h4>
        {@render transferRows(paid)}
      </div>
    {/if}
    <details class="share-summary" bind:open={shareOpen}>
      <summary><Share2 size={17} aria-hidden="true" />Compartir resumen</summary>
      <label for="summary-scope">Incluir en el resumen</label>
      <select id="summary-scope" bind:value={shareScope}>
        <option value="all">Toda la mesa</option>
        <option value="mine">Mis pagos y cobros</option>
      </select>
      <pre>{shareText}</pre>
      <div class="share-actions">
        <button onclick={() => copy(shareText, 'Resumen copiado.')}><Copy size={17} aria-hidden="true" />Copiar resumen</button>
        <a href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer">Compartir por WhatsApp</a>
      </div>
    </details>
  {/if}
  {#if copyMessage}<p class="copy-feedback" class:error={copyFailed} role={copyFailed ? 'alert' : 'status'}>{copyMessage}</p>{/if}
</section>

{#if confirmingAll && totals.pendingCount > 0}
  <Modal title="Marcar todo como pagado" onClose={() => confirmingAll = false} closeDisabled={payingAll}>
    <p class="confirm-copy">Usalo cuando ya arreglaron todas las cuentas. Se {totals.pendingCount === 1 ? 'marca el pago pendiente' : `marcan los ${totals.pendingCount} pagos pendientes`} de la mesa, por {formatMoney(totals.pendingAmount)}. Cada uno se puede deshacer.</p>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <div class="confirm-actions">
      <button class="secondary" onclick={() => confirmingAll = false} disabled={payingAll}>Volver</button>
      <button onclick={payAll} disabled={payingAll || disabled}>{payingAll ? 'Guardando…' : 'Marcar todo como pagado'}</button>
    </div>
  </Modal>
{/if}

<style>
  .transfer-list { padding-block: 0.75rem; }
  .toolbar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.65rem 1rem; margin-bottom: 0.85rem; }
  .confirm-copy { margin: 0; color: var(--text-secondary); font-size: 0.9rem; }
  .confirm-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 0.75rem; }
  .payment-tools { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; margin-top: 0.85rem; }
  h3 { margin: 0; font-size: clamp(1.3rem, 4vw, 1.65rem); line-height: 1.2; letter-spacing: -0.035em; }
  .preview-note { margin-bottom: 0.75rem; padding: 0.65rem 0.8rem; background: var(--warning-bg); color: var(--warning-text); border-radius: var(--radius-sm); font-size: 0.85rem; }
  .overview { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1.4fr); gap: 0.65rem; }
  .table-progress, .personal-total { display: flex; flex-direction: column; justify-content: center; align-items: flex-start; gap: 0.3rem; min-width: 0; padding: 0.9rem 1rem; border: 1px solid var(--border); border-radius: var(--radius); }
  .table-progress { color: #fff; background: linear-gradient(135deg, #103c32, #1a5544); border-color: transparent; }
  .table-progress > span, .personal-total > span { font-size: 0.82rem; line-height: 1.3; font-weight: 650; }
  .table-progress small { color: #dcece6; font-size: 0.75rem; }
  .table-progress strong, .personal-total strong, .amount { font-variant-numeric: tabular-nums; letter-spacing: -0.04em; overflow-wrap: anywhere; }
  .table-progress strong { font-size: clamp(1.5rem, 5vw, 2.05rem); line-height: 1.05; }
  .personal-totals { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.65rem; }
  .personal-total { background: var(--surface); }
  .personal-total > span { display: flex; align-items: center; gap: 0.32rem; color: var(--text-secondary); }
  .personal-total strong { font-size: clamp(1.1rem, 4vw, 1.55rem); }
  .personal-total :global(svg) { flex-shrink: 0; }
  .debit :global(svg) { color: var(--warning-text); }
  .credit :global(svg) { color: var(--link); }
  progress { display: block; width: 100%; height: 5px; margin-top: 0.35rem; border: 0; border-radius: 999px; overflow: hidden; color: #8cf3c1; background: #40705f; accent-color: #8cf3c1; }
  progress::-webkit-progress-bar { background: #40705f; }
  progress::-webkit-progress-value { background: #8cf3c1; }
  progress::-moz-progress-bar { background: #8cf3c1; }
  .payment-filters { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; margin-block: 1rem; }
  .scope { display: flex; flex: 0 1 auto; min-width: 0; padding: 3px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface-alt); }
  .scope label { position: relative; flex: 1 0 auto; display: grid; place-items: center; min-height: 40px; padding: 0.45rem 0.8rem; border: 1px solid transparent; border-radius: 7px; font-size: 0.82rem; font-weight: 650; cursor: pointer; text-align: center; }
  .scope label.active { color: var(--link); background: var(--surface); border-color: var(--border); box-shadow: var(--shadow-sm); }
  .scope label:focus-within { outline: 2px solid var(--focus); }
  .scope input, .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  select { min-width: 0; min-height: 44px; padding: 0.5rem 0.65rem; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface); color: var(--text); }
  .payment-filters select { margin-inline-start: auto; }
  .payment-group + .payment-group { margin-top: 1.1rem; }
  h4 { display: flex; align-items: center; gap: 0.42rem; margin-bottom: 0.52rem; font-size: 0.87rem; }
  h4 :global(svg) { color: var(--link); }
  .status-dot { width: 0.6rem; height: 0.6rem; margin-inline: 0.18rem; border-radius: 50%; background: var(--warning); }
  .group-count { color: var(--text-secondary); font-size: 0.78rem; font-weight: 650; font-variant-numeric: tabular-nums; }
  .transfer-rows { list-style: none; display: grid; gap: 0.55rem; }
  .transfer { display: grid; grid-template-columns: minmax(0, 1fr) 11.5rem; grid-template-areas: 'route amount'; align-items: center; gap: 0.35rem 1.1rem; padding: 0.8rem 0.9rem; border: 1px solid var(--border); border-inline-start: 3px solid var(--warning); border-radius: var(--radius); background: var(--surface); }
  .transfer.actionable { grid-template-areas: 'route amount' 'route action'; }
  .transfer.has-alias { grid-template-areas: 'route amount' 'alias action'; align-items: start; }
  .transfer.paid { border-inline-start-color: var(--success); }
  .payment-route { grid-area: route; display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: 0.65rem; min-width: 0; }
  .player { display: flex; flex-direction: column; align-self: stretch; gap: 0.18rem; min-width: 0; }
  .player-role, .player-meta { color: var(--text-secondary); font-size: 0.74rem; line-height: 1.3; }
  .player-role { font-weight: 700; }
  .player strong { font-size: clamp(0.94rem, 2.4vw, 1.07rem); line-height: 1.22; overflow-wrap: anywhere; }
  .player.you .player-meta { color: var(--link); font-weight: 650; }
  .route-arrow { display: grid; place-items: center; width: 2rem; height: 2rem; border-radius: 50%; background: var(--surface-alt); color: var(--link); }
  .payment-meta, .payment-actions { display: flex; align-items: center; justify-content: flex-end; min-width: 0; gap: 0.45rem; }
  .payment-meta { grid-area: amount; }
  .payment-value { display: grid; justify-items: end; gap: 0.24rem; min-width: 0; }
  .amount { font-size: clamp(1.14rem, 3vw, 1.38rem); line-height: 1.05; }
  .cash-label { display: inline-flex; align-items: center; gap: 0.28rem; padding: 0.18rem 0.42rem; border-radius: 999px; color: var(--link); background: var(--success-bg); font-size: 0.72rem; font-weight: 700; }
  .payment-actions { grid-area: action; flex-wrap: wrap; }
  .payment-alias { grid-area: alias; padding-block: 0.3rem; }
  .alias-details { display: flex; flex-wrap: wrap; align-items: center; gap: 0.55rem; margin-top: 0.4rem; padding: 0.5rem; border-radius: var(--radius-sm); background: var(--surface-alt); }
  .alias-details[hidden] { display: none; }
  .alias-details p { margin: 0; min-width: 0; color: var(--text-secondary); font-size: 0.85rem; overflow-wrap: anywhere; }
  .alias-details p.error { color: var(--danger); }
  .empty { margin-block: 0.85rem; padding: 1rem; border: 1px dashed var(--border-strong); border-radius: var(--radius); color: var(--text-secondary); font-size: 0.9rem; }
  .error { color: var(--danger); font-size: 0.85rem; margin-bottom: 0.75rem; }
  button { display: inline-flex; justify-content: center; align-items: center; gap: 0.4rem; min-height: 44px; padding: 0.45rem 0.75rem; background: var(--primary); color: white; border: 1px solid transparent; border-radius: var(--radius-sm); cursor: pointer; font-size: 0.82rem; font-weight: 700; }
  button:hover { background: var(--primary-hover); }
  button:disabled { opacity: 0.5; }
  .secondary, .icon-button { color: var(--text-secondary); background: var(--surface-alt); border: 1px solid var(--border); }
  .secondary:hover, .icon-button:hover { color: var(--text); background: var(--chip-bg); }
  .undo { background: transparent; border-color: transparent; }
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
  @media (max-width: 620px) {
    .overview { grid-template-columns: minmax(0, 1fr); }
    .table-progress, .personal-total { padding: 0.72rem 0.8rem; }
    .payment-filters { margin-block: 0.85rem; }
    .scope { flex: 1 1 auto; }
    .payment-filters select { flex: 1 1 auto; }
    .transfer { grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: 'route route' 'amount amount'; gap: 0.5rem; padding: 0.7rem 0.75rem; }
    .transfer.actionable { grid-template-areas: 'route route' 'amount action'; }
    .payment-route { gap: 0.55rem; }
    .payment-meta { flex-wrap: wrap; justify-content: flex-start; }
    .payment-value { justify-items: start; }
    .transfer.confirming { grid-template-areas: 'route route' 'amount amount' 'action action'; }
    .confirming .payment-actions { padding-top: 0.35rem; border-top: 1px solid var(--border); }
  }
  @media (max-width: 390px) {
    .scope label { font-size: 0.76rem; padding-inline: 0.55rem; }
    .payment-filters select { font-size: 0.84rem; }
  }
  @media (max-width: 355px) {
    .transfer.actionable { grid-template-areas: 'route route' 'amount amount' 'action action'; }
    .payment-actions { padding-top: 0.35rem; border-top: 1px solid var(--border); }
  }
  @media (max-width: 620px) {
    .transfer.has-alias { grid-template-areas: 'route route' 'amount action' 'alias alias'; align-items: center; }
    .transfer.has-alias.confirming { grid-template-areas: 'route route' 'amount amount' 'alias alias' 'action action'; }
  }
</style>
