<script>
  import { push } from 'svelte-spa-router'
  import { logout, auth, isGlobalAdmin, requireUser } from '../lib/auth.js'
  import { listenActiveSessions, listenManagedSessions, createSession, discardPendingSessionCreation, getPendingSessionCreation, getOwnedGroups } from '../lib/services/sessionService.js'
  import { enableNotifications, notificationsAreReady } from '../lib/notifications.js'
  import { userFacingError } from '../lib/utils/errors.js'
  import PlayerSelector from '../components/PlayerSelector.svelte'
  import DiscardAttempt from '../components/DiscardAttempt.svelte'
  import Modal from '../components/Modal.svelte'
  import MobileNav from '../components/MobileNav.svelte'
  import { toggleTheme, getTheme } from '../lib/theme.js'
  import { INITIAL_BUYIN_AMOUNT } from '../../functions/constants.js'
  import { readDraft, writeDraft } from '../lib/utils/localDraft.js'
  import { formatMoney } from '../lib/utils/format.js'
  import { withPendingGuest } from '../lib/utils/playerOptions.js'
  import { daysOpen } from '../lib/utils/daysOpen.js'

  const draftKey = `pokertrack:session-draft:${auth.currentUser?.uid}`
  const draft = readDraft(draftKey)
  const previousCreation = getPendingSessionCreation()

  let dark = $state(getTheme() === 'dark')
  /** @type {PokerSession[]} */
  let sessions = $state([])
  let sessionStatus = $state('active')
  let sessionLimit = $state(25)
  let showClosed = $derived($isGlobalAdmin && sessionStatus === 'closed')
  let visibleSessions = $derived($isGlobalAdmin ? sessions.slice(0, sessionLimit) : sessions)
  let loading = $state(true)
  let loadError = $state('')
  let actionMessage = $state('')
  let actionFailed = $state(false)
  let showModal = $state(false)
  let hostName = $state(previousCreation?.hostName ?? draft?.hostName ?? '')
  let groupName = $state(previousCreation?.groupName ?? draft?.groupName ?? '')
  /** @type {string[]} */
  let groups = $state([])
  let selectedPlayers = $state(previousCreation?.players ?? draft?.players ?? [])
  let playerSearch = $state('')
  let guestName = $state(previousCreation ? '' : draft?.guestName ?? '')
  let pendingCreation = $state(previousCreation)
  let openedAt = 0
  let online = $state(navigator.onLine)
  let creating = $state(false)
  let createError = $state('')
  let showMenu = $state(false)
  let enablingNotifications = $state(false)
  let loggingOut = $state(false)
  let notificationsReady = $state(notificationsAreReady(auth.currentUser?.uid))

  let excludedPlayers = $derived(auth.currentUser ? [{ userId: requireUser().uid }] : [])
  let playerCount = $derived(selectedPlayers.length + (guestName.trim() ? 2 : 1))
  let initialPot = $derived(playerCount * INITIAL_BUYIN_AMOUNT)

  $effect(() => {
    const players = $state.snapshot(selectedPlayers)
    writeDraft(draftKey, hostName || groupName || players.length || guestName ? { hostName, groupName, players, guestName } : null)
  })

  $effect(() => {
    const update = () => online = navigator.onLine
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  })

  $effect(() => {
    let current = true
    getOwnedGroups(requireUser().uid).then((options) => {
      if (current) groups = options
    }).catch(() => {})
    return () => { current = false }
  })

  $effect(() => {
    loading = true
    loadError = ''
    /** @param {PokerSession[]} data */
    const onSessions = (data) => {
      sessions = data
      loading = false
    }
    /** @param {unknown} cause */
    const onError = (cause) => {
      loading = false
      loadError = userFacingError(cause, 'No se pudieron cargar las partidas')
    }
    return $isGlobalAdmin
      ? listenManagedSessions(sessionStatus, onSessions, onError, sessionLimit)
      : listenActiveSessions(requireUser().uid, onSessions, onError)
  })

  $effect(() => {
    /** @param {WindowEventMap['pokertrack:notification-state']} event */
    const handler = (event) => {
      if (event.detail?.userId === auth.currentUser?.uid) notificationsReady = event.detail.ready
    }
    window.addEventListener('pokertrack:notification-state', handler)
    return () => window.removeEventListener('pokertrack:notification-state', handler)
  })

  /** @param {PokerSession} session */
  function badgesOf(session) {
    const days = daysOpen(session)
    const badges = []
    if (days > 0) badges.push(`Abierta hace ${days} ${days === 1 ? 'día' : 'días'}`)
    if (session.status === 'active' && (session.stage || 'active') !== 'active') badges.push('Cierre en curso')
    if (session.status === 'unrecorded') badges.push('Sin fichas finales')
    return badges
  }

  /** @param {string} path */
  function navigate(path) {
    showMenu = false
    push(path)
  }

  function openCreateModal() {
    if (!openedAt) openedAt = performance.now()
    createError = ''
    showModal = true
  }

  function discardCreation() {
    discardPendingSessionCreation()
    pendingCreation = null
    createError = ''
  }

  async function handleCreate() {
    if (creating || !online || playerCount < 2) return
    creating = true
    createError = ''
    selectedPlayers = withPendingGuest(selectedPlayers, guestName)
    guestName = ''
    try {
      const id = await createSession($state.snapshot(pendingCreation) ?? {
        hostName,
        groupName,
        players: $state.snapshot(selectedPlayers),
        preparationMs: Math.round(performance.now() - openedAt),
      })
      openedAt = 0
      showModal = false
      hostName = ''
      groupName = ''
      selectedPlayers = []
      playerSearch = ''
      push(`/session/${id}`)
    } catch (cause) {
      createError = userFacingError(cause, 'No se pudo crear la partida')
    } finally {
      pendingCreation = getPendingSessionCreation()
      creating = false
    }
  }

  async function handleLogout() {
    loggingOut = true
    try {
      await logout()
      push('/login')
    } catch (cause) {
      actionFailed = true
      actionMessage = userFacingError(cause, 'No se pudo cerrar la sesión')
    } finally {
      loggingOut = false
    }
  }

  async function handleNotifications() {
    enablingNotifications = true
    actionMessage = ''
    actionFailed = false
    try {
      await enableNotifications(requireUser().uid)
      notificationsReady = true
      actionMessage = 'Notificaciones activadas en este dispositivo.'
    } catch (cause) {
      actionFailed = true
      actionMessage = userFacingError(cause, 'No se pudieron activar las notificaciones')
    } finally {
      enablingNotifications = false
      showMenu = false
    }
  }
