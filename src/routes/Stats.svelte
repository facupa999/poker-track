<script>
  import { push } from 'svelte-spa-router'
  import { auth } from '../lib/auth.js'
  import { getPlayerStats } from '../lib/services/statsService.js'

  let stats = $state(null)
  let loading = $state(true)
  let loadError = $state('')

  $effect(() => { load() })

  async function load() {
    loading = true
    loadError = ''
    try {
      stats = await getPlayerStats(auth.currentUser.uid)
    } catch {
      loadError = 'Error al cargar las estadísticas'
    } finally { loading = false }
  }

  function format(n) {
    return '$' + Number(n).toLocaleString()
  }

  function netClass(n) {
    return n > 0 ? 'pos' : n < 0 ? 'neg' : ''
  }
</script>

<div class="layout">
  <header>
    <button onclick={() => push('/')}>← Volver</button>
    <h1>Estadísticas</h1>
  </header>

  <main>
    {#if loadError}
      <p class="error">{loadError}</p>
    {:else if loading}
      <p class="status">Cargando...</p>
    {:else if !stats || stats.sessionsPlayed === 0}
      <p class="status">Todavía no hay sesiones cerradas</p>
    {:else}
      <div class="summary">
        <div class="stat-card">
          <span class="stat-label">Partidas jugadas</span>
          <span class="stat-value">{stats.sessionsPlayed}</span>
        </div>
        <div class="stat-card">
          <span class="stat-label">Ganadas</span>
          <span class="stat-value pos">{stats.profitableSessions}</span>
        </div>
        <div class="stat-card">
          <span class="stat-label">Total compras</span>
          <span class="stat-value">{format(stats.totalBuyins)}</span>
        </div>
        <div class="stat-card">
          <span class="stat-label">Total cashouts</span>
          <span class="stat-value">{format(stats.totalCashouts)}</span>
        </div>
        <div class="stat-card total">
          <span class="stat-label">Resultado neto</span>
          <span class="stat-value {netClass(stats.totalNet)}">{format(stats.totalNet)}</span>
        </div>
      </div>

      <h2>Detalle por partida</h2>
      <div class="session-list">
        {#each stats.sessions as s}
          <button class="session-row" onclick={() => push(`/session/${s.sessionId}`)}>
            <span class="row-name">{s.sessionName}</span>
            <span class="row-meta">{s.players} jug.</span>
            <span class="row-buyins">{format(s.buyins)}</span>
            <span class="row-cashouts">{format(s.cashouts)}</span>
            <span class="row-net {netClass(s.net)}">{format(s.net)}</span>
          </button>
        {/each}
      </div>
    {/if}
  </main>
</div>

<style>
  .layout { display: flex; flex-direction: column; min-height: 100dvh; }

  header {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.75rem 1rem;
    padding-top: calc(0.75rem + var(--safe-t));
    background: var(--primary);
    color: white;
  }

  header button {
    background: transparent;
    border: 1px solid rgba(255,255,255,0.5);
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

  header h1 { font-size: 1.1rem; margin: 0; flex: 1; }

  main { flex: 1; padding: 1rem; }

  .status { text-align: center; color: var(--text-secondary); margin-top: 3rem; }
  .error { text-align: center; color: var(--danger); margin-top: 3rem; background: var(--danger-bg); padding: 1rem; border-radius: var(--radius); }

  .summary {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.5rem;
    margin-bottom: 1.5rem;
  }

  .stat-card {
    background: var(--surface);
    border-radius: var(--radius);
    box-shadow: var(--shadow-sm);
    padding: 0.75rem;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .stat-card.total {
    grid-column: 1 / -1;
    background: var(--primary);
    color: white;
  }

  .stat-label { font-size: 0.8rem; color: var(--text-secondary); }
  .stat-card.total .stat-label { color: rgba(255,255,255,0.8); }
  .stat-value { font-size: 1.25rem; font-weight: 700; }
  .pos { color: var(--success); }
  .neg { color: var(--danger); }
  .stat-card.total .pos { color: #bbf7d0; }
  .stat-card.total .neg { color: #fecaca; }

  h2 { font-size: 0.95rem; margin: 0 0 0.5rem; color: var(--text-secondary); }

  .session-list { display: flex; flex-direction: column; gap: 0.35rem; }

  .session-row {
    display: grid;
    grid-template-columns: 1fr auto auto auto auto;
    gap: 0.5rem;
    align-items: center;
    width: 100%;
    padding: 0.7rem 0.85rem;
    background: var(--surface);
    border: none;
    border-radius: var(--radius);
    box-shadow: var(--shadow-sm);
    cursor: pointer;
    text-align: left;
    font-size: 0.85rem;
  }

  .row-name { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .row-meta { color: var(--text-secondary); font-size: 0.75rem; }
  .row-buyins, .row-cashouts { font-size: 0.8rem; text-align: right; }
  .row-net { font-weight: 700; text-align: right; min-width: 5ch; }
</style>
