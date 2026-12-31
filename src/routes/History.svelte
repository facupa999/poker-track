<script>
  import { push } from 'svelte-spa-router'
  import { requireUser } from '../lib/auth.js'
  import { listenPlayerResults } from '../lib/services/statsService.js'
  import { formatDay, formatMoney, formatSignedMoney } from '../lib/utils/format.js'
  import ResultFilters from '../components/ResultFilters.svelte'
  import ResultDownloadButton from '../components/ResultDownloadButton.svelte'
  import CachedNotice from '../components/CachedNotice.svelte'
  import MobileNav from '../components/MobileNav.svelte'
  import { userFacingError } from '../lib/utils/errors.js'

  /** @type {ResultRow[]} */
  let sessions = $state([])
  let loading = $state(true)
  let loadError = $state('')
  let retryVersion = $state(0)
  let visible = $state(25)
  let hasMore = $state(false)
  let fromCache = $state(false)
  let loadingMore = $state(false)
  let from = $state('')
  let to = $state('')
  let table = $state('')
  let filters = $derived({ from, to, table })
  let invalidDates = $derived(Boolean(from && to && from > to))
  $effect.pre(() => {
    filters
    visible = 25
    sessions = []
    hasMore = false
  })

  $effect(() => {
    retryVersion
    const count = visible
    loading = !invalidDates && count === 25
    loadingMore = !invalidDates && count > 25
    loadError = ''
    if (invalidDates) return
    return listenPlayerResults(requireUser().uid, filters, (page) => {
      sessions = page.rows
      hasMore = page.hasMore
      fromCache = page.fromCache
      loading = false
      loadingMore = false
      loadError = ''
    }, (cause) => {
      loading = false
      loadingMore = false
      loadError = userFacingError(cause, 'No se pudo cargar el historial')
    }, count)
  })
</script>

<div class="layout">
  <header>
    <button class="back-button" onclick={() => push('/')}>← Volver</button>
    <h1>Historial</h1>
  </header>

  <main>
    <ResultFilters {sessions} bind:from bind:to bind:table />
    {#if loadError}
      <div class="error" role="alert">
        <p>{loadError}</p>
        <button onclick={() => retryVersion++}>Reintentar</button>
      </div>
    {/if}
    {#if fromCache && !loadError && !loading && !invalidDates}<CachedNotice />{/if}
    {#if loading}
      <p class="status" role="status">Cargando historial…</p>
    {:else if sessions.length === 0 && !invalidDates}
      {#if !loadError}<p class="status" role="status">{fromCache ? 'No hay partidas guardadas en este dispositivo.' : from || to || table ? 'No hay partidas para estos filtros.' : 'Todavía no hay partidas cerradas.'}</p>{/if}
    {:else if !invalidDates}
      <div class="list-heading">
        <p class="result-count" role="status">{hasMore ? 'Mostrando ' : ''}{sessions.length} partida{sessions.length === 1 ? '' : 's'}</p>
        <ResultDownloadButton {filters} />
      </div>
      <div class="session-list">
        {#each sessions as s (s.sessionId)}
          <button class="session-card" onclick={() => push(`/session/${s.sessionId}`)}>
            <span class="card-name">{s.sessionName}</span>
            {#if s.sessionLocation || s.groupName}<span class="card-location">{[s.sessionLocation, s.groupName].filter(Boolean).join(' · ')}</span>{/if}
            <span class="card-meta">
              {s.players} jugadores · Cierre: {formatDay(s.closedAt) || 'Fecha no registrada'}
            </span>
            {#if s.unrecorded}
              <span class="unrecorded">Sin fichas finales · No cuenta en tus estadísticas</span>
            {:else}
              <span class="result" class:positive={s.net > 0} class:negative={s.net < 0}>Tu resultado: {formatSignedMoney(s.net)}</span>
              <span class="card-meta">Compras: {formatMoney(s.buyins)} · Fichas al salir: {formatMoney(s.cashouts)}</span>
            {/if}
          </button>
        {/each}
      </div>
      {#if hasMore}<button class="load-more" onclick={() => visible += 25} disabled={loadingMore}>{loadingMore ? 'Cargando…' : 'Cargar más'}</button>{/if}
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
  .card-name, .card-location { overflow-wrap: anywhere; }
  .card-location { font-size: 0.9rem; color: var(--text); }
  .card-meta { font-size: 0.875rem; color: var(--text-secondary); }
  .result { margin-top: 0.3rem; font-size: 1.12rem; font-weight: 750; font-variant-numeric: tabular-nums; }
  .unrecorded { margin-top: 0.3rem; font-size: 0.9rem; font-weight: 650; }
  .positive { color: var(--success); }
  .negative { color: var(--danger); }
  .list-heading { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0 0.75rem; }
  .result-count { margin: 0; color: var(--text-secondary); font-size: 0.85rem; }

  @media (max-width: 720px) {
    .layout { padding-bottom: calc(4.8rem + var(--safe-b)); }
    header { padding-inline: 1rem; }
    .back-button { display: none; }
  }
</style>