</script>

<div class="layout">
  <header>
    <div class="brand">
      <span class="brand-mark" aria-hidden="true">PT</span>
      <h1>Poker Track</h1>
    </div>
    <button
      class="menu-btn"
      aria-label="Abrir menú"
      aria-expanded={showMenu}
      onclick={() => showMenu = !showMenu}
    >Menú</button>
    <nav class:open={showMenu} class="header-actions" aria-label="Navegación principal">
      <button class="btn-outline primary-nav" onclick={() => navigate('/history')}>Historial</button>
      <button class="btn-outline primary-nav" onclick={() => navigate('/stats')}>Estadísticas</button>
      <button class="btn-outline primary-nav" onclick={() => navigate('/profile')}>Perfil</button>
      <button
        class="btn-outline"
        onclick={handleNotifications}
        disabled={enablingNotifications}
        title="Recibir invitaciones y avisos de compras en este dispositivo"
      >{enablingNotifications ? 'Activando...' : notificationsReady ? 'Revalidar avisos' : 'Activar avisos de partidas'}</button>
      <button
        class="btn-outline theme-btn"
        onclick={() => { toggleTheme(); dark = getTheme() === 'dark' }}
        title={dark ? 'Usar modo claro' : 'Usar modo oscuro'}
        aria-label={dark ? 'Usar modo claro' : 'Usar modo oscuro'}
      >{dark ? '☀️' : '🌙'}</button>
      <button class="btn-outline" onclick={handleLogout} disabled={loggingOut}>{loggingOut ? 'Saliendo...' : 'Salir'}</button>
    </nav>
  </header>

  <main>
    <div class="main-heading">
      <div>
        <p class="eyebrow">{$isGlobalAdmin ? 'Administración global' : 'Tu mesa'}</p>
        <h2>{showClosed ? 'Partidas cerradas' : 'Partidas activas'}</h2>
      </div>
      <button class="new-session-button" onclick={openCreateModal}>Nueva partida</button>
    </div>
    {#if $isGlobalAdmin}
      <div class="managed-filter">
        <label for="managed-status">Ver partidas</label>
        <select id="managed-status" bind:value={sessionStatus} onchange={() => sessionLimit = 25}>
          <option value="active">Activas</option>
          <option value="closed">Cerradas</option>
        </select>
      </div>
    {/if}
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
        <span class="empty-mark" aria-hidden="true">PT</span>
        <p><strong>{showClosed ? 'No hay partidas cerradas' : $isGlobalAdmin ? 'No hay partidas activas' : 'No tenés partidas activas'}</strong></p>
        {#if !$isGlobalAdmin}<p class="sub">Creá una nueva o esperá que te inviten</p>{/if}
        {#if !showClosed}<button onclick={openCreateModal}>Crear una partida</button>{/if}
      </div>
    {:else}
      <div class="session-list">
        {#each visibleSessions as session (session.id)}
          {@const badges = badgesOf(session)}
          <button class="session-card" class:stale={daysOpen(session) > 0} onclick={() => push(`/session/${session.id}`)}>
            <span class="card-name">{session.name || 'Fecha no disponible'}</span>
            {#if badges.length > 0}
              <span class="badges">{#each badges as badge (badge)}<span class="badge">{badge}</span>{/each}</span>
            {/if}
            <span class="card-meta">
              {#if session.location}<strong>{session.location}</strong> · {/if}
              {#if session.groupName}<strong>{session.groupName}</strong> · {/if}
              {session.players.length} jugadores · Admin: {session.adminDisplayName || 'Jugador'}
            </span>
          </button>
        {/each}
      </div>
      {#if $isGlobalAdmin && sessions.length > sessionLimit}
        <button class="load-more" onclick={() => sessionLimit += 25}>Cargar más partidas</button>
      {/if}
    {/if}
  </main>

  <button class="fab" aria-label="Crear nueva partida" onclick={openCreateModal}>+</button>
  <MobileNav active="table" />
</div>

{#if showModal}
  <Modal title="Nueva partida" onClose={() => showModal = false} closeDisabled={creating}>
    <fieldset class="creation-fields" disabled={creating || !!pendingCreation}>
    <p class="creation-note">El nombre será la fecha y hora de inicio. El lugar es opcional.</p>
    <label for="host-name">Lugar</label>
    <div class="location-input">
      <span>Casa de</span>
      <input id="host-name" type="text" bind:value={hostName} maxlength="80" placeholder="Nombre (opcional)" />
    </div>
    <label for="session-group">Mesa habitual (opcional)</label>
    <input id="session-group" class="text-input" type="text" bind:value={groupName} list="owned-groups" maxlength="60" placeholder="Elegí o escribí un nombre" />
    <datalist id="owned-groups">
      {#each groups as name (name)}<option value={name}></option>{/each}
    </datalist>
    <PlayerSelector bind:selectedPlayers bind:search={playerSearch} bind:guestName organizerName={auth.currentUser?.displayName || 'Jugador'} excludedPlayers={excludedPlayers} />
    <section class="creation-summary" aria-labelledby="creation-summary-title">
      <h3 id="creation-summary-title">Resumen de la partida</h3>
      <dl aria-live="polite">
        <div><dt>Jugadores, incluyéndote</dt><dd>{playerCount}</dd></div>
        <div><dt>Entrada por persona</dt><dd>{formatMoney(INITIAL_BUYIN_AMOUNT)}</dd></div>
        <div class="pot-total"><dt>Pozo inicial</dt><dd>{formatMoney(initialPot)}</dd></div>
      </dl>
      <p class="creation-note">Al crearla se sortean los lugares y se registra una compra confirmada de {formatMoney(INITIAL_BUYIN_AMOUNT)} a cada jugador, incluido vos.</p>
    </section>
    {#if playerCount < 2}<p class="creation-note">Agregá al menos otro jugador para crear la partida.</p>{/if}
    </fieldset>
    {#if createError}<p class="error-inline" role="alert">{createError}</p>{/if}
    {#if !online}<p class="draft-note" role="status">Estás sin conexión. Podés preparar la partida y guardarla cuando vuelvas a conectarte.</p>{/if}
    {#if pendingCreation}
      <p class="draft-note" role="status">Quedó un intento sin confirmar. Reintentá para consultar si la partida se guardó.</p>
      <DiscardAttempt disabled={creating} onDiscard={discardCreation}
        warning="Revisá antes si la partida ya figura entre las activas. Descartar solo borra el intento de este dispositivo y te deja editar los datos; no elimina una partida creada." />
    {:else}
      <p class="draft-note">El borrador se conserva en este dispositivo aunque cierres la pantalla.</p>
    {/if}
    <div class="modal-actions">
      <button class="btn-secondary" onclick={() => showModal = false} disabled={creating}>Cerrar y conservar</button>
      <button class="btn-primary" onclick={handleCreate} disabled={playerCount < 2 || creating || !online}>
        {creating ? 'Creando...' : pendingCreation ? 'Reintentar creación' : 'Crear partida'}
      </button>
    </div>
  </Modal>
{/if}

<style>
  .layout { display: flex; flex-direction: column; min-height: 100dvh; }
  header { display: flex; justify-content: space-between; align-items: center; min-height: var(--header-h); padding: 0.75rem clamp(1rem, 4vw, 2.5rem); background: color-mix(in srgb, var(--primary) 96%, transparent); color: white; position: sticky; top: 0; z-index: 30; border-bottom: 1px solid rgba(255,255,255,0.1); box-shadow: 0 8px 28px rgba(5, 32, 26, 0.16); backdrop-filter: blur(14px); }
  .brand { display: flex; align-items: center; gap: 0.7rem; }
  .brand-mark { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 11px; color: var(--primary); background: white; font-size: 0.72rem; font-weight: 900; letter-spacing: -0.04em; box-shadow: inset 0 0 0 1px rgba(255,255,255,0.45), 0 5px 16px rgba(0,0,0,0.15); }
  header h1 { font-size: 1.15rem; margin: 0; letter-spacing: -0.025em; }
  .header-actions { display: flex; gap: 0.5rem; }
  .menu-btn { display: none; }
  .btn-outline, .menu-btn { background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.2); color: white; padding: 0.45rem 0.8rem; border-radius: var(--radius-sm); font-size: 0.875rem; min-height: 42px; font-weight: 650; }
  .btn-outline:not(:disabled):hover, .menu-btn:hover { background: rgba(255,255,255,0.13); border-color: rgba(255,255,255,0.42); }
  .btn-outline:disabled { opacity: 0.65; }
  main { flex: 1; width: min(100%, 980px); margin: 0 auto; padding: clamp(1.5rem, 4vw, 3.5rem) clamp(1rem, 4vw, 2rem) 6rem; }
  .main-heading { display: flex; align-items: end; justify-content: space-between; gap: 1rem; margin-bottom: 1.5rem; }
  .managed-filter { display: flex; align-items: center; gap: 0.6rem; margin-bottom: 1rem; }
  .managed-filter select { width: auto; }
  .load-more { margin-top: 1rem; }
  .eyebrow { margin-bottom: 0.2rem; color: var(--link); font-size: 0.76rem; font-weight: 800; letter-spacing: 0.13em; text-transform: uppercase; }
  h2 { font-size: clamp(1.45rem, 3vw, 2rem); line-height: 1.1; letter-spacing: -0.035em; }
  .new-session-button, .empty-state button { min-height: 44px; padding: 0.7rem 1rem; color: white; background: var(--accent); border: 0; border-radius: var(--radius-sm); font-weight: 750; box-shadow: 0 7px 18px color-mix(in srgb, var(--accent) 24%, transparent); }
  .new-session-button:hover, .empty-state button:hover { background: var(--accent-hover); }
  .empty-state { text-align: center; color: var(--text-secondary); margin: clamp(2rem, 8vw, 5rem) auto 0; max-width: 420px; padding: clamp(2rem, 6vw, 3.25rem); background: color-mix(in srgb, var(--surface) 88%, transparent); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow); }
  .empty-state strong { color: var(--text); font-size: 1.08rem; }
  .empty-state .sub { font-size: 0.9rem; margin: 0.35rem 0 1.25rem; line-height: 1.5; }
  .empty-mark { display: grid; place-items: center; width: 54px; height: 54px; margin: 0 auto 1rem; border-radius: 17px; background: var(--surface-alt); color: var(--link); border: 1px solid var(--border); font-size: 0.8rem; font-weight: 900; }
  .error, .action-message { text-align: center; margin-bottom: 1rem; padding: 0.75rem; border-radius: var(--radius); }
  .error { color: var(--danger); background: var(--danger-bg); }
  .error button { margin-top: 0.5rem; border: 1px solid currentColor; color: inherit; background: transparent; border-radius: var(--radius-sm); padding: 0.45rem 0.8rem; }
  .action-message { color: var(--success); background: var(--success-bg); }
  .action-message.failed { color: var(--danger); background: var(--danger-bg); }
  .session-list { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: 0.9rem; }
  .session-card { position: relative; display: flex; flex-direction: column; gap: 0.45rem; width: 100%; min-height: 112px; padding: 1.2rem 3.25rem 1.2rem 1.2rem; background: var(--surface); color: var(--text); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow-sm); text-align: left; font-size: 1rem; overflow: hidden; }
  .session-card::after { content: '→'; position: absolute; right: 1.2rem; top: 50%; translate: 0 -50%; color: var(--link); font-size: 1.2rem; }
  .session-card:not(:disabled):hover { border-color: color-mix(in srgb, var(--link) 45%, var(--border)); box-shadow: var(--shadow); transform: translateY(-2px); }
  .session-card::before { content: ''; position: absolute; inset: 0 auto 0 0; width: 4px; background: var(--success); }
  .session-card.stale::before { background: var(--warning); }
  .card-name { font-weight: 780; letter-spacing: -0.015em; }
  .badges { display: flex; flex-wrap: wrap; gap: 0.35rem; }
  .badge { padding: 0.2rem 0.45rem; color: var(--warning-text); background: var(--warning-bg); border-radius: 999px; font-size: 0.72rem; font-weight: 750; }
  .card-meta { font-size: 0.875rem; color: var(--text-secondary); line-height: 1.45; }
  .fab { display: none; position: fixed; bottom: calc(1.25rem + var(--safe-b)); right: 1.25rem; width: 58px; height: 58px; border-radius: 18px; background: var(--accent); color: white; font-size: 1.8rem; border: none; box-shadow: var(--shadow-lg); place-items: center; z-index: 10; }
  label { font-size: 0.9rem; font-weight: 600; }
  .location-input { display: flex; align-items: center; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface); overflow: hidden; }
  .location-input span { padding: 0.65rem 0 0.65rem 0.75rem; color: var(--text-secondary); white-space: nowrap; }
  .location-input input { min-width: 0; flex: 1; padding: 0.65rem; border: 0; background: transparent; }
  .text-input { width: 100%; min-height: 44px; padding: 0.65rem 0.75rem; border: 1px solid var(--border); border-radius: var(--radius-sm); }
  .creation-note { margin: 0; color: var(--text-secondary); font-size: 0.9rem; }
  .creation-fields { display: flex; flex-direction: column; gap: 1rem; min-width: 0; padding: 0; margin: 0; border: 0; }
  .creation-summary { padding: 1rem; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface-alt); }
  .creation-summary h3 { margin: 0 0 0.75rem; font-size: 1rem; }
  .creation-summary dl { margin: 0 0 0.75rem; display: flex; flex-direction: column; gap: 0.5rem; }
  .creation-summary dl > div { display: flex; justify-content: space-between; gap: 1rem; }
  .creation-summary dt { color: var(--text-secondary); }
  .creation-summary dd { margin: 0; font-weight: 750; white-space: nowrap; }
  .pot-total { padding-top: 0.5rem; border-top: 1px solid var(--border); }
  .draft-note { margin: 0; color: var(--text-secondary); font-size: 0.8rem; }
  .modal-actions { display: flex; flex-wrap: wrap; gap: 0.75rem; justify-content: flex-end; }
  .btn-primary, .btn-secondary { padding: 0.6rem 1.2rem; border-radius: var(--radius-sm); border: none; font-size: 0.95rem; font-weight: 600; }
  .btn-secondary { background: var(--surface-alt); color: var(--text); border: 1px solid var(--border); }
  .btn-primary { background: var(--primary); color: white; }
  .btn-primary:hover { background: var(--primary-hover); }
  .btn-primary:disabled, .btn-secondary:disabled { opacity: 0.5; }
  .error-inline { color: var(--danger); background: var(--danger-bg); padding: 0.6rem; border-radius: var(--radius-sm); margin: 0; }

  @media (max-width: 720px) {
    header { flex-wrap: wrap; position: sticky; padding-inline: 1rem; }
    .menu-btn { display: none; }
    .header-actions { display: none; width: 100%; padding: 0.75rem 0 0.25rem; grid-template-columns: 1fr 1fr; }
    .header-actions.open { display: grid; }
    .header-actions .primary-nav { display: none; }
    .theme-btn { grid-column: span 1; }
    .new-session-button { display: none; }
    .fab { display: grid; bottom: calc(5.35rem + var(--safe-b)); }
    main { padding-bottom: calc(10rem + var(--safe-b)); }
  }

  @media (max-width: 380px) {
    .header-actions { grid-template-columns: 1fr; }
  }
</style>
