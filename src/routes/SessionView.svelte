<script>
  import { push } from 'svelte-spa-router'
  import { getSession } from '../lib/services/sessionService.js'
  import { listenBuyins } from '../lib/services/buyinService.js'
  import { getCashouts } from '../lib/services/cashoutService.js'
  import { calculateTransfers, finalizeSession, getSettlements } from '../lib/services/settlementService.js'
  import { auth } from '../lib/auth.js'
  import BuyinForm from '../components/BuyinForm.svelte'
  import PlayerTable from '../components/PlayerTable.svelte'
  import CashoutForm from '../components/CashoutForm.svelte'
  import TransferList from '../components/TransferList.svelte'
  import { sessionToCSV, downloadCSV } from '../lib/utils/csv.js'

  let { params } = $props()

  let session = $state(null)
  let buyins = $state([])
  let cashouts = $state([])
  let settlements = $state([])
  let loading = $state(true)
  let loadError = $state('')
  let phase = $state('active')
  let unsubscribe = $state(null)
  let finalizing = $state(false)
  let finalizeError = $state('')

  let isAdmin = $derived(session && auth.currentUser && session.createdBy === auth.currentUser.uid)
  let isParticipant = $derived(session && auth.currentUser &&
    session.players.some((p) => p.userId === auth.currentUser.uid))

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
    return () => { if (unsubscribe) unsubscribe() }
  })

  async function load() {
    loading = true
    loadError = ''
    try {
      const s = await getSession(params.id)
      session = s
      if (s) {
        const cashData = await getCashouts(params.id)
        cashouts = cashData
        unsubscribe = listenBuyins(params.id, (data) => {
          buyins = data
        })
        if (s.status === 'closed') {
          phase = 'settlement'
          const settData = await getSettlements(params.id)
          settlements = settData
        } else {
          phase = cashData.length > 0 ? 'settlement' : 'active'
        }
      }
    } catch {
      loadError = 'Error al cargar la sesión'
    }
    loading = false
  }

  async function handleCashoutsDone() {
    const cashData = await getCashouts(params.id)
    cashouts = cashData
    phase = 'settlement'
  }

  async function handleFinalize() {
    finalizing = true
    finalizeError = ''
    try {
      await finalizeSession(params.id)
      session = { ...session, status: 'closed' }
      settlements = await getSettlements(params.id)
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
        <BuyinForm
          sessionId={session.id}
          players={session.players}
          addedBy={auth.currentUser.uid}
          onAdded={() => {}}
        />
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
</style>
