<script>
  import { push } from 'svelte-spa-router'
  import { addPlayersToSession, listenSession } from '../lib/services/sessionService.js'
  import { listenBuyins } from '../lib/services/buyinService.js'
  import { listenCashouts } from '../lib/services/cashoutService.js'
  import { calculateTransfers, finalizeSession, listenSettlements } from '../lib/services/settlementService.js'
  import { auth } from '../lib/auth.js'
  import BuyinForm from '../components/BuyinForm.svelte'
  import PlayerTable from '../components/PlayerTable.svelte'
  import CashoutForm from '../components/CashoutForm.svelte'
  import TransferList from '../components/TransferList.svelte'
  import PlayerSelector from '../components/PlayerSelector.svelte'
  import Modal from '../components/Modal.svelte'
  import { sessionToCSV, downloadCSV } from '../lib/utils/csv.js'
  import { emptySessionReadiness, isSessionReady } from '../lib/utils/sessionReadiness.js'

  let { params } = $props()
  let session = $state(null)
  let buyins = $state([])
  let cashouts = $state([])
  let settlements = $state([])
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

  let loading = $derived(!isSessionReady(readiness))
  let isAdmin = $derived(session && auth.currentUser && session.createdBy === auth.currentUser.uid)
  let isParticipant = $derived(session && auth.currentUser &&
    session.players.some((player) => player.userId === auth.currentUser.uid))
  let currentPlayer = $derived(session?.players.find((player) => player.userId === auth.currentUser?.uid) || null)
  let guestPlayers = $derived(session?.players.filter((player) => !player.userId) || [])
  let confirmedTotal = $derived(buyins
    .filter((buyin) => buyin.status === 'confirmed')
    .reduce((sum, buyin) => sum + buyin.amount, 0))
  let transfers = $derived(calculateTransfers(session?.players || [], buyins, cashouts))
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
    ]
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe())
  })

  function handleExport() {
    if (!session || loading) return
    const csv = sessionToCSV({ session, buyins, cashouts, transfers: transfersWithStatus })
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
    return online && !buyins.some((buyin) => buyin.status === 'pending')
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

      {#if isAdmin && phase === 'active'}
        <button
          class="add-player-btn"
          disabled={!online}
          onclick={() => { latePlayers = []; addPlayersError = ''; showAddPlayers = true }}
        >+ Agregar jugador durante la partida</button>
      {/if}

      {#if phase === 'active' && currentPlayer}
        <BuyinForm
          sessionId={session.id}
          {currentPlayer}
          {guestPlayers}
          {isAdmin}
          hasPending={buyins.some((buyin) => buyin.playerId === currentPlayer.userId && buyin.status === 'pending')}
          disabled={!online}
          onAdded={() => {}}
        />
      {/if}

      {#if isAdmin && phase === 'active'}
        <div class="actions">
          {#if buyins.some((buyin) => buyin.status === 'pending')}
            <p class="warning">Hay compras pendientes de confirmar</p>
          {:else}
            <button class="close-btn" onclick={() => phase = 'cashout'} disabled={!canClose()}>
              Finalizar sesión
            </button>
          {/if}
        </div>
      {/if}

      {#if isAdmin && phase === 'cashout'}
        <CashoutForm
          sessionId={session.id}
          players={session.players}
          {cashouts}
          expectedTotal={confirmedTotal}
          disabled={!online}
          onDone={() => phase = 'settlement'}
        />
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
          <div class="actions">
            <button class="secondary" onclick={() => phase = 'cashout'} disabled={finalizing}>Editar cash-outs</button>
            <button class="close-btn" onclick={handleFinalize} disabled={finalizing || !online}>
              {finalizing ? 'Cerrando...' : 'Cerrar sesión'}
            </button>
          </div>
        {/if}
      {/if}
    {/if}
  </main>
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

<style>
  .view { display: flex; flex-direction: column; min-height: 100dvh; }
  header { display: flex; align-items: center; gap: 0.5rem; padding: 0.75rem 1rem; background: var(--primary); color: white; }
  header button { background: transparent; border: 1px solid rgba(255,255,255,0.55); color: white; padding: 0.5rem 0.75rem; border-radius: var(--radius-sm); min-width: 44px; min-height: 44px; display: grid; place-items: center; }
  .title-group { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 0.1rem; }
  .title-group h1 { font-size: 1.05rem; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .title-group span { font-size: 0.75rem; color: rgba(255,255,255,0.8); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .admin-badge, .phase-badge { font-size: 0.65rem; padding: 0.15rem 0.4rem; border-radius: 4px; }
  .admin-badge { background: var(--accent); }
  .phase-badge { background: var(--success); }
  .export-btn { font-size: 0.75rem; font-weight: 600; }
  .export-btn:disabled { opacity: 0.5; }
  main { flex: 1; padding: 1rem; padding-bottom: calc(1rem + var(--safe-b)); display: flex; flex-direction: column; gap: 0.75rem; }
  .status { text-align: center; color: var(--text-secondary); margin-top: 3rem; }
  .error { text-align: center; color: var(--danger); margin-top: 2rem; background: var(--danger-bg); padding: 1rem; border-radius: var(--radius); }
  .error button { margin-top: 0.65rem; border: 1px solid currentColor; background: transparent; color: inherit; padding: 0.45rem 0.8rem; border-radius: var(--radius-sm); }
  .offline { margin: 0; padding: 0.6rem; border-radius: var(--radius-sm); color: var(--warning-text); background: var(--warning-bg); text-align: center; font-size: 0.85rem; }
  .actions { display: flex; flex-direction: column; gap: 0.5rem; }
  .warning { font-size: 0.85rem; color: var(--warning-text); text-align: center; background: var(--warning-bg); padding: 0.5rem; border-radius: var(--radius-sm); }
  .close-btn { padding: 0.75rem; background: var(--accent); color: white; border: none; border-radius: var(--radius-sm); font-size: 1rem; font-weight: 600; }
  .secondary { padding: 0.6rem; background: var(--surface-alt); color: var(--text); border: none; border-radius: var(--radius-sm); font-size: 0.95rem; }
  .add-player-btn { padding: 0.65rem; background: var(--surface); color: var(--link); border: 1px solid var(--link); border-radius: var(--radius-sm); font-size: 0.95rem; font-weight: 600; }
  .close-btn:disabled, .secondary:disabled, .add-player-btn:disabled { opacity: 0.5; }
  .modal-copy { margin: 0; color: var(--text-secondary); font-size: 0.9rem; }
  .modal-actions { display: flex; gap: 0.75rem; justify-content: flex-end; }
  .confirm-add { padding: 0.6rem 1.2rem; background: var(--primary); color: white; border: none; border-radius: var(--radius-sm); font-size: 0.95rem; font-weight: 600; }
  .confirm-add:disabled { opacity: 0.5; }
  .error-inline { color: var(--danger); background: var(--danger-bg); padding: 0.6rem; border-radius: var(--radius-sm); margin: 0; }

  @media (max-width: 520px) {
    .admin-badge, .phase-badge { display: none; }
    header { padding-inline: 0.65rem; }
  }
</style>
