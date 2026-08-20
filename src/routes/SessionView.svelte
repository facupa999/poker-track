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
  import { sessionToCSV, downloadCSV } from '../lib/utils/csv.js'

  let { params } = $props()

  let session = $state(null)
  let buyins = $state([])
  let cashouts = $state([])
  let settlements = $state([])
  let loading = $state(true)
  let loadError = $state('')
  let phase = $state('active')
  let unsubscribers = []
  let finalizing = $state(false)
  let finalizeError = $state('')
  let showAddPlayers = $state(false)
  let latePlayers = $state([])
  let addingPlayers = $state(false)
  let addPlayersError = $state('')

  let isAdmin = $derived(session && auth.currentUser && session.createdBy === auth.currentUser.uid)
  let isParticipant = $derived(session && auth.currentUser &&
    session.players.some((p) => p.userId === auth.currentUser.uid))
  let currentPlayer = $derived(session?.players.find((p) => p.userId === auth.currentUser?.uid) || null)
  let guestPlayers = $derived(session?.players.filter((p) => !p.userId) || [])

  let transfers = $derived(calculateTransfers(session?.players || [], buyins, cashouts))

  let transfersWithStatus = $derived(transfers.map((t) => ({
    ...t,
    id: settlements.find((s) => s.fromPlayerId === t.from && s.toPlayerId === t.to)?.id || '',
    status: settlements.find((s) => s.fromPlayerId === t.from && s.toPlayerId === t.to)?.status || 'pending',
  })))

  function handleExport() {
    if (!session) return
    const csv = sessionToCSV({ session, buyins, cashouts, transfers: transfersWithStatus })
    downloadCSV(csv, `${session.name || 'partida'}-${session.id.slice(0, 6)}.csv`)
  }

  $effect(() => {
    load()
    return () => {
      unsubscribers.forEach((unsubscribe) => unsubscribe())
      unsubscribers = []
    }
  })

  function load() {
    loading = true
    loadError = ''
    try {
      unsubscribers = [
        listenSession(params.id, (data) => {
          session = data
          if (data?.status === 'closed') phase = 'settlement'
          loading = false
        }),
        listenBuyins(params.id, (data) => { buyins = data }),
        listenCashouts(params.id, (data) => { cashouts = data }),
        listenSettlements(params.id, (data) => { settlements = data }),
      ]
    } catch {
      loadError = 'Error al cargar la sesión'
    }
    if (loadError) loading = false
  }

  async function handleCashoutsDone() {
    phase = 'settlement'
  }

  async function handleFinalize() {
    finalizing = true
    finalizeError = ''
    try {
      await finalizeSession(params.id)
    } catch (error) {
      finalizeError = error.message || 'No se pudo cerrar la sesiÃ³n'
    } finally {
      finalizing = false
    }
  }

  function canClose() {
    const hasPending = buyins.some((b) => b.status === 'pending')
    return !hasPending
  }

  async function handleAddPlayers() {
    if (latePlayers.length === 0) return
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
    <button onclick={() => push('/')}>←</button>
    <h1>{session?.name || 'Partida'}</h1>
    {#if isAdmin}<span class="admin-badge">admin</span>{/if}
    {#if phase === 'settlement'}<span class="phase-badge">liquidación</span>{/if}
    <button class="export-btn" onclick={handleExport}>CSV</button>
  </header>

  <main>
    {#if loadError}
      <p class="error">{loadError}</p>
    {:else if loading}
      <p class="status">Cargando...</p>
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
      />

      {#if isAdmin && phase === 'active'}
        <button
          class="add-player-btn"
          onclick={() => { latePlayers = []; addPlayersError = ''; showAddPlayers = true }}
        >+ Agregar jugador durante la partida</button>
      {/if}

      {#if phase === 'active' && currentPlayer}
        <BuyinForm
          sessionId={session.id}
          {currentPlayer}
          {guestPlayers}
          adminId={session.createdBy}
          {isAdmin}
          onAdded={() => {}}
        />
      {/if}

      {#if isAdmin && phase === 'active'}
        <div class="actions">
          {#if !canClose()}
            <p class="warning">Hay compras pendientes de confirmar</p>
          {:else}
            <button class="close-btn" onclick={() => phase = 'cashout'}>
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
          addedBy={auth.currentUser.uid}
          onDone={handleCashoutsDone}
        />
        <button class="secondary" onclick={() => phase = 'active'}>Cancelar</button>
      {/if}

      {#if phase === 'settlement'}
        <TransferList
          transfers={transfersWithStatus}
          currentUserId={auth.currentUser.uid}
          {isAdmin}
        />
        {#if isAdmin && session.status === 'active'}
          {#if finalizeError}<p class="warning">{finalizeError}</p>{/if}
          <div class="actions">
            <button class="secondary" onclick={() => phase = 'cashout'} disabled={finalizing}>Editar cash-outs</button>
            <button class="close-btn" onclick={handleFinalize} disabled={finalizing}>
              {finalizing ? 'Cerrando...' : 'Cerrar sesión'}
            </button>
          </div>
        {/if}
      {/if}
    {/if}
  </main>
</div>

{#if showAddPlayers}
  <div
    class="overlay"
    role="presentation"
    onclick={() => !addingPlayers && (showAddPlayers = false)}
    onkeydown={(event) => event.key === 'Escape' && !addingPlayers && (showAddPlayers = false)}
  >
    <div class="modal" role="dialog" aria-modal="true" tabindex="-1" onclick={(event) => event.stopPropagation()} onkeydown={() => {}}>
      <h2>Agregar durante la partida</h2>
      <p>El lugar se sortea al agregarlo. A los jugadores que llegan tarde no se les carga la entrada base.</p>
      <PlayerSelector bind:selectedPlayers={latePlayers} excludedPlayers={session?.players || []} />
      {#if addPlayersError}<p class="error-inline">{addPlayersError}</p>{/if}
      <div class="modal-actions">
        <button class="secondary" onclick={() => showAddPlayers = false} disabled={addingPlayers}>Cancelar</button>
        <button class="confirm-add" onclick={handleAddPlayers} disabled={latePlayers.length === 0 || addingPlayers}>
          {addingPlayers ? 'Agregando...' : 'Agregar'}
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .view { display: flex; flex-direction: column; min-height: 100dvh; }
  header { display: flex; align-items: center; gap: 0.5rem; padding: 0.75rem 1rem; padding-top: calc(0.75rem + var(--safe-t)); background: var(--primary); color: white; }
  header button { background: transparent; border: 1px solid rgba(255,255,255,0.5); color: white; padding: 0.5rem 0.85rem; border-radius: var(--radius-sm); cursor: pointer; font-size: 0.9rem; min-width: 44px; min-height: 44px; display: flex; align-items: center; justify-content: center; }
  header h1 { font-size: 1.1rem; margin: 0; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .admin-badge { font-size: 0.65rem; background: var(--accent); padding: 0.15rem 0.4rem; border-radius: 4px; }
  .phase-badge { font-size: 0.65rem; background: var(--success); padding: 0.15rem 0.4rem; border-radius: 4px; }
  .export-btn { background: transparent; border: 1px solid rgba(255,255,255,0.5); color: white; padding: 0.25rem 0.6rem; border-radius: var(--radius-sm); cursor: pointer; font-size: 0.75rem; min-width: 44px; min-height: 44px; font-weight: 600; }
  main { flex: 1; padding: 1rem; padding-bottom: calc(1rem + var(--safe-b)); display: flex; flex-direction: column; gap: 0.75rem; }
  .status { text-align: center; color: var(--text-secondary); margin-top: 3rem; }
  .error { text-align: center; color: var(--danger); margin-top: 3rem; background: var(--danger-bg); padding: 1rem; border-radius: var(--radius); }
  .actions { display: flex; flex-direction: column; gap: 0.5rem; }
  .warning { font-size: 0.85rem; color: var(--warning); text-align: center; background: var(--warning-bg); padding: 0.5rem; border-radius: var(--radius-sm); }
  .close-btn { padding: 0.75rem; background: var(--accent); color: white; border: none; border-radius: var(--radius-sm); font-size: 1rem; font-weight: 600; cursor: pointer; }
  .secondary { padding: 0.6rem; background: var(--surface-alt); color: var(--text); border: none; border-radius: var(--radius-sm); font-size: 0.95rem; cursor: pointer; }
  .add-player-btn { padding: 0.65rem; background: var(--surface); color: var(--primary); border: 1px solid var(--primary); border-radius: var(--radius-sm); font-size: 0.95rem; font-weight: 600; cursor: pointer; }
  .overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 100; padding: 1rem; }
  .modal { background: var(--surface); border-radius: var(--radius-lg); padding: 1.5rem; width: 100%; max-width: 480px; max-height: 90dvh; overflow-y: auto; display: flex; flex-direction: column; gap: 1rem; }
  .modal h2 { margin: 0; font-size: 1.15rem; }
  .modal p { margin: 0; color: var(--text-secondary); font-size: 0.9rem; }
  .modal-actions { display: flex; gap: 0.75rem; justify-content: flex-end; }
  .confirm-add { padding: 0.6rem 1.2rem; background: var(--primary); color: white; border: none; border-radius: var(--radius-sm); font-size: 0.95rem; font-weight: 600; cursor: pointer; }
  .confirm-add:disabled, .secondary:disabled { opacity: 0.5; }
  .error-inline { color: var(--danger) !important; background: var(--danger-bg); padding: 0.6rem; border-radius: var(--radius-sm); }
</style>
