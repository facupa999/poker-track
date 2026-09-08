<script>
  import { push } from 'svelte-spa-router'
  import { auth } from '../lib/auth.js'
  import { listenPlayerStats } from '../lib/services/statsService.js'
  import { filterPlayerResults, sessionDateKey } from '../lib/utils/playerStats.js'
  import ResultFilters from '../components/ResultFilters.svelte'
  import MobileNav from '../components/MobileNav.svelte'
  import { userFacingError } from '../lib/utils/errors.js'

  let sessions = $state([])
  let loading = $state(true)
  let loadError = $state('')
  let retryVersion = $state(0)
  let visibleLimit = $state(25)
  let from = $state('')
  let to = $state('')
  let location = $state('')
  let filtered = $derived(filterPlayerResults(sessions, { from, to, location }))
  let hasMore = $derived(filtered.length > visibleLimit)
  $effect(() => { from; to; location; visibleLimit = 25 })

  $effect(() => {
    retryVersion
    loading = true
    loadError = ''
    return listenPlayerStats(auth.currentUser.uid, (data) => {
      sessions = data.sessions
      loading = false
    }, (cause) => {
      loading = false
      loadError = userFacingError(cause, 'No se pudo cargar el historial')
    })
  })
</script>

<div class="layout">
  <header>
    <button class="back-button" onclick={() => push('/')}>← Volver</button>
    <h1>Historial</h1>
  </header>

  <main>
    {#if loadError}
      <div class="error" role="alert">
        <p>{loadError}</p>
        <button onclick={() => retryVersion++}>Reintentar</button>
      </div>
    {:else if loading}
      <p class="status">Cargando...</p>
    {:else if sessions.length === 0}
      <p class="status">Todavía no hay sesiones cerradas</p>
    {:else}
      <ResultFilters {sessions} bind:from bind:to bind:location />
      <p class="result-count" role="status">{filtered.length} partida{filtered.length === 1 ? '' : 's'} encontrada{filtered.length === 1 ? '' : 's'}</p>
      {#if filtered.length === 0}<p class="status">No hay partidas para estos filtros.</p>{/if}
      <div class="session-list">
        {#each filtered.slice(0, visibleLimit) as s (s.sessionId)}
          <button class="session-card" onclick={() => push(`/session/${s.sessionId}`)}>
            <span class="card-name">{s.sessionName}</span>
            {#if s.sessionLocation}<span class="card-location">{s.sessionLocation}</span>{/if}
            <span class="card-meta">
              {s.players} jugadores · Cierre: {sessionDateKey(s.closedAt) || 'Fecha no registrada'}
            </span>
            <span class="result" class:positive={s.net > 0} class:negative={s.net < 0}>Tu resultado: {s.net > 0 ? '+' : s.net < 0 ? '−' : ''}${Math.abs(s.net).toLocaleString('es-AR')}</span>
            <span class="card-meta">Compras: ${s.buyins.toLocaleString('es-AR')} · Fichas al salir: ${s.cashouts.toLocaleString('es-AR')}</span>
          </button>
        {/each}
      </div>
      {#if hasMore}<button class="load-more" onclick={() => visibleLimit += 25}>Cargar más</button>{/if}
    {/if}
  </main>
  <MobileNav active="history" />
</div>

<style>
  .layout { display: flex; flex-direction: column; min-height: 100dvh; }

  header {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-height: var(--header-h);
    padding: 0.75rem clamp(1rem, 4vw, 2.5rem);
    background: var(--primary);
    color: white;
    box-shadow: 0 8px 28px rgba(5, 32, 26, 0.16);
  }

  header button {
    background: transparent;
    border: 1px solid rgba(255,255,255,0.22);
    background: rgba(255,255,255,0.06);
    color: white;
    padding: 0.5rem 0.85rem;
    border-radius: var(--radius-sm);
    cursor: pointer;
    font-size: 0.9rem;
    min-width: 44px;
    min-height: 44px;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  header button:hover { background: rgba(255,255,255,0.13); border-color: rgba(255,255,255,0.42); }

  header h1 { font-size: 1.15rem; margin: 0; flex: 1; letter-spacing: -0.025em; }

  main { flex: 1; width: min(100%, 860px); margin: 0 auto; padding: clamp(1.5rem, 4vw, 3rem) clamp(1rem, 4vw, 2rem); }

  .status { text-align: center; color: var(--text-secondary); margin-top: 3rem; }
  .error { text-align: center; color: var(--danger); margin-top: 3rem; background: var(--danger-bg); padding: 1rem; border-radius: var(--radius); }
  .error button, .load-more { margin-top: 0.75rem; min-height: 44px; padding: 0.55rem 1rem; border: 1px solid currentColor; border-radius: var(--radius-sm); color: inherit; background: transparent; }
  .load-more { display: block; margin: 1rem auto 0; color: var(--link); }

  .session-list { display: flex; flex-direction: column; gap: 0.8rem; }

  .session-card {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    width: 100%;
    padding: 1.1rem 1.2rem;
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    box-shadow: var(--shadow-sm);
    cursor: pointer;
    text-align: left;
    font-size: 1rem;
  }

  .session-card:hover { border-color: color-mix(in srgb, var(--link) 45%, var(--border)); box-shadow: var(--shadow); transform: translateY(-1px); }

  .card-name { font-weight: 750; letter-spacing: -0.012em; }
  .card-location { font-size: 0.9rem; color: var(--text); }
  .card-meta { font-size: 0.875rem; color: var(--text-secondary); }
  .result { margin-top: 0.3rem; font-size: 1.12rem; font-weight: 750; font-variant-numeric: tabular-nums; }
  .positive { color: var(--success); }
  .negative { color: var(--danger); }
  .result-count { margin: 0 0 0.75rem; color: var(--text-secondary); font-size: 0.85rem; }

  @media (max-width: 720px) {
    .layout { padding-bottom: calc(4.8rem + var(--safe-b)); }
    header { padding-inline: 1rem; }
    .back-button { display: none; }
  }
</style>
