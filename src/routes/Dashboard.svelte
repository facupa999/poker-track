<script>
  import { push } from 'svelte-spa-router'
  import { logout, auth } from '../lib/auth.js'
  import { listenActiveSessions, createSession } from '../lib/services/sessionService.js'
  import { enableNotifications } from '../lib/notifications.js'
  import PlayerSelector from '../components/PlayerSelector.svelte'
  import Modal from '../components/Modal.svelte'
  import { toggleTheme, getTheme } from '../lib/theme.js'

  let dark = $state(getTheme() === 'dark')
  let sessions = $state([])
  let loading = $state(true)
  let loadError = $state('')
  let actionMessage = $state('')
  let actionFailed = $state(false)
  let showModal = $state(false)
  let hostName = $state('')
  let selectedPlayers = $state([])
  let creating = $state(false)
  let createError = $state('')
  let showMenu = $state(false)
  let enablingNotifications = $state(false)
  let notificationsReady = $state('Notification' in window && Notification.permission === 'granted')

  let excludedPlayers = $derived(auth.currentUser ? [{ userId: auth.currentUser.uid }] : [])

  $effect(() => {
    loading = true
    loadError = ''
    return listenActiveSessions(auth.currentUser.uid, (data) => {
      sessions = data
      loading = false
    }, (cause) => {
      loading = false
      loadError = cause.message || 'No se pudieron cargar las partidas activas'
    })
  })

  function navigate(path) {
    showMenu = false
    push(path)
  }

  function openCreateModal() {
    hostName = ''
    selectedPlayers = []
    createError = ''
    showModal = true
  }

  async function handleCreate() {
    if (selectedPlayers.length === 0) return
    creating = true
    createError = ''
    try {
      const id = await createSession({
        hostName,
        players: selectedPlayers,
      })
      showModal = false
      hostName = ''
      selectedPlayers = []
      push(`/session/${id}`)
    } catch (cause) {
      createError = cause.message || 'No se pudo crear la partida'
    } finally {
      creating = false
    }
  }

  async function handleNotifications() {
    enablingNotifications = true
    actionMessage = ''
    actionFailed = false
    try {
      await enableNotifications(auth.currentUser.uid)
      notificationsReady = true
      actionMessage = 'Notificaciones activadas en este dispositivo.'
    } catch (cause) {
      actionFailed = true
      actionMessage = cause.message || 'No se pudieron activar las notificaciones'
    } finally {
      enablingNotifications = false
      showMenu = false
    }
  }
</script>

