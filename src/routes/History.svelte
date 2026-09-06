<script>
  import { push } from 'svelte-spa-router'
  import { auth } from '../lib/auth.js'
  import { listenHistory } from '../lib/services/sessionService.js'
  import MobileNav from '../components/MobileNav.svelte'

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
    <button class="back-button" onclick={() => push('/')}>← Volver</button>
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

  @media (max-width: 720px) {
    .layout { padding-bottom: calc(4.8rem + var(--safe-b)); }
    header { padding-inline: 1rem; }
    .back-button { display: none; }
  }
</style>
