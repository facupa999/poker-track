<script>
  import { tick } from 'svelte'
  import { push } from 'svelte-spa-router'
  import { addPlayersToSession, cancelSession, closeWithoutResults, discardPendingPlayers, pendingPlayers, listenSession, removePlayer, setSessionStage, transferSessionAdmin } from '../lib/services/sessionService.js'
  import { listenBuyins } from '../lib/services/buyinService.js'
  import { listenCashouts } from '../lib/services/cashoutService.js'
  import { calculateTransfers, finalizeSession, listenSettlements } from '../lib/services/settlementService.js'
  import { listenAdvancePayments, listenEarlyExits } from '../lib/services/earlyExitService.js'
  import { auth, isGlobalAdmin } from '../lib/auth.js'
  import BuyinForm from '../components/BuyinForm.svelte'
  import PlayerTable from '../components/PlayerTable.svelte'
  import CashoutForm from '../components/CashoutForm.svelte'
  import CashSettlementForm from '../components/CashSettlementForm.svelte'
  import TransferList from '../components/TransferList.svelte'
  import SessionResults from '../components/SessionResults.svelte'
  import PlayerSelector from '../components/PlayerSelector.svelte'
  import InvitePanel from '../components/InvitePanel.svelte'
  import DiscardAttempt from '../components/DiscardAttempt.svelte'
  import Modal from '../components/Modal.svelte'
  import EarlyExitPanel from '../components/EarlyExitPanel.svelte'
  import PendingActions from '../components/PendingActions.svelte'
  import ClosingProgress from '../components/ClosingProgress.svelte'
  import ActivityTimeline from '../components/ActivityTimeline.svelte'
  import { sessionToCSV, downloadCSV } from '../lib/utils/csv.js'
  import { emptySessionReadiness, isSessionReady } from '../lib/utils/sessionReadiness.js'
  import { userFacingError } from '../lib/utils/errors.js'
  import { calculateAverageEntry } from '../lib/utils/playerTotals.js'
  import { daysOpen } from '../lib/utils/daysOpen.js'
  import { formatDateTime, formatDay, formatMoney } from '../lib/utils/format.js'
  import { withPendingGuest } from '../lib/utils/playerOptions.js'
  import { settlementValidationError } from '../../functions/settlement.js'
  import { hasOnlyInitialEntry, playerKey } from '../../functions/sessionPlayers.js'
  import { MAX_CASHOUT_AMOUNT } from '../lib/utils/cashoutAdjustment.js'
  import { readDraft, writeDraft } from '../lib/utils/localDraft.js'

  let { params } = $props()
  let session = $state(/** @type {PokerSession | null} */ (null))
  /** @type {(Buyin & {id: string})[]} */
  let buyins = $state([])
  /** @type {Cashout[]} */
  let cashouts = $state([])
  /** @type {Record<string,string|number>} */
  let cashoutEdits = $state({})
  /** @type {PaymentRecord[]} */
  let settlements = $state([])
  /** @type {ExitRecord[]} */
  let earlyExits = $state([])
  /** @type {PaymentRecord[]} */
  let advancePayments = $state([])
  let readiness = $state(emptySessionReadiness())
  let serverReadiness = $state(emptySessionReadiness())
  /** @type {number | null} */
  let lastSyncedAt = $state(null)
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
  let recoveringPlayers = $state(false)
  /** @type {Player[]} */
  let latePlayers = $state([])
  let lateGuestName = $state('')
  let addingPlayers = $state(false)
  let addPlayersError = $state('')
  let showTransferAdmin = $state(false)
  let newAdminId = $state('')
  let transferringAdmin = $state(false)
  let transferAdminError = $state('')
  let confirmingTransfer = $state(false)
  let showRemovePlayer = $state(false)
  let playerToRemove = $state('')
  let removingPlayer = $state(false)
  let removePlayerError = $state('')
  let showCancelSession = $state(false)
  let cancellingSession = $state(false)
  let cancelSessionError = $state('')
  let showCloseWithoutResults = $state(false)
  let closingWithoutResults = $state(false)
  let closeWithoutResultsError = $state('')
  /** @type {boolean | null} */
  let earlyExitsToggled = $state(null)
  let showAdminTools = $state(false)
  let selectedBuyinPlayer = $state('')
  let showMobileBuyin = $state(false)
  let addingBuyin = $state(false)
  let buyinFeedback = $state('')

  let loading = $derived(!isSessionReady(readiness))
  let canMutate = $derived(online && !loadError && isSessionReady(serverReadiness))
  let syncLabel = $derived(lastSyncedAt ? formatDateTime(new Date(lastSyncedAt)) : '')
  let phase = $derived(session?.status === 'closed' ? 'settlement'
    : session?.status === 'unrecorded' ? 'unrecorded' : (session?.stage || 'active'))
  let currentUserId = $derived(auth.currentUser?.uid ?? '')
  let sessionAdminId = $derived(session?.adminId || session?.createdBy)
  let isSessionAdmin = $derived(Boolean(sessionAdminId && sessionAdminId === auth.currentUser?.uid))
  let isAdmin = $derived(Boolean(session && ($isGlobalAdmin || isSessionAdmin)))
  // Folded on phones, unless the player has to confirm a payment that blocks the closing.
  let showEarlyExits = $derived(earlyExitsToggled ?? (!isAdmin && advancePayments.some((payment) =>
    payment.status === 'pending' && payment.toPlayerId === currentUserId)))
  let isParticipant = $derived(session && auth.currentUser &&
    session.players.some((player) => player.userId === currentUserId))
  let currentPlayer = $derived(session?.players.find((player) =>
    player.userId === auth.currentUser?.uid && (player.state || 'active') === 'active') || null)
  let activePlayers = $derived(session?.players.filter((player) => (player.state || 'active') === 'active') || [])
  let pendingPlayerIds = $derived(buyins
    .filter((buyin) => buyin.status === 'pending')
    .map((buyin) => buyin.playerId))
  let adminCandidates = $derived(activePlayers.filter((player) =>
    player.userId && player.userId !== (session?.adminId || session?.createdBy)))
  let removablePlayers = $derived((session?.players.length ?? 0) > 2 ? activePlayers.filter((player) =>
    playerKey(player) !== sessionAdminId && hasOnlyInitialEntry(playerKey(player), buyins, earlyExits, advancePayments)) : [])
  let hasSettledMovements = $derived([...earlyExits, ...advancePayments]
    .some(({ status }) => ['pending', 'confirmed'].includes(status)))
  let pendingCount = $derived(buyins.filter((buyin) => buyin.status === 'pending' || buyin.cancellationRequest).length
    + [...earlyExits, ...advancePayments].filter(({ status }) => status === 'pending').length)
  let confirmedTotal = $derived(buyins
    .filter((buyin) => buyin.status === 'confirmed')
    .reduce((sum, buyin) => sum + buyin.amount, 0))
  let earlyCashoutTotal = $derived(earlyExits
    .filter((exit) => exit.status === 'confirmed')
    .reduce((sum, exit) => sum + exit.cashoutAmount, 0))
  let hasLatePlayers = $derived(latePlayers.length > 0 || Boolean(lateGuestName.trim()))
  let averageEntry = $derived(calculateAverageEntry((session?.players || []).map((player) =>
    buyins.filter((buyin) => buyin.status === 'confirmed'
      && buyin.playerId === (player.userId || player.playerId || player.displayName))
      .reduce((sum, buyin) => sum + buyin.amount, 0))))
  let calculatedTransfers = $derived(calculateTransfers(session?.players || [], buyins, cashouts, earlyExits, advancePayments))
  let settlementSyncing = $derived(session?.status === 'closed'
    && Number.isInteger(session.settlementCount) && settlements.length !== session.settlementCount)
  let closingValidationError = $derived(session && phase === 'settlement' && session.status === 'active'
    ? settlementValidationError(session.players, buyins, cashouts, earlyExits, advancePayments, { maxAmount: MAX_CASHOUT_AMOUNT }) : '')
  /** @type {Transfer[]} */
  let transfers = $derived(session?.status === 'closed'
    ? settlements.map((settlement) => ({
        id: settlement.id,
        status: settlement.status,
        method: settlement.method,
        from: settlement.fromPlayerId,
        to: settlement.toPlayerId,
        amount: settlement.amount,
      }))
    : calculatedTransfers)
  let playersById = $derived(new Map((session?.players || []).map((player) => [playerKey(player), player])))
  let cashoutDraftKey = $derived(isAdmin && session && session.id === params.id && phase === 'cashout'
    ? `pokertrack:cashout:${auth.currentUser?.uid}:${session.id}` : '')
  let cashoutDraftVersion = $derived(session?.stageChangedAt?.toMillis?.() ?? 0)
  let transfersWithStatus = $derived(transfers.map((transfer) => {
    const payer = playersById.get(transfer.from)
    const recipient = playersById.get(transfer.to)
    return {
      ...transfer,
      fromName: playerLabel(payer),
      toName: playerLabel(recipient),
      fromDisplayName: payer?.displayName || 'Jugador',
      toDisplayName: recipient?.displayName || 'Jugador',
      fromSeatNumber: payer?.seatNumber,
      toSeatNumber: recipient?.seatNumber,
      id: transfer.id || '',
      status: transfer.status || 'pending',
    }
  }))

  /** @param {Player | undefined} player */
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

  $effect.pre(() => {
    const stored = cashoutDraftKey ? readDraft(cashoutDraftKey) : null
    cashoutEdits = stored?.version === cashoutDraftVersion ? stored.edits : {}
  })

  $effect(() => {
    if (cashoutDraftKey) {
      writeDraft(cashoutDraftKey, Object.keys(cashoutEdits).length
        ? { version: cashoutDraftVersion, edits: $state.snapshot(cashoutEdits) } : null)
    }
  })

  $effect(() => {
    if (phase !== 'active') showMobileBuyin = false
  })

  // Each stage starts with its own content, so the page goes back to the top.
  let shownStage = ''
  $effect(() => {
    if (!session || loading) return
    const stage = `${session.id}:${session.status}:${phase}`
    if (shownStage && shownStage !== stage) window.scrollTo({ top: 0 })
    shownStage = stage
  })

  $effect(() => {
    if (!buyinFeedback) return
    const timer = setTimeout(() => buyinFeedback = '', 6000)
    return () => clearTimeout(timer)
  })

  /** Amounts typed on this device. The invalid ones travel as null, which discards their saved draft. */
  function typedCashouts() {
    return Object.fromEntries(Object.entries(cashoutEdits).map(([id, raw]) => {
      const amount = Number(raw)
      const valid = raw !== '' && Number.isSafeInteger(amount) && amount >= 0 && amount <= MAX_CASHOUT_AMOUNT
      return [id, valid ? amount : null]
    }))
  }

  function clearCashoutDraft() {
    const key = `pokertrack:cashout:${auth.currentUser?.uid}:${params.id}`
    writeDraft(key, null)
    cashoutEdits = {}
  }

  $effect(() => {
    retryVersion
    // Retry the subscriptions when the ID token confirms global access.
    $isGlobalAdmin
    const sessionId = params.id
    showAddPlayers = false
    showRemovePlayer = false
    showCancelSession = false
    showCloseWithoutResults = false
    recoveringPlayers = Boolean(pendingPlayers(sessionId))
    session = null
    buyins = []
    cashouts = []
    settlements = []
    earlyExits = []
    advancePayments = []
    loadError = ''
    readiness = emptySessionReadiness()
    serverReadiness = emptySessionReadiness()
    selectedBuyinPlayer = ''
    showMobileBuyin = false
    buyinFeedback = ''
    const syncKey = `pokertrack:session-sync:${auth.currentUser?.uid}:${sessionId}`
    lastSyncedAt = readDraft(syncKey)

    /** @param {string} source @param {import('firebase/firestore').SnapshotMetadata} metadata */
    const receive = (source, metadata) => {
      readiness = { ...readiness, [source]: true }
      serverReadiness = { ...serverReadiness, [source]: !metadata.fromCache && !metadata.hasPendingWrites }
      if (isSessionReady(serverReadiness)) {
        lastSyncedAt = Date.now()
        writeDraft(syncKey, lastSyncedAt)
      }
    }

    /** @param {string} source @returns {ErrorHandler} */
    const fail = (source) => (cause) => {
      readiness = { ...readiness, [source]: false }
      serverReadiness = { ...serverReadiness, [source]: false }
      if (cause?.code !== 'permission-denied') loadError = 'No se pudieron cargar todos los datos de la partida.'
      else loadError = isParticipant ? 'Ya no participás de esta partida.' : 'La partida no existe o no tenés permiso para verla.'
    }
    /** @type {(() => void)[]} */
    const childUnsubscribers = []
    let childListenersStarted = false
    const sessionUnsubscribe = listenSession(sessionId, (data, metadata) => {
      if (metadata.fromCache && (!data || !lastSyncedAt)) return
      session = data
      receive('session', metadata)
      if (!data) {
        readiness = Object.fromEntries(Object.keys(readiness).map((key) => [key, true]))
        return
      }
      if (childListenersStarted) return
      childListenersStarted = true
      childUnsubscribers.push(
        listenBuyins(sessionId, (items, meta) => {
          buyins = items
          receive('buyins', meta)
        }, fail('buyins')),
        listenCashouts(sessionId, (items, meta) => {
          cashouts = items
          receive('cashouts', meta)
        }, fail('cashouts')),
        listenSettlements(sessionId, (items, meta) => {
          settlements = items
          receive('settlements', meta)
        }, fail('settlements')),
        listenEarlyExits(sessionId, (items, meta) => {
          earlyExits = items
          receive('earlyExits', meta)
        }, fail('earlyExits')),
        listenAdvancePayments(sessionId, (items, meta) => {
          advancePayments = items
          receive('advancePayments', meta)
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

  /** @param {string} stage */
  async function changeStage(stage) {
    if (!session || !canMutate || stageChanging || finalizing) return
    stageChanging = true
    stageError = ''
    try {
      const draftEdits = stage === 'active' && phase === 'cashout' ? typedCashouts() : undefined
      await setSessionStage({ sessionId: session.id, stage, draftEdits })
      if (draftEdits) clearCashoutDraft()
      showReopenConfirm = false
    } catch (cause) {
      stageError = userFacingError(cause, 'No se pudo cambiar la etapa de la partida')
    } finally {
      stageChanging = false
    }
  }

  function openReopen() {
    stageError = ''
    showReopenConfirm = true
  }

  function openCloseWithoutResults() {
    closeWithoutResultsError = ''
    showCloseWithoutResults = true
  }

  async function handleCloseWithoutResults() {
    if (closingWithoutResults || !session || !canMutate) return
    closingWithoutResults = true
    closeWithoutResultsError = ''
    try {
      await closeWithoutResults({ sessionId: session.id, draftEdits: typedCashouts() })
      clearCashoutDraft()
      showCloseWithoutResults = false
    } catch (error) {
      closeWithoutResultsError = userFacingError(error, 'No se pudo cerrar la partida')
    } finally {
      closingWithoutResults = false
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
    return canMutate && pendingCount === 0
  }

  function canFinalize() {
    return canClose() && !loading && !closingValidationError
  }

  function openAddPlayers() {
    const pending = pendingPlayers(params.id)
    recoveringPlayers = Boolean(pending)
    latePlayers = pending || []
    lateGuestName = ''
    addPlayersError = ''
    showAddPlayers = true
  }

  function discardPlayers() {
    discardPendingPlayers(params.id)
    recoveringPlayers = false
    addPlayersError = ''
  }

  async function handleAddPlayers() {
    if (addingPlayers || !hasLatePlayers || !session || !canMutate) return
    addingPlayers = true
    addPlayersError = ''
    latePlayers = withPendingGuest(latePlayers, lateGuestName)
    lateGuestName = ''
    try {
      const players = recoveringPlayers ? pendingPlayers(session.id) : $state.snapshot(latePlayers)
      if (players) await addPlayersToSession({ sessionId: session.id, players })
      latePlayers = []
      showAddPlayers = false
    } catch (error) {
      addPlayersError = userFacingError(error, 'No se pudieron agregar los jugadores')
    } finally {
      recoveringPlayers = Boolean(pendingPlayers(params.id))
      addingPlayers = false
    }
  }

  async function handleRemovePlayer() {
    if (removingPlayer || !playerToRemove || !session || !canMutate) return
    removingPlayer = true
    removePlayerError = ''
    try {
      await removePlayer({ sessionId: session.id, playerId: playerToRemove })
      showRemovePlayer = false
    } catch (error) {
      removePlayerError = userFacingError(error, 'No se pudo quitar al jugador')
    } finally {
      removingPlayer = false
    }
  }

  async function handleCancelSession() {
    if (cancellingSession || !session || !canMutate) return
    cancellingSession = true
    cancelSessionError = ''
    try {
      await cancelSession(session.id)
      showCancelSession = false
    } catch (error) {
      cancelSessionError = userFacingError(error, 'No se pudo anular la partida')
    } finally {
      cancellingSession = false
    }
  }

  async function handleTransferAdmin() {
    if (!newAdminId || !session || !canMutate) return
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

  /** @param {Player} player */
  async function startBuyin(player) {
    selectedBuyinPlayer = player.userId || player.playerId || player.displayName
    if (matchMedia('(max-width: 520px)').matches) {
      showMobileBuyin = true
      return
    }
    await tick()
    document.getElementById('buyin-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    const target = document.querySelector('#buyin-section .quick-amount, #buyin-amount')
    if (target instanceof HTMLElement) target.focus({ preventScroll: true })
  }
</script>

{#snippet closeBlocker(/** @type {string} */ id)}
  {#if !canMutate}
    <p {id} class="close-blocker">Esperá que la partida se sincronice para continuar el cierre.</p>
  {:else if pendingCount > 0}
    <p {id} class="close-blocker">Resolvé las solicitudes pendientes antes de continuar el cierre.</p>
  {/if}
{/snippet}

<div class="view">
  <header>
    <button aria-label="Volver al dashboard" onclick={() => push('/')}>←</button>
    <div class="title-group">
      <h1>{session?.name || 'Partida'}</h1>
      {#if session?.location}<span>{session.location}</span>{/if}
    </div>
    {#if isAdmin}<span class="admin-badge">{$isGlobalAdmin ? 'Admin global' : 'Admin'}</span>{/if}
    {#if phase !== 'active'}<span class="phase-badge">{session?.status === 'active' ? 'Cierre en curso' : 'Cerrada'}</span>{/if}
    {#if session?.status !== 'cancelled'}
      <button class="export-btn" aria-label="Descargar datos de la partida en CSV" onclick={handleExport} disabled={loading || settlementSyncing}>CSV</button>
    {/if}
  </header>

  <main>
    {#if !online && session}
      <p class="offline" role="status">Estás sin conexión. Podés consultar los datos guardados. {#if syncLabel}Última sincronización {syncLabel}.{/if}</p>
    {:else if online && !canMutate && !loadError && session}
      <p class="offline" role="status">Sincronizando la partida. {#if syncLabel}Última sincronización {syncLabel}.{/if}</p>
    {/if}
    {#if stageError && !showReopenConfirm}<p class="warning" role="alert">{stageError}</p>{/if}
    {#if buyinFeedback}<p class="buyin-feedback" role="status">{buyinFeedback}</p>{/if}
    {#if loadError}
      <div class="error" role="alert">
        <p>{loadError}</p>
        <button onclick={() => retryVersion++}>Reintentar</button>
      </div>
    {:else if loading && !online && !session}
      <p class="status" role="status">Esta partida todavía no está disponible sin conexión.</p>
    {:else if loading}
      <p class="status" aria-live="polite">Cargando todos los datos de la partida...</p>
    {:else if !session}
      <p class="status">Partida no encontrada</p>
    {:else if !isParticipant && !isAdmin}
      <p class="status">No participás de esta partida</p>
    {:else if session.status === 'cancelled'}
      <div class="ended-session">
        <h2>Esta partida fue anulada</h2>
        <p>No cuenta para el historial ni para las estadísticas.</p>
        <button class="confirm-add" onclick={() => push('/')}>Volver al inicio</button>
      </div>
    {:else}
      {@const currentSession = session}
      {#if phase === 'unrecorded'}
        <div class="ended-session">
          <h2>Cerrada sin fichas finales</h2>
          <p>Nadie anotó con cuánto terminó cada jugador. No tiene resultados ni pagos y no cuenta en las estadísticas.</p>
          {#if isAdmin}
            <button class="confirm-add" onclick={openReopen} disabled={!canMutate || stageChanging}>Cargar las fichas finales</button>
          {/if}
        </div>
      {:else if phase === 'active' && daysOpen(session) > 0}
        <section class="old-session" aria-label="Partida sin cerrar">
          <p>
            <strong>Abierta desde el {formatDay(session.createdAt)}.</strong>
            {isAdmin
              ? 'Si ya terminó, iniciá el cierre y cargá las fichas finales. Si nadie las anotó, cerrala sin resultados.'
              : `Si estás jugando otra, buscala en el inicio antes de cargar compras. Esta la cierra ${session.adminDisplayName || 'el admin'}.`}
          </p>
          {#if isAdmin}
            <button class="secondary" onclick={openCloseWithoutResults} disabled={!canMutate || stageChanging}>Cerrar sin fichas finales</button>
          {/if}
        </section>
      {/if}
      {#if isAdmin && session.status === 'active' && phase === 'active'}
        <PendingActions {buyins} {earlyExits} {advancePayments} players={session.players} disabled={!canMutate || stageChanging} />
      {/if}
      {#if phase === 'settlement'}
        {#if session.status === 'closed'}
          <p class="closed-note">Partida cerrada{session.closedAt ? ` el ${formatDay(session.closedAt)}` : ''}</p>
        {:else}
          <ClosingProgress step={3} />
        {/if}
        {#snippet cashAction()}
          {#key currentSession.id}
            <CashSettlementForm
              closedAtMs={currentSession.closedAt?.toMillis() ?? null}
              sessionId={currentSession.id}
              players={currentSession.players}
              transfers={transfersWithStatus}
              {currentUserId}
              {isAdmin}
              disabled={!canMutate || settlementSyncing || stageChanging}
            />
          {/key}
        {/snippet}
        <TransferList
          sessionId={session.id}
          transfers={transfersWithStatus}
          {currentUserId}
          {isAdmin}
          disabled={!canMutate || settlementSyncing || stageChanging}
          syncing={settlementSyncing}
          preliminary={session.status !== 'closed'}
          sessionName={session.name}
          cashAction={session.status === 'closed' ? cashAction : undefined}
        />
        <SessionResults players={session.players} {buyins} {cashouts} {earlyExits} {currentUserId} preliminary={session.status !== 'closed'} />
        {#if isAdmin && session.status === 'active'}
          {#if finalizeError}<p class="warning" role="alert">{finalizeError}</p>{/if}
          {#if closingValidationError}<p class="warning" role="alert">{closingValidationError}</p>{/if}
          {#if advancePayments.some((payment) => payment.status === 'pending')}
            <p class="warning">Confirmá o cancelá los pagos anticipados pendientes antes de cerrar.</p>
          {/if}
          <div class="actions">
            <button class="secondary" onclick={openReopen} disabled={!canMutate || finalizing || stageChanging}>Corregir compras</button>
            <button class="secondary edit-cashouts" onclick={() => changeStage('cashout')} disabled={!canMutate || finalizing || stageChanging}>Editar fichas finales</button>
            <button class="close-btn" onclick={requestFinalize} disabled={finalizing || stageChanging || !canFinalize()}>
              {finalizing ? 'Cerrando...' : 'Cerrar partida'}
            </button>
          </div>
        {:else if isAdmin}
          <button class="secondary" onclick={openReopen} disabled={!canMutate || settlementSyncing || stageChanging}>Corregir compras</button>
          {#key session.id}
            <InvitePanel sessionId={session.id} players={session.players} disabled={!canMutate || settlementSyncing || stageChanging} />
          {/key}
        {/if}
      {:else if phase === 'cashout' && !isAdmin}
        <ClosingProgress step={1} />
      {/if}
      {#if !isAdmin && phase !== 'active' && session.status === 'active'}
        <p class="offline" role="status">El admin está cerrando la partida. Las nuevas compras y salidas están pausadas.</p>
      {/if}
      {#if isAdmin && phase === 'cashout'}
        <div id="cashout-section" tabindex="-1">
          <CashoutForm
            sessionId={session.id}
            players={activePlayers}
            {cashouts}
            draft={session.cashoutDraft}
            bind:edits={cashoutEdits}
            expectedTotal={confirmedTotal - earlyCashoutTotal}
            disabled={stageChanging}
            saveDisabled={!canMutate || stageChanging}
            onDone={clearCashoutDraft}
          />
        </div>
        <button class="secondary closing-option" onclick={openReopen} disabled={!canMutate || stageChanging}>Cancelar cierre</button>
        {#if cashouts.length === 0}
          <button class="secondary closing-option" onclick={openCloseWithoutResults} disabled={!canMutate || stageChanging}>Cerrar sin fichas finales</button>
        {/if}
      {/if}
      {#snippet playerTable()}
        <PlayerTable
        players={currentSession.players}
        {buyins}
        {currentUserId}
        {isAdmin}
        disabled={!canMutate}
        onBuyin={phase === 'active' ? startBuyin : undefined}
        />
      {/snippet}
      {#if phase === 'settlement' || (phase === 'cashout' && isAdmin)}
        <details class="purchase-details"><summary>Detalle de compras</summary>{@render playerTable()}</details>
      {:else}
        {@render playerTable()}
      {/if}

      {#if phase === 'active' || earlyExits.length > 0 || advancePayments.length > 0}
        <section class="collapsible-section">
          <button
            class="section-toggle"
            aria-expanded={showEarlyExits}
            onclick={() => earlyExitsToggled = !showEarlyExits}
          >
            <span>Salidas anticipadas</span>
            <span class="section-count">{earlyExits.length}</span>
          </button>
          <div class="collapsible-content" class:collapsed={!showEarlyExits}>
            <EarlyExitPanel
              {isSessionAdmin}
              sessionId={session.id}
              players={session.players}
              {earlyExits}
              {advancePayments}
              {currentUserId}
              {isAdmin}
              inPlay={phase === 'active' && session.status === 'active'}
              disabled={!canMutate}
            />
          </div>
        </section>
      {/if}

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
                disabled={!canMutate}
                onclick={openAddPlayers}
              >{recoveringPlayers ? 'Verificar jugadores agregados' : '+ Agregar jugador durante la partida'}</button>
              <button
                class="admin-transfer-btn"
                disabled={!canMutate || adminCandidates.length === 0}
                onclick={() => {
                  newAdminId = adminCandidates[0]?.userId || ''
                  transferAdminError = ''
                  confirmingTransfer = false
                  showTransferAdmin = true
                }}
              >Cambiar admin</button>
              {#key session.id}
                <InvitePanel sessionId={session.id} players={session.players} canInvite disabled={!canMutate || stageChanging} />
              {/key}
              <button
                class="danger-tool"
                disabled={!canMutate}
                onclick={() => {
                  playerToRemove = ''
                  removePlayerError = ''
                  showRemovePlayer = true
                }}
              >Quitar jugador</button>
              <button
                class="danger-tool"
                disabled={!canMutate}
                onclick={() => {
                  cancelSessionError = ''
                  showCancelSession = true
                }}
              >Anular partida</button>
            </div>
          </div>
        </section>
      {/if}

      {#if phase === 'active' && (currentPlayer || (isAdmin && activePlayers.length > 0))}
        {#snippet buyinForm(/** @type {boolean} */ dialog)}
          <BuyinForm
            sessionId={currentSession.id}
            {currentPlayer}
            players={activePlayers}
            {isAdmin}
            {pendingPlayerIds}
            {averageEntry}
            bind:selectedPlayer={selectedBuyinPlayer}
            bind:busy={addingBuyin}
            hasPending={buyins.some((buyin) => buyin.playerId === currentPlayer?.userId && buyin.status === 'pending')}
            {dialog}
            disabled={!canMutate}
            onAdded={(/** @type {string} */ message) => {
              if (dialog) {
                buyinFeedback = message
                showMobileBuyin = false
              }
            }}
            onClose={() => showMobileBuyin = false}
          />
        {/snippet}
        {#if showMobileBuyin}
          <Modal title={isAdmin ? 'Agregar compra' : 'Cargar mi compra'} onClose={() => showMobileBuyin = false} closeDisabled={addingBuyin}>
            {@render buyinForm(true)}
          </Modal>
        {:else}
          <div id="buyin-section">{@render buyinForm(false)}</div>
        {/if}
      {/if}

      {#if isAdmin && phase === 'active'}
        <div class="actions start-closing">
          <button class="close-btn" onclick={() => changeStage('cashout')} disabled={!canClose() || stageChanging}
            aria-describedby={!canClose() ? 'desktop-close-blocker' : undefined}>
            {stageChanging ? 'Preparando cierre...' : 'Iniciar cierre'}
          </button>
          {@render closeBlocker('desktop-close-blocker')}
        </div>
      {/if}

      <ActivityTimeline {session} {buyins} {cashouts} {earlyExits} {advancePayments} {settlements} />
    {/if}
  </main>

  {#if !loading && session && session.status !== 'cancelled' && (
    (phase === 'active' && (currentPlayer || isAdmin)) ||
    (phase === 'settlement' && isAdmin)
  )}
    <div class="mobile-action-bar" role="group" aria-label="Acciones principales">
      {#if phase === 'active'}
        {#if currentPlayer || (isAdmin && activePlayers.length > 0)}
          <button class="mobile-primary" aria-haspopup="dialog" onclick={() => { selectedBuyinPlayer = ''; buyinFeedback = ''; showMobileBuyin = true }}
            disabled={!canMutate}>Nueva compra</button>
        {/if}
        {#if isAdmin}
          <button class="mobile-accent" onclick={() => changeStage('cashout')} disabled={!canClose() || stageChanging}
            aria-describedby={!canClose() ? 'mobile-close-blocker' : undefined}>
            {stageChanging ? 'Preparando...' : 'Iniciar cierre'}
          </button>
          {@render closeBlocker('mobile-close-blocker')}
        {/if}
      {:else if phase === 'settlement' && isAdmin}
        <button class="mobile-secondary" onclick={openReopen} disabled={!canMutate || settlementSyncing || finalizing || stageChanging}>Corregir compras</button>
        {#if session.status === 'active'}
          <button class="mobile-accent" onclick={requestFinalize} disabled={finalizing || stageChanging || !canFinalize()}>
            {finalizing ? 'Cerrando...' : 'Cerrar partida'}
          </button>
        {/if}
      {/if}
    </div>
  {/if}
</div>

{#if showAddPlayers}
  <Modal title="Agregar durante la partida" onClose={() => showAddPlayers = false} closeDisabled={addingPlayers}>
    <p class="modal-copy">El lugar se sortea al agregarlo. A quienes llegan tarde no se les carga la entrada base.</p>
    {#if recoveringPlayers}
      <p role="status">El último intento quedó sin confirmar. Reintentá para verificar el alta sin duplicar jugadores.</p>
      <DiscardAttempt disabled={addingPlayers} onDiscard={discardPlayers}
        warning="Revisá antes si los jugadores ya figuran en la mesa. Descartar solo borra el intento de este dispositivo y no quita a nadie de la partida." />
    {/if}
    <fieldset class="player-selection" disabled={addingPlayers || recoveringPlayers}>
      <PlayerSelector bind:selectedPlayers={latePlayers} bind:guestName={lateGuestName} excludedPlayers={session?.players || []} />
    </fieldset>
    {#if addPlayersError}<p class="error-inline" role="alert">{addPlayersError}</p>{/if}
    <div class="modal-actions">
      <button class="secondary" onclick={() => showAddPlayers = false} disabled={addingPlayers}>Cancelar</button>
      <button class="confirm-add" onclick={handleAddPlayers} disabled={!hasLatePlayers || addingPlayers || !canMutate}>
        {addingPlayers ? 'Agregando...' : recoveringPlayers ? 'Reintentar alta' : 'Agregar'}
      </button>
    </div>
  </Modal>
{/if}

{#if showRemovePlayer}
  {@const candidate = removablePlayers.find((player) => playerKey(player) === playerToRemove)}
  <Modal title="Quitar jugador" onClose={() => showRemovePlayer = false} closeDisabled={removingPlayer}>
    {#if removablePlayers.length > 0}
      <p class="modal-copy">Para quien no vino o se agregó por error. Se anula su entrada inicial y la partida no cuenta en sus estadísticas.</p>
      <label for="remove-player">Jugador a quitar</label>
      <select id="remove-player" bind:value={playerToRemove} disabled={removingPlayer}>
        <option value="">Elegí un jugador</option>
        {#each removablePlayers as player}
          <option value={playerKey(player)}>{playerLabel(player)}</option>
        {/each}
      </select>
      <p class="modal-copy">Quien ya recompró se retira desde Salidas anticipadas.</p>
    {:else if (session?.players.length ?? 0) <= 2}
      <p class="modal-copy">La partida necesita al menos dos jugadores. Si no se jugó, podés anularla.</p>
    {:else}
      <p class="modal-copy">Todos ya tienen movimientos en la partida. Para que alguien se retire, usá Salidas anticipadas.</p>
    {/if}
    {#if removePlayerError}<p class="error-inline" role="alert">{removePlayerError}</p>{/if}
    <div class="modal-actions">
      <button class="secondary" onclick={() => showRemovePlayer = false} disabled={removingPlayer}>Volver</button>
      {#if removablePlayers.length > 0}
        <button class="close-btn" onclick={handleRemovePlayer} disabled={!candidate || removingPlayer || !canMutate}>
          {removingPlayer ? 'Quitando...' : candidate ? `Quitar a ${candidate.displayName}` : 'Quitar'}
        </button>
      {/if}
    </div>
  </Modal>
{/if}

{#if showCancelSession}
  <Modal title="Anular partida" onClose={() => showCancelSession = false} closeDisabled={cancellingSession}>
    {#if hasSettledMovements}
      <p class="modal-copy">Esta partida ya tiene salidas o pagos registrados. Cerrala normalmente para no perder esas cuentas.</p>
    {:else}
      <p class="modal-copy">Usalo si la creaste por error o no se jugó. Se descartan las compras por {formatMoney(confirmedTotal)} y deja de aparecer para los {session?.players.length} jugadores. No cuenta para el historial ni para las estadísticas.</p>
      <p class="modal-copy"><strong>No se puede deshacer.</strong></p>
    {/if}
    {#if cancelSessionError}<p class="error-inline" role="alert">{cancelSessionError}</p>{/if}
    <div class="modal-actions">
      <button class="secondary" onclick={() => showCancelSession = false} disabled={cancellingSession}>Volver</button>
      {#if !hasSettledMovements}
        <button class="close-btn" onclick={handleCancelSession} disabled={cancellingSession || !canMutate}>
          {cancellingSession ? 'Anulando...' : 'Anular partida'}
        </button>
      {/if}
    </div>
  </Modal>
{/if}

{#if showCloseWithoutResults}
  <Modal title="Cerrar sin fichas finales" onClose={() => showCloseWithoutResults = false} closeDisabled={closingWithoutResults}>
    <p class="modal-copy">Para partidas que ya se jugaron y nadie anotó con cuánto terminó cada jugador. Queda en el historial de todos, sin resultados ni pagos, y no cuenta en las estadísticas.</p>
    {#if hasSettledMovements}
      <p class="modal-copy">Las salidas y los pagos anticipados siguen a la vista en la partida, pero tampoco suman.</p>
    {/if}
    {#if pendingCount > 0}
      <p class="modal-copy">{pendingCount === 1 ? 'Hay una solicitud sin resolver y va a quedar' : `Hay ${pendingCount} solicitudes sin resolver y van a quedar`} como pendiente.</p>
    {/if}
    <p class="modal-copy">Si las fichas aparecen, podés reabrirla y cargarlas.</p>
    {#if closeWithoutResultsError}<p class="error-inline" role="alert">{closeWithoutResultsError}</p>{/if}
    <div class="modal-actions">
      <button class="secondary" onclick={() => showCloseWithoutResults = false} disabled={closingWithoutResults}>Volver</button>
      <button class="close-btn" onclick={handleCloseWithoutResults} disabled={closingWithoutResults || !canMutate}>
        {closingWithoutResults ? 'Cerrando...' : 'Cerrar sin fichas finales'}
      </button>
    </div>
  </Modal>
{/if}

{#if showFinalizeConfirm}
  <Modal title="Confirmar cierre definitivo" onClose={() => showFinalizeConfirm = false} closeDisabled={finalizing}>
    <p class="modal-copy">El pozo de {formatMoney(confirmedTotal)} queda liquidado con {transfersWithStatus.length} {transfersWithStatus.length === 1 ? 'transferencia' : 'transferencias'}. Al cerrar, cada jugador puede ver y registrar sus pagos.</p>
    <div class="modal-actions">
      <button class="secondary" onclick={() => showFinalizeConfirm = false} disabled={finalizing}>Volver</button>
      <button class="close-btn" onclick={confirmFinalize} disabled={finalizing || stageChanging || !canFinalize()}>Confirmar cierre</button>
    </div>
  </Modal>
{/if}

{#if showReopenConfirm}
  {@const closing = session?.status === 'active'}
  <Modal title={closing ? 'Cancelar el cierre' : 'Reabrir partida cerrada'} onClose={() => showReopenConfirm = false} closeDisabled={stageChanging}>
    {#if phase === 'unrecorded'}
      <p class="modal-copy">La partida vuelve a estar activa. Iniciá el cierre, cargá las fichas de cada jugador y cerrala de nuevo para que cuente en las estadísticas.</p>
    {:else}
      <p class="modal-copy">{closing ? 'La partida vuelve a estar en juego. ' : ''}Podés corregir compras y salidas. Los montos válidos de fichas finales se conservarán como borrador para el próximo cierre.</p>
    {/if}
    {#if session?.status === 'closed'}
      {@const paid = transfersWithStatus.filter((transfer) => transfer.status === 'paid')}
      {@const pending = transfersWithStatus.filter((transfer) => transfer.status === 'pending')}
      <dl class="reopen-impact">
        <div><dt>Pagos registrados que se conservan</dt><dd>{paid.length} · {formatMoney(paid.reduce((sum, transfer) => sum + transfer.amount, 0))}</dd></div>
        <div><dt>Pagos pendientes que se recalculan</dt><dd>{pending.length} · {formatMoney(pending.reduce((sum, transfer) => sum + transfer.amount, 0))}</dd></div>
      </dl>
      {#if pending.length}
        <p class="modal-copy">Tienen saldos pendientes {Array.from(new Map(pending.flatMap((transfer) => [
          [transfer.from, transfer.fromName], [transfer.to, transfer.toName],
        ])).values()).join(', ')}.</p>
      {/if}
      <p class="modal-copy">El próximo cierre tendrá en cuenta los pagos registrados. Los jugadores verán la nueva liquidación cuando vuelvas a cerrar.</p>
    {/if}
    {#if stageError}<p class="error-inline" role="alert">{stageError}</p>{/if}
    <div class="modal-actions">
      <button class="secondary" onclick={() => showReopenConfirm = false} disabled={stageChanging}>{closing ? 'Seguir con el cierre' : 'Dejarla cerrada'}</button>
      <button class="confirm-add" onclick={() => changeStage('active')} disabled={stageChanging || !canMutate || settlementSyncing}>
        {#if closing}{stageChanging ? 'Cancelando...' : 'Cancelar el cierre'}{:else}{stageChanging ? 'Reabriendo...' : 'Reabrir partida'}{/if}
      </button>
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
        <button class="confirm-add" onclick={handleTransferAdmin} disabled={!newAdminId || transferringAdmin || !canMutate}>
          {transferringAdmin ? 'Transfiriendo...' : 'Confirmar transferencia'}
        </button>
      {:else}
        <button class="confirm-add" onclick={() => confirmingTransfer = true} disabled={!newAdminId || !canMutate}>Continuar</button>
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
  .phase-badge { background: rgba(255,255,255,0.16); }
  .export-btn { font-size: 0.75rem; font-weight: 600; }
  .export-btn:disabled { opacity: 0.5; }
  main { flex: 1; width: min(100%, 860px); margin: 0 auto; padding: clamp(1rem, 3vw, 2rem); padding-bottom: calc(2rem + var(--safe-b)); display: flex; flex-direction: column; gap: 0.9rem; }
  .status { text-align: center; color: var(--text-secondary); margin-top: 3rem; }
  .error { text-align: center; color: var(--danger); margin-top: 2rem; background: var(--danger-bg); padding: 1rem; border-radius: var(--radius); }
  .error button { margin-top: 0.65rem; border: 1px solid currentColor; background: transparent; color: inherit; padding: 0.45rem 0.8rem; border-radius: var(--radius-sm); }
  .offline { margin: 0; padding: 0.6rem; border-radius: var(--radius-sm); color: var(--warning-text); background: var(--warning-bg); text-align: center; font-size: 0.85rem; }
  .buyin-feedback { position: sticky; top: 0.5rem; z-index: 5; margin: 0; padding: 0.6rem; color: var(--success); background: linear-gradient(var(--success-bg), var(--success-bg)) var(--surface); border: 1px solid currentColor; border-radius: var(--radius-sm); box-shadow: var(--shadow-sm); }
  .closed-note { color: var(--text-secondary); font-size: 0.85rem; }
  .old-session { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem 1rem; padding: 0.85rem 1rem; color: var(--warning-text); background: var(--warning-bg); border-radius: var(--radius); }
  .old-session p { flex: 1 1 18rem; margin: 0; font-size: 0.88rem; line-height: 1.45; }
  .old-session button { flex: 0 1 auto; padding-inline: 1rem; }
  .ended-session { display: flex; flex-direction: column; align-items: center; gap: 0.75rem; margin-top: 2rem; padding: 2rem 1rem; text-align: center; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); }
  .ended-session h2 { font-size: 1.2rem; }
  .ended-session p { color: var(--text-secondary); }
  .actions { display: flex; flex-direction: column; gap: 0.5rem; }
  .close-blocker { margin: 0; color: var(--warning-text); text-align: center; font-size: 0.82rem; }
  .warning { font-size: 0.85rem; color: var(--warning-text); text-align: center; background: var(--warning-bg); padding: 0.5rem; border-radius: var(--radius-sm); }
  #cashout-section { display: flex; flex-direction: column; gap: 0.9rem; scroll-margin-block-start: 0.8rem; }
  .close-btn { min-height: 48px; padding: 0.75rem; background: var(--accent); color: white; border: none; border-radius: var(--radius-sm); font-size: 1rem; font-weight: 700; box-shadow: 0 7px 18px color-mix(in srgb, var(--accent) 22%, transparent); }
  .close-btn:hover { background: var(--accent-hover); }
  .secondary { min-height: 46px; padding: 0.6rem; background: var(--surface-alt); color: var(--text); border: 1px solid var(--border); border-radius: var(--radius-sm); font-size: 0.95rem; }
  .secondary:hover { background: var(--chip-bg); }
  .add-player-btn { min-height: 46px; padding: 0.65rem; background: var(--surface); color: var(--link); border: 1px solid color-mix(in srgb, var(--link) 55%, var(--border)); border-radius: var(--radius-sm); font-size: 0.95rem; font-weight: 700; }
  .add-player-btn:hover { background: var(--success-bg); }
  .session-tools { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; }
  .admin-transfer-btn { min-height: 46px; padding: 0.65rem; background: var(--surface-alt); color: var(--link); border: 1px solid var(--border); border-radius: var(--radius-sm); font-size: 0.95rem; font-weight: 700; }
  .admin-transfer-btn:hover { background: var(--chip-bg); }
  .danger-tool { min-height: 46px; padding: 0.65rem; background: var(--surface); color: var(--danger); border: 1px solid color-mix(in srgb, var(--danger) 55%, var(--border)); border-radius: var(--radius-sm); font-size: 0.95rem; font-weight: 700; }
  .danger-tool:hover { background: var(--danger-bg); }
  .close-btn:disabled, .secondary:disabled, .add-player-btn:disabled, .admin-transfer-btn:disabled, .danger-tool:disabled { opacity: 0.5; }
  .modal-copy { margin: 0; color: var(--text-secondary); font-size: 0.9rem; }
  .modal-actions { display: flex; gap: 0.75rem; flex-wrap: wrap; justify-content: flex-end; }
  .confirm-add { min-height: 44px; padding: 0.6rem 1.2rem; background: var(--primary); color: white; border: none; border-radius: var(--radius-sm); font-size: 0.95rem; font-weight: 600; }
  .confirm-add:disabled { opacity: 0.5; }
  .error-inline { color: var(--danger); background: var(--danger-bg); padding: 0.6rem; border-radius: var(--radius-sm); margin: 0; }
  select { width: 100%; padding: 0.6rem; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface); color: var(--text); }
  .section-toggle { display: none; }
  .player-selection { border: 0; padding: 0; min-width: 0; }
  .purchase-details > summary { cursor: pointer; min-height: 48px; padding: 0.75rem 1rem; font-weight: 700; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); }
  .purchase-details[open] > summary { margin-bottom: 0.6rem; }
  .mobile-action-bar { display: none; }
  .reopen-impact { display: grid; gap: 0.55rem; margin: 0; padding: 0.75rem; border-radius: var(--radius-sm); background: var(--surface-alt); }
  .reopen-impact div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.35rem 0.8rem; font-size: 0.87rem; }
  .reopen-impact dd { margin: 0; font-weight: 700; }

  @media (max-width: 520px) {
    .admin-badge, .phase-badge { display: none; }
    header { padding-inline: 0.65rem; }
    .session-tools { grid-template-columns: 1fr; }
    .view:has(.mobile-action-bar) main { padding-bottom: calc(10rem + var(--safe-b)); }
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
    .actions > button:not(.edit-cashouts), main > .secondary:not(.closing-option), .actions.start-closing, #buyin-section { display: none; }
    .mobile-action-bar {
      position: fixed;
      inset: auto 0 0;
      z-index: 45;
      display: flex;
      flex-wrap: wrap;
      gap: 0.6rem;
      padding: 0.65rem max(0.8rem, var(--safe-r)) calc(0.65rem + var(--safe-b)) max(0.8rem, var(--safe-l));
      background: color-mix(in srgb, var(--surface-raised) 94%, transparent);
      border-top: 1px solid var(--border);
      box-shadow: 0 -12px 34px rgba(5, 32, 26, 0.16);
      backdrop-filter: blur(18px);
    }
    .mobile-action-bar button { flex: 1 1 7.5rem; min-height: 50px; padding: 0.65rem 0.8rem; border-radius: var(--radius-sm); font-weight: 750; }
    .mobile-action-bar .close-blocker { flex-basis: 100%; }
    .mobile-primary { color: white; background: var(--primary); border: 0; }
    .mobile-accent { color: white; background: var(--accent); border: 0; }
    .mobile-secondary { color: var(--text); background: var(--surface-alt); border: 1px solid var(--border); }
    .mobile-action-bar button:disabled { opacity: 0.5; }
  }
</style>
