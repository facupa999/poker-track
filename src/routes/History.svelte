<script>
  import { push } from 'svelte-spa-router'
  import { auth } from '../lib/auth.js'
  import { listenHistory } from '../lib/services/sessionService.js'

  let sessions = $state([])
  let loading = $state(true)
  let loadError = $state('')

  $effect(() => {
    loading = true
    loadError = ''
    return listenHistory(auth.currentUser.uid, (data) => {
      sessions = data
      loading = false
    }, (cause) => {
      loading = false
      loadError = cause.message || 'No se pudo cargar el historial'
    })
  })
</script>

<div class="layout">
  <header>
    <button onclick={() => push('/')}>← Volver</button>
    <h1>Historial</h1>
  </header>

  <main>
    {#if loadError}
      <p class="error" role="alert">{loadError}</p>
    {:else if loading}
      <p class="status">Cargando...</p>
    {:else if sessions.length === 0}
      <p class="status">Todavía no hay sesiones cerradas</p>
    {:else}
      <div class="session-list">
        {#each sessions as s}
          <button class="session-card" onclick={() => push(`/session/${s.id}`)}>
            <span class="card-name">{s.name || 'Partida sin nombre'}</span>
            {#if s.location}<span class="card-location">{s.location}</span>{/if}
            <span class="card-meta">
              {s.players.length} jugadores
              {#if s.closedAt?.toDate}
                · {new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short' }).format(s.closedAt.toDate())}
              {/if}
            </span>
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

  .session-list { display: flex; flex-direction: column; gap: 0.5rem; }

  .session-card {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    width: 100%;
    padding: 1rem;
    background: var(--surface);
    border: none;
    border-radius: var(--radius);
    box-shadow: var(--shadow-sm);
    cursor: pointer;
    text-align: left;
    font-size: 1rem;
  }

  .card-name { font-weight: 600; }
  .card-location { font-size: 0.9rem; color: var(--text); }
  .card-meta { font-size: 0.85rem; color: var(--text-secondary); }
</style>
