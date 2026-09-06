<script>
  import { push } from 'svelte-spa-router'
  import { addPlayersToSession, listenSession, transferSessionAdmin } from '../lib/services/sessionService.js'
  import { listenBuyins } from '../lib/services/buyinService.js'
  import { listenCashouts } from '../lib/services/cashoutService.js'
  import { calculateTransfers, finalizeSession, listenSettlements } from '../lib/services/settlementService.js'
  import { listenAdvancePayments, listenEarlyExits } from '../lib/services/earlyExitService.js'
  import { auth } from '../lib/auth.js'
  import BuyinForm from '../components/BuyinForm.svelte'
  import PlayerTable from '../components/PlayerTable.svelte'
  import CashoutForm from '../components/CashoutForm.svelte'
  import TransferList from '../components/TransferList.svelte'
  import PlayerSelector from '../components/PlayerSelector.svelte'
  import Modal from '../components/Modal.svelte'
  import EarlyExitPanel from '../components/EarlyExitPanel.svelte'
  import { sessionToCSV, downloadCSV } from '../lib/utils/csv.js'
  import { emptySessionReadiness, isSessionReady } from '../lib/utils/sessionReadiness.js'

  let { params } = $props()
  let session = $state(null)
  let buyins = $state([])
  let cashouts = $state([])
  let settlements = $state([])
  let earlyExits = $state([])
  let advancePayments = $state([])
  let readiness = $state(emptySessionReadiness())
  let loadError = $state('')
  let retryVersion = $state(0)
  let online = $state(navigator.onLine)
  let phase = $state('active')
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
  let showEarlyExits = $state(false)
  let showAdminTools = $state(false)

  let loading = $derived(!isSessionReady(readiness))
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
  let calculatedTransfers = $derived(calculateTransfers(session?.players || [], buyins, cashouts, earlyExits, advancePayments))
  let transfers = $derived(session?.status === 'closed' && settlements.length > 0
    ? settlements.map((settlement) => ({
        from: settlement.fromPlayerId,
        fromName: session.players.find((player) => (player.userId || player.playerId || player.displayName) === settlement.fromPlayerId)?.displayName || 'Jugador',
        to: settlement.toPlayerId,
        toName: session.players.find((player) => (player.userId || player.playerId || player.displayName) === settlement.toPlayerId)?.displayName || 'Jugador',
        amount: settlement.amount,
      }))
    : calculatedTransfers)
  let transfersWithStatus = $derived(transfers.map((transfer) => ({
    ...transfer,
    id: settlements.find((settlement) => settlement.fromPlayerId === transfer.from && settlement.toPlayerId === transfer.to)?.id || '',
    status: settlements.find((settlement) => settlement.fromPlayerId === transfer.from && settlement.toPlayerId === transfer.to)?.status || 'pending',
  })))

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
    retryVersion
    const sessionId = params.id
    session = null
    buyins = []
    cashouts = []
    settlements = []
    earlyExits = []
    advancePayments = []
    phase = 'active'
    loadError = ''
    readiness = emptySessionReadiness()

    const fail = (source) => (cause) => {
      readiness = { ...readiness, [source]: false }
      loadError = cause?.code === 'permission-denied'
        ? 'No tenés permiso para ver esta partida.'
        : 'No se pudieron cargar todos los datos de la partida.'
    }
    const unsubscribers = [
      listenSession(sessionId, (data) => {
        session = data
        if (data?.status === 'closed') phase = 'settlement'
        readiness = { ...readiness, session: true }
      }, fail('session')),
      listenBuyins(sessionId, (data) => {
        buyins = data
        readiness = { ...readiness, buyins: true }
      }, fail('buyins')),
      listenCashouts(sessionId, (data) => {
        cashouts = data
        readiness = { ...readiness, cashouts: true }
      }, fail('cashouts')),
      listenSettlements(sessionId, (data) => {
        settlements = data
        readiness = { ...readiness, settlements: true }
      }, fail('settlements')),
      listenEarlyExits(sessionId, (data) => {
        earlyExits = data
        readiness = { ...readiness, earlyExits: true }
      }, fail('earlyExits')),
      listenAdvancePayments(sessionId, (data) => {
        advancePayments = data
        readiness = { ...readiness, advancePayments: true }
      }, fail('advancePayments')),
    ]
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe())
  })

  function handleExport() {
    if (!session || loading) return
    const csv = sessionToCSV({ session, buyins, cashouts, earlyExits, advancePayments, transfers: transfersWithStatus })
    downloadCSV(csv, `partida-${session.id.slice(0, 8)}.csv`)
  }

  async function handleFinalize() {
    finalizing = true
    finalizeError = ''
    try {
      await finalizeSession(params.id)
    } catch (error) {
      finalizeError = error.message || 'No se pudo cerrar la sesión'
    } finally {
      finalizing = false
    }
  }

  function canClose() {
    return online
      && !buyins.some((buyin) => buyin.status === 'pending')
      && !earlyExits.some((exit) => exit.status === 'pending')
  }

  function canFinalize() {
    return canClose() && !advancePayments.some((payment) => payment.status === 'pending')
  }

  async function handleAddPlayers() {
    if (latePlayers.length === 0 || !session || !online) return
    addingPlayers = true
    addPlayersError = ''
    try {
      await addPlayersToSession({ sessionId: session.id, players: latePlayers })
      latePlayers = []
      showAddPlayers = false
    } catch (error) {
      addPlayersError = error.message || 'No se pudieron agregar los jugadores'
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
      newAdminId = ''
    } catch (error) {
      transferAdminError = error.message || 'No se pudo transferir la administración'
    } finally {
      transferringAdmin = false
    }
  }

  function scrollToSection(id) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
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
    {#if phase === 'settlement'}<span class="phase-badge">liquidación</span>{/if}
    <button class="export-btn" onclick={handleExport} disabled={loading}>CSV</button>
  </header>

  <main>
    {#if !online}<p class="offline" role="status">Estás sin conexión. Los cambios están deshabilitados hasta reconectar.</p>{/if}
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
      <PlayerTable
        players={session.players}
        {buyins}
        currentUserId={auth.currentUser.uid}
        {isAdmin}
        disabled={!online}
      />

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
            disabled={!online || session.status !== 'active'}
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
            hasPending={buyins.some((buyin) => buyin.playerId === currentPlayer?.userId && buyin.status === 'pending')}
            disabled={!online}
            onAdded={() => {}}
          />
        </div>
      {/if}

      {#if isAdmin && phase === 'active'}
        <div class="actions">
          {#if buyins.some((buyin) => buyin.status === 'pending')}
            <p class="warning">Hay compras pendientes de confirmar</p>
          {:else}
            {#if earlyExits.some((exit) => exit.status === 'pending')}
              <p class="warning">Hay salidas pendientes de confirmar</p>
            {/if}
            <button class="close-btn" onclick={() => phase = 'cashout'} disabled={!canClose()}>
              Finalizar sesión
            </button>
          {/if}
        </div>
      {/if}

      {#if isAdmin && phase === 'cashout'}
        <div id="cashout-section">
          <CashoutForm
            sessionId={session.id}
            players={activePlayers}
            {cashouts}
            expectedTotal={confirmedTotal - earlyCashoutTotal}
            disabled={!online}
            onDone={() => phase = 'settlement'}
          />
        </div>
        <button class="secondary" onclick={() => phase = 'active'}>Cancelar</button>
      {/if}

      {#if phase === 'settlement'}
        <TransferList
          transfers={transfersWithStatus}
          currentUserId={auth.currentUser.uid}
          {isAdmin}
          disabled={!online}
        />
        {#if isAdmin && session.status === 'active'}
          {#if finalizeError}<p class="warning" role="alert">{finalizeError}</p>{/if}
          {#if advancePayments.some((payment) => payment.status === 'pending')}
            <p class="warning">Confirmá o cancelá los pagos anticipados pendientes antes de cerrar.</p>
          {/if}
          <div class="actions">
            <button class="secondary" onclick={() => phase = 'cashout'} disabled={finalizing}>Editar cash-outs</button>
            <button class="close-btn" onclick={handleFinalize} disabled={finalizing || !canFinalize()}>
              {finalizing ? 'Cerrando...' : 'Cerrar sesión'}
            </button>
          </div>
        {/if}
      {/if}
    {/if}
  </main>

  {#if !loading && session && (
    (phase === 'active' && (currentPlayer || isAdmin)) ||
    (phase === 'cashout' && isAdmin) ||
    (phase === 'settlement' && isAdmin && session.status === 'active')
  )}
    <div class="mobile-action-bar" aria-label="Acciones principales">
      {#if phase === 'active'}
        {#if currentPlayer || (isAdmin && activePlayers.length > 0)}
          <button class="mobile-primary" onclick={() => scrollToSection('buyin-section')}>Nueva compra</button>
        {/if}
        {#if isAdmin}
          <button class="mobile-accent" onclick={() => phase = 'cashout'} disabled={!canClose()}>Finalizar</button>
        {/if}
      {:else if phase === 'cashout' && isAdmin}
        <button class="mobile-secondary" onclick={() => phase = 'active'}>Volver</button>
        <button class="mobile-primary" onclick={() => scrollToSection('cashout-section')}>Completar cash-outs</button>
      {:else if phase === 'settlement' && isAdmin && session.status === 'active'}
        <button class="mobile-secondary" onclick={() => phase = 'cashout'} disabled={finalizing}>Editar</button>
        <button class="mobile-accent" onclick={handleFinalize} disabled={finalizing || !canFinalize()}>
          {finalizing ? 'Cerrando...' : 'Cerrar sesión'}
        </button>
      {/if}
    </div>
  {/if}
</div>

{#if showAddPlayers}
  <Modal title="Agregar durante la partida" onClose={() => showAddPlayers = false} closeDisabled={addingPlayers}>
    <p class="modal-copy">El lugar se sortea al agregarlo. A quienes llegan tarde no se les carga la entrada base.</p>
    <PlayerSelector bind:selectedPlayers={latePlayers} excludedPlayers={session?.players || []} />
    {#if addPlayersError}<p class="error-inline" role="alert">{addPlayersError}</p>{/if}
    <div class="modal-actions">
      <button class="secondary" onclick={() => showAddPlayers = false} disabled={addingPlayers}>Cancelar</button>
      <button class="confirm-add" onclick={handleAddPlayers} disabled={latePlayers.length === 0 || addingPlayers || !online}>
        {addingPlayers ? 'Agregando...' : 'Agregar'}
      </button>
    </div>
  </Modal>
{/if}

{#if showTransferAdmin}
  <Modal title="Cambiar admin" onClose={() => showTransferAdmin = false} closeDisabled={transferringAdmin}>
    <p class="modal-copy">El jugador elegido obtiene el rol inmediatamente.</p>
    <label for="new-admin">Nuevo admin</label>
    <select id="new-admin" bind:value={newAdminId} disabled={transferringAdmin}>
      {#each adminCandidates as player}
        <option value={player.userId}>{player.displayName}</option>
      {/each}
    </select>
    {#if transferAdminError}<p class="error-inline" role="alert">{transferAdminError}</p>{/if}
    <div class="modal-actions">
      <button class="secondary" onclick={() => showTransferAdmin = false} disabled={transferringAdmin}>Cancelar</button>
      <button class="confirm-add" onclick={handleTransferAdmin} disabled={!newAdminId || transferringAdmin || !online}>
        {transferringAdmin ? 'Transfiriendo...' : 'Transferir rol'}
      </button>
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
