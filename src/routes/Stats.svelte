<script>
  import { push } from 'svelte-spa-router'
  import { requireUser } from '../lib/auth.js'
  import { listenMonthlyResults } from '../lib/services/statsService.js'
  import { summarizePlayerResults } from '../lib/utils/playerStats.js'
  import { formatMoney, formatSignedMoney } from '../lib/utils/format.js'
  import { userFacingError } from '../lib/utils/errors.js'
  import ResultFilters from '../components/ResultFilters.svelte'
  import ResultDownloadButton from '../components/ResultDownloadButton.svelte'
  import ResultsChart from '../components/ResultsChart.svelte'
  import CachedNotice from '../components/CachedNotice.svelte'
  import MobileNav from '../components/MobileNav.svelte'

  /** @type {ResultRow[]} */
  let sessions = $state([])
  let from = $state('')
  let to = $state('')
  let table = $state('')
  let filters = $derived({ from, to, table })
  let invalidDates = $derived(Boolean(from && to && from > to))
  let visibleLimit = $state(25)
  let stats = $derived(summarizePlayerResults(sessions))
  let loading = $state(true)
  let loadError = $state('')
  let fromCache = $state(false)
  let retryVersion = $state(0)

  $effect(() => {
    retryVersion
    const selected = filters
    loading = !invalidDates
    loadError = ''
    sessions = []
    visibleLimit = 25
    if (invalidDates) return

    return listenMonthlyResults(requireUser().uid, selected, (rows, cached) => {
      sessions = rows
      fromCache = cached
      loading = false
      loadError = ''
    }, (cause) => {
      loadError = userFacingError(cause, 'No se pudieron cargar las estadísticas')
      loading = false
    })
  })

  /** @param {number|null} number */
  function netClass(number) {
    return Number(number) > 0 ? 'pos' : Number(number) < 0 ? 'neg' : ''
  }
</script>

