<script>
  import { tick } from 'svelte'
  import { push } from 'svelte-spa-router'
  import { addPlayersToSession, listenSession, setSessionStage, transferSessionAdmin } from '../lib/services/sessionService.js'
  import { listenBuyins } from '../lib/services/buyinService.js'
  import { listenCashouts } from '../lib/services/cashoutService.js'
  import { calculateTransfers, finalizeSession, listenSettlements } from '../lib/services/settlementService.js'
  import { listenAdvancePayments, listenEarlyExits } from '../lib/services/earlyExitService.js'
  import { auth } from '../lib/auth.js'
  import BuyinForm from '../components/BuyinForm.svelte'
  import PlayerTable from '../components/PlayerTable.svelte'
  import CashoutForm from '../components/CashoutForm.svelte'
  import TransferList from '../components/TransferList.svelte'
  import SessionResults from '../components/SessionResults.svelte'
  import PlayerSelector from '../components/PlayerSelector.svelte'
  import Modal from '../components/Modal.svelte'
  import EarlyExitPanel from '../components/EarlyExitPanel.svelte'
  import PendingActions from '../components/PendingActions.svelte'
  import ClosingProgress from '../components/ClosingProgress.svelte'
  import ActivityTimeline from '../components/ActivityTimeline.svelte'
  import { sessionToCSV, downloadCSV } from '../lib/utils/csv.js'
  import { emptySessionReadiness, isSessionReady } from '../lib/utils/sessionReadiness.js'
  import { userFacingError } from '../lib/utils/errors.js'
  import { calculateAverageEntry } from '../lib/utils/playerTotals.js'
  import { settlementValidationError } from '../../functions/settlement.js'
  import { MAX_CASHOUT_AMOUNT } from '../lib/utils/cashoutAdjustment.js'

  let { params } = $props()
  let session = $state(null)
  let buyins = $state([])
  let cashouts = $state([])
  let cashoutEdits = $state({})
  let settlements = $state([])
  let earlyExits = $state([])
  let advancePayments = $state([])
  let readiness = $state(emptySessionReadiness())
  let loadError = $state('')
  let retryVersion = $state(0)
  let online = $state(navigator.onLine)
  let stageChanging = $state(false)
  let stageError = $state('')
  let showFinalizeConfirm = $state(false)
  let showReopenConfirm = $state(false)
  let finalizing = $state(false)
  let finalizeError = $state('')
  let showAddPlayers = $state(false)
  let latePlayers = $state([])
  let addingPlayers = $state(false)
  let addPlayersError = $state('')
  let showTransferAdmin = $state(false)
  let newAdminId = $state('')
  let transferringAdmin = $state(false)
  let transferAdminError = $state('')
  let confirmingTransfer = $state(false)
  let showEarlyExits = $state(false)
  let showAdminTools = $state(false)
  let selectedBuyinPlayer = $state('')

  let loading = $derived(!isSessionReady(readiness))
  let phase = $derived(session?.status === 'closed' ? 'settlement' : (session?.stage || 'active'))
  let isAdmin = $derived(session && auth.currentUser && (session.adminId || session.createdBy) === auth.currentUser.uid)
  let isParticipant = $derived(session && auth.currentUser &&
    session.players.some((player) => player.userId === auth.currentUser.uid))
  let currentPlayer = $derived(session?.players.find((player) =>
    player.userId === auth.currentUser?.uid && (player.state || 'active') === 'active') || null)
  let activePlayers = $derived(session?.players.filter((player) => (player.state || 'active') === 'active') || [])
  let pendingPlayerIds = $derived(buyins
    .filter((buyin) => buyin.status === 'pending')
    .map((buyin) => buyin.playerId))
  let adminCandidates = $derived(activePlayers.filter((player) =>
    player.userId && player.userId !== (session?.adminId || session?.createdBy)))
  let confirmedTotal = $derived(buyins
    .filter((buyin) => buyin.status === 'confirmed')
    .reduce((sum, buyin) => sum + buyin.amount, 0))
  let earlyCashoutTotal = $derived(earlyExits
    .filter((exit) => exit.status === 'confirmed')
    .reduce((sum, exit) => sum + exit.cashoutAmount, 0))
  let averageEntry = $derived(calculateAverageEntry((session?.players || []).map((player) =>
    buyins.filter((buyin) => buyin.status === 'confirmed'
      && buyin.playerId === (player.userId || player.playerId || player.displayName))
      .reduce((sum, buyin) => sum + buyin.amount, 0))))
  let calculatedTransfers = $derived(calculateTransfers(session?.players || [], buyins, cashouts, earlyExits, advancePayments))
  let settlementSyncing = $derived(session?.status === 'closed'
    && Number.isInteger(session.settlementCount) && settlements.length !== session.settlementCount)
  let closingValidationError = $derived(session && phase === 'settlement' && session.status === 'active'
    ? settlementValidationError(session.players, buyins, cashouts, earlyExits, advancePayments, { maxAmount: MAX_CASHOUT_AMOUNT }) : '')
  let transfers = $derived(session?.status === 'closed'
    ? settlements.map((settlement) => ({
        id: settlement.id,
        status: settlement.status,
        from: settlement.fromPlayerId,
        to: settlement.toPlayerId,
        amount: settlement.amount,
      }))
    : calculatedTransfers)
  let transfersWithStatus = $derived(transfers.map((transfer) => ({
    ...transfer,
    fromName: playerLabel(session?.players.find((player) => (player.userId || player.playerId || player.displayName) === transfer.from)),
    toName: playerLabel(session?.players.find((player) => (player.userId || player.playerId || player.displayName) === transfer.to)),
    id: transfer.id || '',
    status: transfer.status || 'pending',
  })))

  function playerLabel(player) {
    return player ? `Lugar ${player.seatNumber || '—'} · ${player.displayName}` : 'Jugador'
  }

  $effect(() => {
    const handleOnline = () => online = true
    const handleOffline = () => online = false
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  })

  $effect(() => {
    if (phase !== 'cashout' || !isAdmin || session?.id !== params.id) cashoutEdits = {}
  })

  $effect(() => {
    retryVersion
    const sessionId = params.id
    session = null
    buyins = []
    cashouts = []
    settlements = []
    earlyExits = []
    advancePayments = []
    loadError = ''
    readiness = emptySessionReadiness()
    selectedBuyinPlayer = ''

    const fail = (source) => (cause) => {
      readiness = { ...readiness, [source]: false }
      loadError = cause?.code === 'permission-denied'
        ? 'La partida no existe o no tenés permiso para verla.'
        : 'No se pudieron cargar todos los datos de la partida.'
    }
    const childUnsubscribers = []
    let childListenersStarted = false
    const sessionUnsubscribe = listenSession(sessionId, (data) => {
      session = data
      readiness = { ...readiness, session: true }
      if (!data) {
        readiness = Object.fromEntries(Object.keys(readiness).map((key) => [key, true]))
        return
      }
      if (childListenersStarted) return
      childListenersStarted = true
      childUnsubscribers.push(
        listenBuyins(sessionId, (items) => {
          buyins = items
          readiness = { ...readiness, buyins: true }
        }, fail('buyins')),
        listenCashouts(sessionId, (items) => {
          cashouts = items
          readiness = { ...readiness, cashouts: true }
        }, fail('cashouts')),
        listenSettlements(sessionId, (items) => {
          settlements = items
          readiness = { ...readiness, settlements: true }
        }, fail('settlements')),
        listenEarlyExits(sessionId, (items) => {
          earlyExits = items
          readiness = { ...readiness, earlyExits: true }
        }, fail('earlyExits')),
        listenAdvancePayments(sessionId, (items) => {
          advancePayments = items
          readiness = { ...readiness, advancePayments: true }
        }, fail('advancePayments')),
      )
    }, fail('session'))
    return () => {
      sessionUnsubscribe()
      childUnsubscribers.forEach((unsubscribe) => unsubscribe())
    }
  })

  function handleExport() {
    if (!session || loading || settlementSyncing) return
    const csv = sessionToCSV({ session, buyins, cashouts, earlyExits, advancePayments, transfers: transfersWithStatus })
    downloadCSV(csv, `partida-${session.id.slice(0, 8)}.csv`)
  }

  async function handleFinalize() {
    if (finalizing || stageChanging || !canFinalize()) return
    finalizing = true
    finalizeError = ''
    try {
      await finalizeSession(params.id)
    } catch (error) {
      finalizeError = userFacingError(error, 'No se pudo cerrar la sesión')
    } finally {
      finalizing = false
    }
  }

  async function changeStage(stage) {
    if (!session || !online || stageChanging || finalizing) return
    stageChanging = true
    stageError = ''
    try {
      const draftEdits = stage === 'active' && phase === 'cashout'
        ? Object.fromEntries(Object.entries(cashoutEdits).map(([id, raw]) => {
            const amount = Number(raw)
            const valid = raw !== '' && Number.isSafeInteger(amount) && amount >= 0 && amount <= MAX_CASHOUT_AMOUNT
            return [id, valid ? amount : null]
          }))
        : undefined
      await setSessionStage({ sessionId: session.id, stage, draftEdits })
      showReopenConfirm = false
    } catch (cause) {
      stageError = userFacingError(cause, 'No se pudo cambiar la etapa de la partida')
    } finally {
      stageChanging = false
    }
  }

  function requestFinalize() {
    if (finalizing || stageChanging || !canFinalize()) return
    finalizeError = ''
    showFinalizeConfirm = true
  }

  async function confirmFinalize() {
    showFinalizeConfirm = false
    await handleFinalize()
  }

  function canClose() {
    return online
      && !buyins.some((buyin) => buyin.status === 'pending' || buyin.cancellationRequest)
      && !earlyExits.some((exit) => exit.status === 'pending')
      && !advancePayments.some((payment) => payment.status === 'pending')
  }

  function canFinalize() {
    return canClose() && !loading && !closingValidationError
  }

  async function handleAddPlayers() {
    if (addingPlayers || latePlayers.length === 0 || !session || !online) return
    addingPlayers = true
    addPlayersError = ''
    try {
      await addPlayersToSession({ sessionId: session.id, players: latePlayers })
      latePlayers = []
      showAddPlayers = false
    } catch (error) {
      addPlayersError = userFacingError(error, 'No se pudieron agregar los jugadores')
    } finally {
      addingPlayers = false
    }
  }

  async function handleTransferAdmin() {
    if (!newAdminId || !session || !online) return
    transferringAdmin = true
    transferAdminError = ''
    try {
      await transferSessionAdmin({ sessionId: session.id, newAdminId })
      showTransferAdmin = false
      confirmingTransfer = false
      newAdminId = ''
    } catch (error) {
      transferAdminError = userFacingError(error, 'No se pudo transferir la administración')
    } finally {
      transferringAdmin = false
    }
  }

  function scrollToSection(id) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  async function startBuyin(player) {
    selectedBuyinPlayer = player.userId || player.playerId || player.displayName
    await tick()
    scrollToSection('buyin-section')
    document.querySelector('#buyin-section .quick-amount, #buyin-amount')?.focus({ preventScroll: true })
  }