<div class="layout">
  <header>
    <h1>Poker Track</h1>
    <button
      class="menu-btn"
      aria-label="Abrir menú"
      aria-expanded={showMenu}
      onclick={() => showMenu = !showMenu}
    >Menú</button>
    <nav class:open={showMenu} class="header-actions" aria-label="Navegación principal">
      <button class="btn-outline" onclick={() => navigate('/history')}>Historial</button>
      <button class="btn-outline" onclick={() => navigate('/stats')}>Estadísticas</button>
      <button class="btn-outline" onclick={() => navigate('/profile')}>Perfil</button>
      <button
        class="btn-outline"
        onclick={handleNotifications}
        disabled={enablingNotifications || notificationsReady}
        title="Recibir invitaciones y avisos de compras en este dispositivo"
      >{enablingNotifications ? 'Activando...' : notificationsReady ? 'Avisos activados' : 'Activar avisos de partidas'}</button>
      <button
        class="btn-outline theme-btn"
        onclick={() => { toggleTheme(); dark = getTheme() === 'dark' }}
        title={dark ? 'Usar modo claro' : 'Usar modo oscuro'}
        aria-label={dark ? 'Usar modo claro' : 'Usar modo oscuro'}
      >{dark ? '☀️' : '🌙'}</button>
      <button class="btn-outline" onclick={async () => { await logout(); push('/login') }}>Salir</button>
    </nav>
  </header>

  <main>
    <h2>Partidas activas</h2>
    {#if actionMessage}
      <p class="action-message" class:failed={actionFailed} role={actionFailed ? 'alert' : 'status'}>{actionMessage}</p>
    {/if}

    {#if loadError}
      <div class="error" role="alert">
        <p>{loadError}</p>
        <button onclick={() => location.reload()}>Reintentar</button>
      </div>
    {:else if loading}
      <p class="empty-state" aria-live="polite">Cargando...</p>
    {:else if sessions.length === 0}
      <div class="empty-state">
        <p>No tenés partidas activas</p>
        <p class="sub">Creá una nueva o esperá que te inviten</p>
      </div>
    {:else}
      <div class="session-list">
        {#each sessions as session}
          <button class="session-card" onclick={() => push(`/session/${session.id}`)}>
            <span class="card-name">{session.name || 'Fecha no disponible'}</span>
            <span class="card-meta">
              {#if session.location}<strong>{session.location}</strong> · {/if}
              {session.players.length} jugadores · Admin: {session.adminDisplayName || 'Jugador'}
            </span>
          </button>
        {/each}
      </div>
    {/if}
  </main>

  <button class="fab" aria-label="Crear nueva partida" onclick={openCreateModal}>+</button>
</div>

{#if showModal}
  <Modal title="Nueva partida" onClose={() => showModal = false} closeDisabled={creating}>
    <p class="creation-note">El nombre será la fecha y hora de inicio. El lugar es opcional.</p>
    <label for="host-name">Lugar</label>
    <div class="location-input">
      <span>Casa de</span>
      <input id="host-name" type="text" bind:value={hostName} maxlength="80" placeholder="Nombre (opcional)" />
    </div>
    <p class="creation-note">Al crearla se sortean los lugares y se carga automáticamente la entrada base a cada jugador.</p>
    <PlayerSelector bind:selectedPlayers excludedPlayers={excludedPlayers} />
    {#if createError}<p class="error-inline" role="alert">{createError}</p>{/if}
    <div class="modal-actions">
      <button class="btn-secondary" onclick={() => showModal = false} disabled={creating}>Cancelar</button>
      <button class="btn-primary" onclick={handleCreate} disabled={selectedPlayers.length === 0 || creating}>
        {creating ? 'Creando...' : 'Crear partida'}
      </button>
    </div>
  </Modal>
{/if}

<style>
  .layout { display: flex; flex-direction: column; min-height: 100dvh; }
  header { display: flex; justify-content: space-between; align-items: center; padding: 0.75rem 1rem; background: var(--primary); color: white; position: relative; }
  header h1 { font-size: 1.2rem; margin: 0; }
  .header-actions { display: flex; gap: 0.5rem; }
  .menu-btn { display: none; }
  .btn-outline, .menu-btn { background: transparent; border: 1px solid rgba(255,255,255,0.55); color: white; padding: 0.4rem 0.75rem; border-radius: var(--radius-sm); font-size: 0.85rem; min-height: 44px; }
  .btn-outline:disabled { opacity: 0.65; }
  main { flex: 1; padding: 1rem; }
  h2 { font-size: 1.1rem; margin-bottom: 1rem; }
  .empty-state { text-align: center; color: var(--text-secondary); margin-top: 3rem; }
  .empty-state .sub { font-size: 0.85rem; margin-top: 0.3rem; }
  .error, .action-message { text-align: center; margin-bottom: 1rem; padding: 0.75rem; border-radius: var(--radius); }
  .error { color: var(--danger); background: var(--danger-bg); }
  .error button { margin-top: 0.5rem; border: 1px solid currentColor; color: inherit; background: transparent; border-radius: var(--radius-sm); padding: 0.45rem 0.8rem; }
  .action-message { color: var(--success); background: var(--success-bg); }
  .action-message.failed { color: var(--danger); background: var(--danger-bg); }
  .session-list { display: flex; flex-direction: column; gap: 0.5rem; }
  .session-card { display: flex; flex-direction: column; gap: 0.3rem; width: 100%; padding: 1rem; background: var(--surface); color: var(--text); border: none; border-radius: var(--radius); box-shadow: var(--shadow-sm); text-align: left; font-size: 1rem; }
  .card-name { font-weight: 700; }
  .card-meta { font-size: 0.85rem; color: var(--text-secondary); }
  .fab { position: fixed; bottom: calc(1.5rem + var(--safe-b)); right: 1.5rem; width: 56px; height: 56px; border-radius: 50%; background: var(--accent); color: white; font-size: 1.8rem; border: none; box-shadow: var(--shadow-lg); display: grid; place-items: center; z-index: 10; }
  label { font-size: 0.9rem; font-weight: 600; }
  .location-input { display: flex; align-items: center; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface); overflow: hidden; }
  .location-input span { padding: 0.65rem 0 0.65rem 0.75rem; color: var(--text-secondary); white-space: nowrap; }
  .location-input input { min-width: 0; flex: 1; padding: 0.65rem; border: 0; background: transparent; }
  .creation-note { margin: 0; color: var(--text-secondary); font-size: 0.9rem; }
  .modal-actions { display: flex; gap: 0.75rem; justify-content: flex-end; }
  .btn-primary, .btn-secondary { padding: 0.6rem 1.2rem; border-radius: var(--radius-sm); border: none; font-size: 0.95rem; font-weight: 600; }
  .btn-secondary { background: var(--surface-alt); color: var(--text); }
  .btn-primary { background: var(--primary); color: white; }
  .btn-primary:disabled, .btn-secondary:disabled { opacity: 0.5; }
  .error-inline { color: var(--danger); background: var(--danger-bg); padding: 0.6rem; border-radius: var(--radius-sm); margin: 0; }

  @media (max-width: 720px) {
    header { flex-wrap: wrap; }
    .menu-btn { display: block; }
    .header-actions { display: none; width: 100%; padding-top: 0.75rem; grid-template-columns: 1fr 1fr; }
    .header-actions.open { display: grid; }
    .theme-btn { grid-column: span 1; }
  }

  @media (max-width: 380px) {
    .header-actions { grid-template-columns: 1fr; }
  }
</style>
