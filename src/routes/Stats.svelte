<script>
  import { push } from 'svelte-spa-router'
  import { auth } from '../lib/auth.js'
  import { getPlayerStats } from '../lib/services/statsService.js'

  let stats = $state(null)
  let loading = $state(true)
  let loadError = $state('')
  let retryVersion = $state(0)

  $effect(() => {
    retryVersion
    load()
  })

  async function load() {
    loading = true
    loadError = ''
    try {
      stats = await getPlayerStats(auth.currentUser.uid)
    } catch {
      loadError = 'Error al cargar las estadísticas'
    } finally {
      loading = false
    }
  }

  function format(number) {
    return '$' + Number(number).toLocaleString('es-AR')
  }

  function netClass(number) {
    return number > 0 ? 'pos' : number < 0 ? 'neg' : ''
  }
</script>

<div class="layout">
  <header>
    <button onclick={() => push('/')}>← Volver</button>
    <h1>Estadísticas</h1>
  </header>

  <main>
    {#if loadError}
      <div class="error" role="alert">
        <p>{loadError}</p>
        <button onclick={() => retryVersion++}>Reintentar</button>
      </div>
    {:else if loading}
      <p class="status" aria-live="polite">Cargando...</p>
    {:else if !stats || stats.sessionsPlayed === 0}
      <p class="status">Todavía no hay sesiones cerradas</p>
    {:else}
      <div class="summary">
        <div class="stat-card"><span class="stat-label">Partidas jugadas</span><span class="stat-value">{stats.sessionsPlayed}</span></div>
        <div class="stat-card"><span class="stat-label">Ganadas</span><span class="stat-value pos">{stats.profitableSessions}</span></div>
        <div class="stat-card"><span class="stat-label">Total compras</span><span class="stat-value">{format(stats.totalBuyins)}</span></div>
        <div class="stat-card"><span class="stat-label">Total cash-outs</span><span class="stat-value">{format(stats.totalCashouts)}</span></div>
        <div class="stat-card total"><span class="stat-label">Resultado neto</span><span class="stat-value {netClass(stats.totalNet)}">{format(stats.totalNet)}</span></div>
      </div>

      <h2>Detalle por partida</h2>
      <div class="session-list">
        {#each stats.sessions as session}
          <button class="session-row" onclick={() => push(`/session/${session.sessionId}`)}>
            <span class="row-name">{session.sessionName}</span>
            <span class="row-meta">
              {session.players} jugadores{session.sessionLocation ? ` · ${session.sessionLocation}` : ''}
            </span>
            <span class="metric"><small>Compras</small><span>{format(session.buyins)}</span></span>
            <span class="metric"><small>Cash-out</small><span>{format(session.cashouts)}</span></span>
            <span class="metric net {netClass(session.net)}"><small>Neto</small><span>{format(session.net)}</span></span>
          </button>
        {/each}
      </div>
    {/if}
  </main>
</div>

<style>
  .layout { display: flex; flex-direction: column; min-height: 100dvh; }
  header { display: flex; align-items: center; gap: 0.5rem; padding: 0.75rem 1rem; background: var(--primary); color: white; }
  header button { background: transparent; border: 1px solid rgba(255,255,255,0.5); color: white; padding: 0.5rem 0.85rem; border-radius: var(--radius-sm); min-height: 44px; }
  header h1 { font-size: 1.1rem; margin: 0; flex: 1; }
  main { flex: 1; padding: 1rem; }
  .status { text-align: center; color: var(--text-secondary); margin-top: 3rem; }
  .error { text-align: center; color: var(--danger); margin-top: 2rem; background: var(--danger-bg); padding: 1rem; border-radius: var(--radius); }
  .error button { margin-top: 0.6rem; padding: 0.45rem 0.8rem; border: 1px solid currentColor; color: inherit; background: transparent; border-radius: var(--radius-sm); }
  .summary { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.5rem; margin-bottom: 1.5rem; }
  .stat-card { background: var(--surface); border-radius: var(--radius); box-shadow: var(--shadow-sm); padding: 0.75rem; display: flex; flex-direction: column; gap: 0.25rem; }
  .stat-card.total { grid-column: 1 / -1; background: var(--primary); color: white; }
  .stat-label { font-size: 0.8rem; color: var(--text-secondary); }
  .stat-card.total .stat-label { color: rgba(255,255,255,0.8); }
  .stat-value { font-size: 1.2rem; font-weight: 700; }
  .pos { color: var(--success); }
  .neg { color: var(--danger); }
  .stat-card.total .pos { color: #bbf7d0; }
  .stat-card.total .neg { color: #fecaca; }
  h2 { font-size: 0.95rem; margin: 0 0 0.5rem; color: var(--text-secondary); }
  .session-list { display: flex; flex-direction: column; gap: 0.5rem; }
  .session-row { display: grid; grid-template-columns: minmax(120px, 1fr) auto repeat(3, minmax(85px, auto)); gap: 0.75rem; align-items: center; width: 100%; padding: 0.8rem; background: var(--surface); color: var(--text); border: none; border-radius: var(--radius); box-shadow: var(--shadow-sm); text-align: left; }
  .row-name { font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .row-meta { color: var(--text-secondary); font-size: 0.78rem; }
  .metric { display: flex; flex-direction: column; align-items: flex-end; gap: 0.1rem; font-size: 0.85rem; }
  .metric small { color: var(--text-secondary); font-size: 0.68rem; }
  .metric.net { font-weight: 700; }

  @media (max-width: 640px) {
    .session-row { grid-template-columns: repeat(3, 1fr); }
    .row-name { grid-column: 1 / -1; }
    .row-meta { grid-column: 1 / -1; }
    .metric { align-items: flex-start; }
  }

  @media (max-width: 360px) {
    .session-row { grid-template-columns: 1fr; }
    .row-name, .row-meta { grid-column: auto; }
  }
</style>