</script>

<div class="view">
  <header>
    <button aria-label="Volver al dashboard" onclick={() => push('/')}>←</button>
    <div class="title-group">
      <h1>{session?.name || 'Partida'}</h1>
      {#if session?.location}<span>{session.location}</span>{/if}
    </div>
    {#if isAdmin}<span class="admin-badge">admin</span>{/if}
    {#if phase !== 'active'}<span class="phase-badge">{phase === 'cashout' ? 'cash-outs' : 'liquidación'}</span>{/if}
    <button class="export-btn" onclick={handleExport} disabled={loading || settlementSyncing}>CSV</button>
  </header>

  <main>
    {#if !online}<p class="offline" role="status">Estás sin conexión. Los cambios están deshabilitados hasta reconectar.</p>{/if}
    {#if stageError}<p class="warning" role="alert">{stageError}</p>{/if}
    {#if loadError}
      <div class="error" role="alert">
        <p>{loadError}</p>
        <button onclick={() => retryVersion++}>Reintentar</button>
      </div>
    {:else if loading}
      <p class="status" aria-live="polite">Cargando todos los datos de la partida...</p>
    {:else if !session}
      <p class="status">Partida no encontrada</p>
    {:else if !isParticipant && !isAdmin}
      <p class="status">No participás de esta partida</p>
    {:else}
      {#if isAdmin && session.status === 'active' && phase === 'active'}
        <PendingActions {buyins} {earlyExits} {advancePayments} players={session.players} disabled={!online || stageChanging} />
      {/if}
      {#if phase === 'settlement'}
        <ClosingProgress step={3} complete={session.status === 'closed'} />
        {#if session.status === 'active'}<p class="closing-hint">Los montos están revisados. Comprobá las transferencias y cerrá la partida para habilitar el registro de pagos.</p>{/if}
        {#if settlementSyncing}
          <p class="closing-hint" role="status">La partida está cerrada. Sincronizando la liquidación final...</p>
        {:else}
          <TransferList
            transfers={transfersWithStatus}
            currentUserId={auth.currentUser.uid}
            {isAdmin}
            disabled={!online}
            preliminary={session.status !== 'closed'}
            sessionName={session.name}
          />
        {/if}
        <SessionResults players={session.players} {buyins} {cashouts} {earlyExits} currentUserId={auth.currentUser.uid} preliminary={session.status !== 'closed'} />
        {#if isAdmin && session.status === 'active'}
          {#if finalizeError}<p class="warning" role="alert">{finalizeError}</p>{/if}
          {#if closingValidationError}<p class="warning" role="alert">{closingValidationError}</p>{/if}
          {#if advancePayments.some((payment) => payment.status === 'pending')}
            <p class="warning">Confirmá o cancelá los pagos anticipados pendientes antes de cerrar.</p>
          {/if}
          <div class="actions">
            <button class="secondary" onclick={() => showReopenConfirm = true} disabled={finalizing || stageChanging}>Corregir compras</button>
            <button class="secondary" onclick={() => changeStage('cashout')} disabled={finalizing || stageChanging}>Editar cash-outs</button>
            <button class="close-btn" onclick={requestFinalize} disabled={finalizing || stageChanging || !canFinalize()}>
              {finalizing ? 'Cerrando...' : 'Cerrar sesión'}
            </button>
          </div>
        {:else if isAdmin}
          <button class="secondary" onclick={() => showReopenConfirm = true} disabled={stageChanging}>Corregir compras</button>
        {/if}
      {:else if phase === 'cashout' && !isAdmin}
        <ClosingProgress step={1} />
      {/if}
      {#if !isAdmin && phase !== 'active' && session.status === 'active'}
        <p class="offline" role="status">El admin está cerrando la partida. Las nuevas compras y salidas están pausadas.</p>
      {/if}
      {#if isAdmin && phase === 'cashout'}
        <div id="cashout-section">
          <CashoutForm
            sessionId={session.id}
            players={activePlayers}
            {cashouts}
            draft={session.cashoutDraft}
            bind:edits={cashoutEdits}
            expectedTotal={confirmedTotal - earlyCashoutTotal}
            disabled={!online || stageChanging}
            onDone={() => {}}
          />
        </div>
        <button class="secondary" onclick={() => showReopenConfirm = true} disabled={stageChanging}>Cancelar cierre</button>
      {/if}
      {#snippet playerTable()}
        <PlayerTable
        players={session.players}
        {buyins}
        currentUserId={auth.currentUser.uid}
        {isAdmin}
        disabled={!online || phase !== 'active' || session.status !== 'active'}
        pendingInPanel={isAdmin && phase === 'active'}
        onBuyin={phase === 'active' && session.status === 'active' ? startBuyin : undefined}
        />
      {/snippet}
      {#if phase === 'settlement'}
        <details class="purchase-details"><summary>Detalle de compras</summary>{@render playerTable()}</details>
      {:else}
        {@render playerTable()}
      {/if}

      <section class="collapsible-section">
        <button
          class="section-toggle"
          aria-expanded={showEarlyExits}
          onclick={() => showEarlyExits = !showEarlyExits}
        >
          <span>Salidas anticipadas</span>
          <span class="section-count">{earlyExits.length}</span>
        </button>
        <div class="collapsible-content" class:collapsed={!showEarlyExits}>
          <EarlyExitPanel
            sessionId={session.id}
            players={session.players}
            {earlyExits}
            {advancePayments}
            currentUserId={auth.currentUser.uid}
            {isAdmin}
            pendingInPanel={isAdmin && phase === 'active'}
            disabled={!online || phase !== 'active' || session.status !== 'active'}
          />
        </div>
      </section>

      {#if isAdmin && phase === 'active'}
        <section class="collapsible-section admin-section">
          <button
            class="section-toggle"
            aria-expanded={showAdminTools}
            onclick={() => showAdminTools = !showAdminTools}
          >
            <span>Herramientas de mesa</span>
            <span class="toggle-symbol" aria-hidden="true">{showAdminTools ? '−' : '+'}</span>
          </button>
          <div class="collapsible-content" class:collapsed={!showAdminTools}>
            <div class="session-tools">
              <button
                class="add-player-btn"
                disabled={!online}
                onclick={() => { latePlayers = []; addPlayersError = ''; showAddPlayers = true }}
              >+ Agregar jugador durante la partida</button>
              <button
                class="admin-transfer-btn"
                disabled={!online || adminCandidates.length === 0}
                onclick={() => {
                  newAdminId = adminCandidates[0]?.userId || ''
                  transferAdminError = ''
                  confirmingTransfer = false
                  showTransferAdmin = true
                }}
              >Cambiar admin</button>
            </div>
          </div>
        </section>
      {/if}

      {#if phase === 'active' && (currentPlayer || (isAdmin && activePlayers.length > 0))}
        <div id="buyin-section">
          <BuyinForm
            sessionId={session.id}
            {currentPlayer}
            players={activePlayers}
            {isAdmin}
            {pendingPlayerIds}
            {averageEntry}
            bind:selectedPlayer={selectedBuyinPlayer}
            hasPending={buyins.some((buyin) => buyin.playerId === currentPlayer?.userId && buyin.status === 'pending')}
            disabled={!online}
            onAdded={() => {}}
          />
        </div>
      {/if}

      {#if isAdmin && phase === 'active'}
        <div class="actions">
          {#if buyins.some((buyin) => buyin.status === 'pending' || buyin.cancellationRequest)}
            <p class="warning">Hay compras o cancelaciones pendientes de resolver</p>
          {:else}
            {#if earlyExits.some((exit) => exit.status === 'pending')}
              <p class="warning">Hay salidas pendientes de confirmar</p>
            {/if}
            {#if advancePayments.some((payment) => payment.status === 'pending')}
              <p class="warning">Hay pagos anticipados pendientes de resolver</p>
            {/if}
            <button class="close-btn" onclick={() => changeStage('cashout')} disabled={!canClose() || stageChanging}>
              {stageChanging ? 'Preparando cierre...' : 'Finalizar sesión'}
            </button>
          {/if}
        </div>
      {/if}

      <ActivityTimeline {session} {buyins} {cashouts} {earlyExits} {advancePayments} {settlements} />
    {/if}
  </main>

  {#if !loading && session && (
    (phase === 'active' && (currentPlayer || isAdmin)) ||
    (phase === 'cashout' && isAdmin) ||
    (phase === 'settlement' && isAdmin)
  )}
    <div class="mobile-action-bar" aria-label="Acciones principales">
      {#if phase === 'active'}
        {#if currentPlayer || (isAdmin && activePlayers.length > 0)}
          <button class="mobile-primary" onclick={() => scrollToSection('buyin-section')}>Nueva compra</button>
        {/if}
        {#if isAdmin}
          <button class="mobile-accent" onclick={() => changeStage('cashout')} disabled={!canClose() || stageChanging}>{stageChanging ? 'Preparando...' : 'Finalizar'}</button>
        {/if}
      {:else if phase === 'cashout' && isAdmin}
        <button class="mobile-secondary" onclick={() => showReopenConfirm = true} disabled={stageChanging}>Cancelar cierre</button>
        <button class="mobile-primary" onclick={() => scrollToSection('cashout-section')}>Ver cierre</button>
      {:else if phase === 'settlement' && isAdmin}
        <button class="mobile-secondary" onclick={() => showReopenConfirm = true} disabled={finalizing || stageChanging}>Corregir compras</button>
        {#if session.status === 'active'}
          <button class="mobile-accent" onclick={requestFinalize} disabled={finalizing || stageChanging || !canFinalize()}>
            {finalizing ? 'Cerrando...' : 'Cerrar sesión'}
          </button>
        {/if}
      {/if}
    </div>
  {/if}
</div>

{#if showAddPlayers}
  <Modal title="Agregar durante la partida" onClose={() => showAddPlayers = false} closeDisabled={addingPlayers}>
    <p class="modal-copy">El lugar se sortea al agregarlo. A quienes llegan tarde no se les carga la entrada base.</p>
    <fieldset class="player-selection" disabled={addingPlayers}>
      <PlayerSelector bind:selectedPlayers={latePlayers} excludedPlayers={session?.players || []} />
    </fieldset>
    {#if addPlayersError}<p class="error-inline" role="alert">{addPlayersError}</p>{/if}
    <div class="modal-actions">
      <button class="secondary" onclick={() => showAddPlayers = false} disabled={addingPlayers}>Cancelar</button>
      <button class="confirm-add" onclick={handleAddPlayers} disabled={latePlayers.length === 0 || addingPlayers || !online}>
        {addingPlayers ? 'Agregando...' : 'Agregar'}
      </button>
    </div>
  </Modal>
{/if}

{#if showFinalizeConfirm}
  <Modal title="Confirmar cierre definitivo" onClose={() => showFinalizeConfirm = false} closeDisabled={finalizing}>
    <p class="modal-copy">Se cerrará la partida con un pozo de ${confirmedTotal.toLocaleString()} y {transfersWithStatus.length} transferencia{transfersWithStatus.length === 1 ? '' : 's'}. Después no se podrán modificar compras, salidas ni cash-outs.</p>
    <div class="modal-actions">
      <button class="secondary" onclick={() => showFinalizeConfirm = false} disabled={finalizing}>Volver</button>
      <button class="close-btn" onclick={confirmFinalize} disabled={finalizing || stageChanging || !canFinalize()}>Confirmar cierre</button>
    </div>
  </Modal>
{/if}

{#if showReopenConfirm}
  <Modal title="Volver a la partida" onClose={() => showReopenConfirm = false} closeDisabled={stageChanging}>
    <p class="modal-copy">Podés corregir compras y salidas. Los montos válidos de fichas finales se conservarán como borrador para el próximo cierre. Si la partida ya estaba cerrada, la nueva liquidación tendrá en cuenta los pagos realizados.</p>
    <div class="modal-actions">
      <button class="secondary" onclick={() => showReopenConfirm = false} disabled={stageChanging}>Seguir cerrando</button>
      <button class="confirm-add" onclick={() => changeStage('active')} disabled={stageChanging || !online}>{stageChanging ? 'Volviendo...' : 'Volver a la partida'}</button>
    </div>
  </Modal>
{/if}

{#if showTransferAdmin}
  <Modal title="Cambiar admin" onClose={() => showTransferAdmin = false} closeDisabled={transferringAdmin}>
    {#if confirmingTransfer}
      {@const candidate = adminCandidates.find((player) => player.userId === newAdminId)}
      <p class="modal-copy">Vas a transferir la administración a <strong>{playerLabel(candidate)}</strong>. Perderás inmediatamente las herramientas de admin.</p>
    {:else}
      <p class="modal-copy">Elegí un jugador registrado y activo.</p>
      <label for="new-admin">Nuevo admin</label>
      <select id="new-admin" bind:value={newAdminId} disabled={transferringAdmin}>
        {#each adminCandidates as player}
          <option value={player.userId}>{playerLabel(player)}</option>
        {/each}
      </select>
    {/if}
    {#if transferAdminError}<p class="error-inline" role="alert">{transferAdminError}</p>{/if}
    <div class="modal-actions">
      <button class="secondary" onclick={() => { if (confirmingTransfer) confirmingTransfer = false; else showTransferAdmin = false }} disabled={transferringAdmin}>{confirmingTransfer ? 'Volver' : 'Cancelar'}</button>
      {#if confirmingTransfer}
        <button class="confirm-add" onclick={handleTransferAdmin} disabled={!newAdminId || transferringAdmin || !online}>
          {transferringAdmin ? 'Transfiriendo...' : 'Confirmar transferencia'}
        </button>
      {:else}
        <button class="confirm-add" onclick={() => confirmingTransfer = true} disabled={!newAdminId || !online}>Continuar</button>
      {/if}
    </div>
  </Modal>
{/if}

<style>
  .view { display: flex; flex-direction: column; min-height: 100dvh; }
  header { display: flex; align-items: center; gap: 0.65rem; min-height: var(--header-h); padding: 0.75rem clamp(1rem, 4vw, 2.5rem); background: var(--primary); color: white; box-shadow: 0 8px 28px rgba(5, 32, 26, 0.16); }
  header button { background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.22); color: white; padding: 0.5rem 0.75rem; border-radius: var(--radius-sm); min-width: 44px; min-height: 44px; display: grid; place-items: center; }
  header button:hover { background: rgba(255,255,255,0.13); border-color: rgba(255,255,255,0.42); }
  .title-group { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 0.1rem; }
  .title-group h1 { font-size: 1.08rem; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; letter-spacing: -0.02em; }
  .title-group span { font-size: 0.78rem; color: rgba(255,255,255,0.72); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .admin-badge, .phase-badge { font-size: 0.68rem; font-weight: 750; padding: 0.22rem 0.5rem; border-radius: 999px; }
  .admin-badge { background: var(--accent); }
  .phase-badge { background: var(--success); }
  .export-btn { font-size: 0.75rem; font-weight: 600; }
  .export-btn:disabled { opacity: 0.5; }
  main { flex: 1; width: min(100%, 860px); margin: 0 auto; padding: clamp(1rem, 3vw, 2rem); padding-bottom: calc(2rem + var(--safe-b)); display: flex; flex-direction: column; gap: 0.9rem; }
  .status { text-align: center; color: var(--text-secondary); margin-top: 3rem; }
  .error { text-align: center; color: var(--danger); margin-top: 2rem; background: var(--danger-bg); padding: 1rem; border-radius: var(--radius); }
  .error button { margin-top: 0.65rem; border: 1px solid currentColor; background: transparent; color: inherit; padding: 0.45rem 0.8rem; border-radius: var(--radius-sm); }
  .offline { margin: 0; padding: 0.6rem; border-radius: var(--radius-sm); color: var(--warning-text); background: var(--warning-bg); text-align: center; font-size: 0.85rem; }
  .actions { display: flex; flex-direction: column; gap: 0.5rem; }
  .warning { font-size: 0.85rem; color: var(--warning-text); text-align: center; background: var(--warning-bg); padding: 0.5rem; border-radius: var(--radius-sm); }
  .closing-hint { margin: 0; padding: 0.75rem; color: var(--text-secondary); background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-sm); font-size: 0.85rem; }
  #cashout-section { display: flex; flex-direction: column; gap: 0.9rem; }
  .close-btn { min-height: 48px; padding: 0.75rem; background: var(--accent); color: white; border: none; border-radius: var(--radius-sm); font-size: 1rem; font-weight: 700; box-shadow: 0 7px 18px color-mix(in srgb, var(--accent) 22%, transparent); }
  .close-btn:hover { background: var(--accent-hover); }
  .secondary { min-height: 46px; padding: 0.6rem; background: var(--surface-alt); color: var(--text); border: 1px solid var(--border); border-radius: var(--radius-sm); font-size: 0.95rem; }
  .secondary:hover { background: var(--chip-bg); }
  .add-player-btn { min-height: 46px; padding: 0.65rem; background: var(--surface); color: var(--link); border: 1px solid color-mix(in srgb, var(--link) 55%, var(--border)); border-radius: var(--radius-sm); font-size: 0.95rem; font-weight: 700; }
  .add-player-btn:hover { background: var(--success-bg); }
  .session-tools { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; }
  .admin-transfer-btn { min-height: 46px; padding: 0.65rem; background: var(--surface); color: var(--accent); border: 1px solid color-mix(in srgb, var(--accent) 55%, var(--border)); border-radius: var(--radius-sm); font-size: 0.95rem; font-weight: 700; }
  .admin-transfer-btn:hover { background: var(--danger-bg); }
  .close-btn:disabled, .secondary:disabled, .add-player-btn:disabled, .admin-transfer-btn:disabled { opacity: 0.5; }
  .modal-copy { margin: 0; color: var(--text-secondary); font-size: 0.9rem; }
  .modal-actions { display: flex; gap: 0.75rem; justify-content: flex-end; }
  .confirm-add { padding: 0.6rem 1.2rem; background: var(--primary); color: white; border: none; border-radius: var(--radius-sm); font-size: 0.95rem; font-weight: 600; }
  .confirm-add:disabled { opacity: 0.5; }
  .error-inline { color: var(--danger); background: var(--danger-bg); padding: 0.6rem; border-radius: var(--radius-sm); margin: 0; }
  select { width: 100%; padding: 0.6rem; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface); color: var(--text); }
  .section-toggle { display: none; }
  .player-selection { border: 0; padding: 0; min-width: 0; }
  .purchase-details > summary { cursor: pointer; min-height: 44px; padding-block: 0.75rem; font-weight: 650; }
  .mobile-action-bar { display: none; }

  @media (max-width: 520px) {
    .admin-badge, .phase-badge { display: none; }
    header { padding-inline: 0.65rem; }
    .session-tools { grid-template-columns: 1fr; }
    main { padding-bottom: calc(7rem + var(--safe-b)); }
    .collapsible-section { display: flex; flex-direction: column; gap: 0.6rem; }
    .section-toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      min-height: 48px;
      padding: 0.7rem 0.85rem;
      color: var(--text);
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      font-weight: 700;
      text-align: left;
      box-shadow: var(--shadow-sm);
    }
    .section-count, .toggle-symbol { display: grid; place-items: center; min-width: 28px; height: 28px; padding: 0 0.4rem; color: var(--link); background: var(--success-bg); border-radius: 999px; font-size: 0.8rem; }
    .collapsible-content.collapsed { display: none; }
    .actions > button, main > .secondary { display: none; }
    .mobile-action-bar {
      position: fixed;
      inset: auto 0 0;
      z-index: 45;
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: 1fr;
      gap: 0.6rem;
      padding: 0.65rem max(0.8rem, var(--safe-r)) calc(0.65rem + var(--safe-b)) max(0.8rem, var(--safe-l));
      background: color-mix(in srgb, var(--surface-raised) 94%, transparent);
      border-top: 1px solid var(--border);
      box-shadow: 0 -12px 34px rgba(5, 32, 26, 0.16);
      backdrop-filter: blur(18px);
    }
    .mobile-action-bar button { min-height: 50px; padding: 0.65rem 0.8rem; border-radius: var(--radius-sm); font-weight: 750; }
    .mobile-primary { color: white; background: var(--primary); border: 0; }
    .mobile-accent { color: white; background: var(--accent); border: 0; }
    .mobile-secondary { color: var(--text); background: var(--surface-alt); border: 1px solid var(--border); }
    .mobile-action-bar button:disabled { opacity: 0.5; }
  }
</style>