<div class="layout">
  <header>
    <button class="back-button" onclick={() => push('/')}>← Volver</button>
    <h1>Estadísticas</h1>
  </header>

  <main>
    <ResultFilters {sessions} bind:from bind:to bind:table />
    {#if fromCache && !loadError && !loading && !invalidDates}<CachedNotice />{/if}
    {#if loadError}
      <div class="error" role="alert">
        <p>{loadError}</p>
        <button onclick={() => retryVersion++}>Reintentar</button>
      </div>
    {:else if loading}
      <p class="status" role="status">Calculando las estadísticas del período…</p>
    {:else if sessions.length === 0 && !invalidDates}
      <p class="status" role="status">{fromCache ? 'No hay partidas guardadas en este dispositivo.' : from || to || table ? 'No hay partidas para estos filtros.' : 'Todavía no hay partidas cerradas.'}</p>
    {:else if !invalidDates}
      <div class="summary">
        <div class="stat-card total"><span class="stat-label">Resultado neto</span><span class="stat-value {netClass(stats.totalNet)}">{formatSignedMoney(stats.totalNet)}</span></div>
        <div class="stat-card"><span class="stat-label">Partidas jugadas</span><span class="stat-value">{stats.sessionsPlayed}</span></div>
        <div class="stat-card"><span class="stat-label">Ganadas</span><span class="stat-value pos">{stats.profitableSessions}</span></div>
        <div class="stat-card"><span class="stat-label">Compras</span><span class="stat-value">{formatMoney(stats.totalBuyins)}</span></div>
        <div class="stat-card"><span class="stat-label">Fichas al salir</span><span class="stat-value">{formatMoney(stats.totalCashouts)}</span></div>
        <div class="stat-card">
          <span class="stat-label">Mediana por partida</span>
          <span class="stat-value {netClass(stats.medianNet)}">{formatSignedMoney(stats.medianNet ?? 0)}</span>
        </div>
      </div>

      <ResultsChart sessions={stats.sessions} />

      <h2>Detalle por partida</h2>
      <ResultDownloadButton {filters} rows={fromCache ? null : sessions} />
      <div class="session-list">
        {#each stats.sessions.slice(0, visibleLimit) as session (session.sessionId)}
          <button class="session-row" onclick={() => push(`/session/${session.sessionId}`)}>
            <span class="row-name">{session.sessionName}</span>
            <span class="row-meta">
              {session.players} jugadores{session.groupName ? ` · ${session.groupName}` : ''}{session.sessionLocation ? ` · ${session.sessionLocation}` : ''}
            </span>
            <span class="metric"><small>Compras</small><span>{formatMoney(session.buyins)}</span></span>
            <span class="metric"><small>Fichas al salir</small><span>{formatMoney(session.cashouts)}</span></span>
            <span class="metric net {netClass(session.net)}"><small>Resultado</small><span>{formatSignedMoney(session.net)}</span></span>
          </button>
        {/each}
      </div>
      {#if stats.sessions.length > visibleLimit}<button class="load-more" onclick={() => visibleLimit += 25}>Cargar más</button>{/if}
    {/if}
  </main>
  <MobileNav active="stats" />
</div>

<style>
  .layout { display: flex; flex-direction: column; min-height: 100dvh; }
  header { display: flex; align-items: center; gap: 0.75rem; min-height: var(--header-h); padding: 0.75rem clamp(1rem, 4vw, 2.5rem); background: var(--primary); color: white; box-shadow: 0 8px 28px rgba(5, 32, 26, 0.16); }
  header button { background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.22); color: white; padding: 0.5rem 0.85rem; border-radius: var(--radius-sm); min-height: 44px; }
  header button:hover { background: rgba(255,255,255,0.13); border-color: rgba(255,255,255,0.42); }
  header h1 { font-size: 1.15rem; margin: 0; flex: 1; letter-spacing: -0.025em; }
  main { flex: 1; width: min(100%, 980px); margin: 0 auto; padding: clamp(1.5rem, 4vw, 3rem) clamp(1rem, 4vw, 2rem); }
  .status { text-align: center; color: var(--text-secondary); margin-top: 3rem; }
  .error { text-align: center; color: var(--danger); margin-top: 2rem; background: var(--danger-bg); padding: 1rem; border-radius: var(--radius); }
  .error button { margin-top: 0.6rem; padding: 0.45rem 0.8rem; border: 1px solid currentColor; color: inherit; background: transparent; border-radius: var(--radius-sm); }
  .summary { display: grid; grid-template-columns: repeat(5, 1fr); gap: 0.8rem; margin-bottom: 2rem; }
  .stat-card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow-sm); padding: 1rem; display: flex; flex-direction: column; gap: 0.35rem; }
  .stat-card.total { grid-column: 1 / -1; background: linear-gradient(135deg, var(--primary), color-mix(in srgb, var(--primary) 75%, var(--success))); color: white; border-color: transparent; }
  .stat-label { font-size: 0.82rem; color: var(--text-secondary); }
  .stat-card.total .stat-label { color: rgba(255,255,255,0.8); }
  .stat-value { font-size: clamp(1.25rem, 3vw, 1.7rem); font-weight: 780; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
  .pos { color: var(--success); }
  .neg { color: var(--danger); }
  .stat-card.total .pos { color: #bbf7d0; }
  .stat-card.total .neg { color: #fecaca; }
  h2 { font-size: 0.8rem; margin: 0 0 0.75rem; color: var(--text-secondary); font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; }
  .session-list { display: flex; flex-direction: column; gap: 0.65rem; }
  .session-row { display: grid; grid-template-columns: minmax(120px, 1fr) auto repeat(3, minmax(85px, auto)); gap: 0.75rem; align-items: center; width: 100%; padding: 0.95rem 1rem; background: var(--surface); color: var(--text); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow-sm); text-align: left; }
  .session-row:hover { border-color: color-mix(in srgb, var(--link) 45%, var(--border)); box-shadow: var(--shadow); }
  .row-name { font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .row-meta { color: var(--text-secondary); font-size: 0.78rem; overflow-wrap: anywhere; }
  .metric { display: flex; flex-direction: column; align-items: flex-end; gap: 0.1rem; font-size: 0.875rem; font-variant-numeric: tabular-nums; }
  .metric small { color: var(--text-secondary); font-size: 0.75rem; }
  .metric.net { font-weight: 700; }
  .load-more { display: block; margin: 1rem auto; min-height: 44px; padding: 0.6rem 1rem; color: var(--link); background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-sm); }

  @media (max-width: 720px) {
    .layout { padding-bottom: calc(4.8rem + var(--safe-b)); }
    header { padding-inline: 1rem; }
    .back-button { display: none; }
    .summary { grid-template-columns: repeat(2, 1fr); }
    .stat-card:last-child { grid-column: 1 / -1; }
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
