<script>
  import { push } from 'svelte-spa-router'
  import { logout, auth } from '../lib/auth.js'
  import { listenActiveSessions, createSession } from '../lib/services/sessionService.js'
  import PlayerSelector from '../components/PlayerSelector.svelte'
  import { toggleTheme, getTheme } from '../lib/theme.js'

  let dark = $state(getTheme() === 'dark')

  let sessions = $state([])
  let loading = $state(true)
  let error = $state('')
  let showModal = $state(false)
  let sessionName = $state('')
  let selectedPlayers = $state([])
  let creating = $state(false)

  $effect(() => {
    loading = true
    error = ''
    return listenActiveSessions(auth.currentUser.uid, (data) => {
      sessions = data
      loading = false
    }, (cause) => {
      loading = false
      error = cause.message || 'No se pudieron cargar las partidas activas'
    })
  })

  async function handleCreate() {
    if (selectedPlayers.length === 0) return
    creating = true
    error = ''
    try {
      const id = await createSession({
        name: sessionName,
        adminDisplayName: auth.currentUser.displayName || 'Jugador',
        players: selectedPlayers,
      })
      showModal = false
      sessionName = ''
      selectedPlayers = []
      push(`/session/${id}`)
    } catch (cause) {
      error = cause.message || 'No se pudo crear la partida'
    } finally { creating = false }
  }
</script>

<div class="layout">
  <header>
    <h1>Poker Track</h1>
    <div class="header-actions">
      <button class="btn-outline" onclick={() => push('/history')}>Historial</button>
      <button class="btn-outline" onclick={() => push('/stats')}>Stats</button>
      <button class="btn-outline" onclick={() => push('/profile')}>Perfil</button>
      <button
        class="btn-outline theme-btn"
        onclick={() => { toggleTheme(); dark = getTheme() === 'dark' }}
        title={dark ? 'Modo claro' : 'Modo oscuro'}
      >{dark ? '☀️' : '🌙'}</button>
      <button class="btn-outline" onclick={async () => { await logout(); push('/login') }}>Salir</button>
    </div>
  </header>

  <main>
    <h2>Partidas activas</h2>

    {#if error}
      <p class="error">{error}</p>
    {:else if loading}
      <p class="empty-state">Cargando...</p>
    {:else if sessions.length === 0}
      <div class="empty-state">
        <p>No tenés partidas activas</p>
        <p class="sub">Creá una nueva o esperá que te inviten</p>
      </div>
    {:else}
      <div class="session-list">
        {#each sessions as s}
          <button class="session-card" onclick={() => push(`/session/${s.id}`)}>
            <span class="card-name">{s.name || 'Partida sin nombre'}</span>
            <span class="card-meta">
              {s.players.length} jugadores · Admin: {s.adminDisplayName || 'Jugador'}
              {#if s.createdAt?.toDate}
                · {new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short' }).format(s.createdAt.toDate())}
              {/if}
            </span>
          </button>
        {/each}
      </div>
    {/if}
  </main>

  <button class="fab" onclick={() => { showModal = true; sessionName = ''; selectedPlayers = [] }}>+</button>
</div>

{#if showModal}
  <div class="overlay" role="presentation" onclick={() => showModal = false} onkeydown={(e) => e.key === 'Escape' && (showModal = false)}>
    <div class="modal" role="dialog" aria-modal="true" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={() => {}}>
      <h2>Nueva partida</h2>
      <input type="text" bind:value={sessionName} placeholder="Nombre de la partida (opcional)" />
      <p class="creation-note">Al crearla se sortean los lugares y se carga automáticamente la entrada base a cada jugador.</p>
      <PlayerSelector bind:selectedPlayers />
      <div class="modal-actions">
        <button class="btn-secondary" onclick={() => showModal = false}>Cancelar</button>
        <button class="btn-primary" onclick={handleCreate} disabled={selectedPlayers.length === 0 || creating}>
          {creating ? 'Creando...' : 'Crear partida'}
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .layout { display: flex; flex-direction: column; min-height: 100dvh; }

  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0.75rem 1rem;
    padding-top: calc(0.75rem + var(--safe-t));
    background: var(--primary);
    color: white;
  }

  header h1 { font-size: 1.2rem; margin: 0; }

  .header-actions {
    display: flex;
    gap: 0.5rem;
  }

  .btn-outline {
    background: transparent;
    border: 1px solid rgba(255,255,255,0.5);
    color: white;
    padding: 0.4rem 0.85rem;
    border-radius: var(--radius-sm);
    font-size: 0.85rem;
    min-height: 44px;
  }

  main { flex: 1; padding: 1rem; }

  h2 { font-size: 1.1rem; margin-bottom: 1rem; }

  .empty-state {
    text-align: center;
    color: var(--text-secondary);
    margin-top: 3rem;
  }

  .error {
    text-align: center;
    color: var(--danger);
    margin-top: 3rem;
    background: var(--danger-bg);
    padding: 1rem;
    border-radius: var(--radius);
  }

  .empty-state .sub { font-size: 0.85rem; margin-top: 0.3rem; }

  .session-list {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .session-card {
    display: flex;
    justify-content: space-between;
    align-items: center;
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
  .card-meta { font-size: 0.85rem; color: var(--text-secondary); }

  .fab {
    position: fixed;
    bottom: calc(1.5rem + var(--safe-b));
    right: 1.5rem;
    width: 56px;
    height: 56px;
    border-radius: 50%;
    background: var(--accent);
    color: white;
    font-size: 1.8rem;
    border: none;
    cursor: pointer;
    box-shadow: var(--shadow-lg);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 10;
  }

  .overlay {
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,0.5);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 100;
    padding: 1rem;
  }

  .modal {
    background: var(--surface);
    border-radius: var(--radius-lg);
    padding: 1.5rem;
    width: 100%;
    max-width: 480px;
    max-height: 90dvh;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .modal h2 { margin: 0; font-size: 1.15rem; }
  .creation-note { margin: 0; color: var(--text-secondary); font-size: 0.9rem; }

  .modal input[type="text"] {
    padding: 0.65rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    width: 100%;
  }

  .modal-actions {
    display: flex;
    gap: 0.75rem;
    justify-content: flex-end;
  }

  .btn-primary, .btn-secondary {
    padding: 0.6rem 1.2rem;
    border-radius: var(--radius-sm);
    border: none;
    font-size: 0.95rem;
    font-weight: 600;
  }

  .btn-secondary { background: var(--surface-alt); color: var(--text); }
  .btn-primary { background: var(--primary); color: white; }
  .btn-primary:disabled { opacity: 0.5; }
</style>
