<script>
  import { auth } from '../lib/auth.js'
  import { searchPlayers } from '../lib/services/playerService.js'
  import { getRecentSessions } from '../lib/services/sessionService.js'
  import { createGuest, frequentPlayers, sameName } from '../lib/utils/playerOptions.js'

  /** @type {{selectedPlayers?: Player[], excludedPlayers?: Partial<Player>[], organizerName?: string, search?: string, guestName?: string}} */
  let { selectedPlayers = $bindable([]), excludedPlayers = [], organizerName = '', search = $bindable(''), guestName = $bindable('') } = $props()

  /** @type {ProfileOption[]} */
  let registered = $state([])
  /** @type {Player[]} */
  let frequent = $state([])
  let loading = $state(false)
  let loadError = $state('')
  /** @type {HTMLInputElement | null} */
  let searchInput = $state(null)

  $effect(() => {
    const userId = auth.currentUser?.uid
    if (!userId) return
    let current = true
    getRecentSessions(userId).then((sessions) => {
      if (current) frequent = frequentPlayers(sessions, userId)
    }).catch(() => {
      // The shortcuts are optional: the search and the guest field keep working.
    })
    return () => { current = false }
  })

  $effect(() => {
    const term = search.trim()
    let cancelled = false
    loadError = ''
    if (term.length < 2) {
      registered = []
      loading = false
      return
    }
    loading = true
    const timer = setTimeout(() => searchPlayers(term)
      .then((players) => {
        if (!cancelled) registered = players
      })
      .catch(() => {
        if (!cancelled) loadError = 'No se pudo buscar. Revisá tu conexión e intentá nuevamente.'
      })
      .finally(() => {
        if (!cancelled) loading = false
      }), 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  })

  /** @param {Player} player */
  function isSeated(player) {
    return [...selectedPlayers, ...excludedPlayers].some((seated) => player.userId
      ? seated.userId === player.userId
      : !seated.userId && sameName(seated.displayName ?? '', player.displayName))
  }

  // The previous results stay visible, narrowed to what is typed, until the new ones arrive.
  let results = $derived(registered.filter((option) =>
    option.displayName.toLocaleLowerCase('es-AR').includes(search.trim().toLocaleLowerCase('es-AR'))
      && !isSeated({ userId: option.id, displayName: option.displayName })))
  let shortcuts = $derived(frequent.filter((player) => !isSeated(player)))

  /** Only tells accounts apart when a name is repeated. @param {string} displayName @param {string} userId */
  function accountLabel(displayName, userId) {
    const repeated = [organizerName, ...selectedPlayers.map((player) => player.displayName), ...results.map((option) => option.displayName)]
      .filter((name) => sameName(name, displayName)).length > 1
    return repeated ? `${displayName} · usuario ${userId.slice(0, 6)}` : displayName
  }

  /** @param {Player} player @param {number} index */
  function selectedLabel(player, index) {
    if (player.userId) return accountLabel(player.displayName, player.userId)
    /** @param {Player} item */
    const isNamesake = (item) => !item.userId && sameName(item.displayName, player.displayName)
    return selectedPlayers.filter(isNamesake).length > 1
      ? `${player.displayName} · invitado ${selectedPlayers.slice(0, index + 1).filter(isNamesake).length}`
      : player.displayName
  }

  /** @param {ProfileOption} option */
  function addRegistered(option) {
    selectedPlayers = [...selectedPlayers, { userId: option.id, displayName: option.displayName }]
    search = ''
    searchInput?.focus()
  }

  /** @param {Player} player */
  function addFrequent(player) {
    selectedPlayers = [...selectedPlayers, player.userId ? { ...player } : createGuest(player.displayName)]
  }

  /** @param {string} name */
  function addGuest(name) {
    if (name.trim()) selectedPlayers = [...selectedPlayers, createGuest(name)]
  }

  function addTypedGuest() {
    addGuest(guestName)
    guestName = ''
  }

  function addSearchedGuest() {
    addGuest(search)
    search = ''
    searchInput?.focus()
  }

  /** @param {KeyboardEvent} event @param {() => void} action */
  function onEnter(event, action) {
    if (event.key !== 'Enter' || event.isComposing) return
    event.preventDefault()
    action()
  }

  /** @param {number} idx */
  function remove(idx) {
    selectedPlayers = selectedPlayers.filter((_, i) => i !== idx)
  }
</script>

<div class="selector">
  <h3>Jugadores</h3>

  {#if organizerName || selectedPlayers.length > 0}
    <ul class="selected">
      {#if organizerName}
        <li class="organizer"><span>{organizerName}</span><span class="badge">Vos · Administrador</span></li>
      {/if}
      {#each selectedPlayers as player, i}
        <li>
          <span>{selectedLabel(player, i)}</span>
          {#if !player.userId}<span class="badge">invitado</span>{/if}
          <button type="button" onclick={() => remove(i)} class="remove" aria-label="Quitar a {player.displayName}">×</button>
        </li>
      {/each}
    </ul>
  {/if}

  {#if shortcuts.length > 0}
    <div class="frequent" role="group" aria-labelledby="frequent-title">
      <p id="frequent-title" class="field-title">Jugaron con vos hace poco</p>
      <div class="chips">
        {#each shortcuts as player (player.userId || player.displayName)}
          <button type="button" class="frequent-chip" onclick={() => addFrequent(player)}>
            <span aria-hidden="true">+</span> {player.displayName}{#if !player.userId}<small>invitado</small>{/if}
          </button>
        {/each}
      </div>
    </div>
  {/if}

  <div class="add-registered">
    <label for="player-search">Buscar jugador registrado</label>
    <input id="player-search" type="search" bind:this={searchInput} bind:value={search} placeholder="Escribí el comienzo del nombre..." autocomplete="off"
      onkeydown={(event) => onEnter(event, () => { if (results.length === 1) addRegistered(results[0]) })} />
    {#if loadError}
      <p class="error" role="alert">{loadError}</p>
    {:else if results.length > 0}
      <ul class="suggestions">
        {#each results as option (option.id)}
          <li><button type="button" class="suggestion-item" onclick={() => addRegistered(option)}>
            {accountLabel(option.displayName, option.id)}
          </button></li>
        {/each}
      </ul>
    {:else if loading}
      <p class="hint" role="status">Buscando...</p>
    {:else if search.trim().length >= 2}
      <div class="no-results">
        <p class="hint" role="status">{registered.length > 0 ? 'Ya está en la mesa.' : 'No hay nadie registrado con ese nombre.'}</p>
        {#if registered.length === 0}
          <button type="button" class="secondary" onclick={addSearchedGuest}>Sumar a {search.trim()} como invitado</button>
        {/if}
      </div>
    {:else if search.trim()}
      <p class="hint">Escribí al menos dos letras.</p>
    {/if}
  </div>

  <div class="add-guest">
    <label for="guest-name">Invitado</label>
    <div class="guest-controls">
      <input id="guest-name" type="text" bind:value={guestName} maxlength="80" placeholder="Nombre, si no tiene cuenta" autocomplete="off"
        aria-describedby={guestName.trim() ? 'guest-hint' : undefined} onkeydown={(event) => onEnter(event, addTypedGuest)} />
      <button type="button" onclick={addTypedGuest} disabled={!guestName.trim()}>Agregar</button>
    </div>
    {#if guestName.trim()}<p id="guest-hint" class="hint">{guestName.trim()} se va a sumar como invitado.</p>{/if}
  </div>
</div>

<style>
  .selector { display: flex; flex-direction: column; gap: 1rem; }
  .selected { list-style: none; display: flex; flex-direction: column; gap: 0.5rem; }
  .selected li { display: flex; align-items: center; gap: 0.5rem; min-height: 46px; padding: 0 0 0 0.75rem; background: var(--surface-alt); border-radius: var(--radius-sm); border: 1px solid var(--border); }
  .selected li > span:first-child { min-width: 0; overflow-wrap: anywhere; }
  .selected .organizer { flex-wrap: wrap; padding: 0.5rem 0.75rem; }
  .organizer .badge { color: var(--link); font-weight: 700; }
  .badge { font-size: 0.75rem; color: var(--text-secondary); background: var(--surface-alt); padding: 0.15rem 0.4rem; border-radius: 4px; }
  .remove { flex: none; width: 44px; height: 44px; padding: 0; margin-left: auto; background: none; color: var(--danger); font-size: 1.25rem; }
  .remove:hover { background: var(--danger-bg); }
  .frequent, .add-guest, .add-registered { display: flex; flex-direction: column; gap: 0.35rem; }
  .field-title, label { font-size: 0.82rem; font-weight: 600; color: var(--text-secondary); }
  .chips { display: flex; flex-wrap: wrap; gap: 0.5rem; }
  .frequent-chip { display: inline-flex; align-items: center; gap: 0.35rem; min-height: 44px; max-width: 100%; padding: 0.4rem 0.85rem; color: var(--link); background: var(--surface); border: 1px solid var(--border-strong); border-radius: 999px; font-size: 0.92rem; overflow-wrap: anywhere; }
  .frequent-chip:hover { background: var(--success-bg); }
  .frequent-chip small { color: var(--text-secondary); font-weight: 500; }
  .add-registered { position: relative; }
  .suggestions { position: absolute; top: calc(100% + 0.3rem); left: 0; right: 0; list-style: none; background: var(--surface-raised); border: 1px solid var(--border); border-radius: var(--radius); max-height: 220px; overflow-y: auto; z-index: 10; box-shadow: var(--shadow); }
  .suggestion-item { display: block; width: 100%; min-height: 44px; padding: 0.5rem 0.75rem; color: var(--text); background: none; border-radius: 0; text-align: left; font-weight: 500; }
  .suggestion-item:hover { background: var(--surface-alt); }
  .no-results { display: flex; flex-direction: column; gap: 0.35rem; }
  .error { font-size: 0.85rem; color: var(--danger); padding: 0.5rem; background: var(--danger-bg); border-radius: var(--radius-sm); }
  .hint { font-size: 0.85rem; color: var(--text-secondary); overflow-wrap: anywhere; }
  .guest-controls { display: flex; gap: 0.5rem; }
  .guest-controls input { flex: 1; min-width: 0; }
  input { min-height: 44px; padding: 0.6rem 0.75rem; border: 1px solid var(--border); border-radius: var(--radius-sm); }
  button { min-height: 44px; padding: 0.6rem 1rem; background: var(--primary); color: white; border: none; border-radius: var(--radius-sm); font-weight: 700; }
  button:hover { background: var(--primary-hover); }
  button:disabled { opacity: 0.5; }
  .secondary { align-self: flex-start; max-width: 100%; color: var(--link); background: var(--surface); border: 1px solid var(--border-strong); overflow-wrap: anywhere; }
  .secondary:hover { background: var(--success-bg); }
</style>
