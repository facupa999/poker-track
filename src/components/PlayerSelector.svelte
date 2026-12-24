<script>
  import { searchPlayers } from '../lib/services/playerService.js'

  let { selectedPlayers = $bindable([]), excludedPlayers = [], organizerName = '', search = $bindable(''), guestName = $bindable('') } = $props()

  /** @type {ProfileOption[]} */
  let registered = $state([])
  let loading = $state(false)
  let loadError = $state('')

  $effect(() => {
    const term = search.trim()
    let cancelled = false
    if (term.length < 2) {
      registered = []
      loading = false
      loadError = ''
      return
    }
    loading = true
    loadError = ''
    const timer = setTimeout(() => searchPlayers(term)
      .then((players) => {
        if (cancelled) return
        registered = players.filter((p) =>
          !selectedPlayers.some((sp) => sp.userId === p.id) &&
          !excludedPlayers.some((excluded) => excluded.userId === p.id)
        )
      })
      .catch(() => {
        if (!cancelled) loadError = 'Error al cargar jugadores'
      })
      .finally(() => {
        if (!cancelled) loading = false
      }), 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  })

  /** @param {ProfileOption} player */
  function registeredLabel(player) {
    return `${player.displayName} · usuario ${player.id.slice(0, 6)}`
  }

  /** @param {Player} player @param {number} index */
  function selectedLabel(player, index) {
    if (player.userId) return `${player.displayName} · usuario ${player.userId.slice(0, 6)}`
    const duplicateNumber = selectedPlayers
      .slice(0, index + 1)
      .filter((item) => !item.userId && item.displayName.toLowerCase() === player.displayName.toLowerCase())
      .length
    const duplicates = selectedPlayers.filter((item) => !item.userId && item.displayName.toLowerCase() === player.displayName.toLowerCase()).length
    return duplicates > 1 ? `${player.displayName} · invitado ${duplicateNumber}` : player.displayName
  }

  /** @param {ProfileOption} player */
  function addRegistered(player) {
    selectedPlayers = [...selectedPlayers, { userId: player.id, displayName: player.displayName }]
    registered = registered.filter((p) => p.id !== player.id)
  }

  function addGuest() {
    const name = guestName.trim()
    if (!name) return
    selectedPlayers = [...selectedPlayers, {
      userId: null,
      clientKey: crypto.randomUUID(),
      displayName: name,
    }]
    guestName = ''
  }

  /** @param {number} idx */
  function remove(idx) {
    const removed = selectedPlayers[idx]
    selectedPlayers = selectedPlayers.filter((_, i) => i !== idx)
    if (removed.userId) {
      const player = registered.find((p) => p.id === removed.userId)
      const isExcluded = excludedPlayers.some((excluded) => excluded.userId === removed.userId)
      if (!player && !isExcluded) registered = [...registered, { id: removed.userId, displayName: removed.displayName }]
    }
  }

  let filtered = $derived(
    search.trim() ? registered.filter((p) => p.displayName.toLocaleLowerCase('es-AR').includes(search.trim().toLocaleLowerCase('es-AR'))) : registered
  )
</script>

<div class="selector">
  <h3>Jugadores</h3>

  {#if loadError}
    <p class="error" role="alert">{loadError}</p>
  {/if}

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

  <div class="add-registered">
    <label for="player-search">Buscar jugador registrado</label>
    <input id="player-search" type="search" bind:value={search} placeholder="Escribí el comienzo del nombre..." autocomplete="off" />
    {#if loading}
      <p class="hint">Cargando jugadores...</p>
    {:else if search && filtered.length > 0}
      <ul class="suggestions">
        {#each filtered as player}
          <li><button type="button" class="suggestion-item" onclick={() => addRegistered(player)}>
            {registeredLabel(player)}
          </button></li>
        {/each}
      </ul>
    {:else if search.trim().length >= 2 && filtered.length === 0 && !loading}
      <p class="hint">No se encontraron jugadores.</p>
    {:else if search && search.trim().length < 2}
      <p class="hint">Escribí al menos dos letras.</p>
    {/if}
  </div>

  <div class="add-guest">
    <label for="guest-name">Invitado</label>
    <div class="guest-controls">
      <input id="guest-name" type="text" bind:value={guestName} maxlength="80" placeholder="Nombre del invitado" autocomplete="off" />
      <button type="button" onclick={addGuest} disabled={!guestName.trim()}>Agregar</button>
    </div>
  </div>
</div>

<style>
  .selector { display: flex; flex-direction: column; gap: 1rem; }
  .selected { list-style: none; display: flex; flex-direction: column; gap: 0.5rem; }
  .selected li { display: flex; align-items: center; gap: 0.5rem; padding: 0.65rem 0.75rem; background: var(--surface-alt); border-radius: var(--radius-sm); border: 1px solid var(--border); }
  .selected li > span:first-child { min-width: 0; overflow-wrap: anywhere; }
  .organizer { flex-wrap: wrap; }
  .organizer .badge { color: var(--link); font-weight: 700; }
  .badge { font-size: 0.75rem; color: var(--text-secondary); background: var(--surface-alt); padding: 0.15rem 0.4rem; border-radius: 4px; }
  .remove { margin-left: auto; background: none; border: none; color: var(--danger); font-size: 1.1rem; cursor: pointer; }
  .add-registered { position: relative; display: flex; flex-direction: column; gap: 0.35rem; }
  .suggestions { position: absolute; top: calc(100% + 0.3rem); left: 0; right: 0; list-style: none; background: var(--surface-raised); border: 1px solid var(--border); border-radius: var(--radius); max-height: 200px; overflow-y: auto; z-index: 10; box-shadow: var(--shadow); }
  .suggestions .suggestion-item { display: block; width: 100%; padding: 0.5rem; cursor: pointer; background: none; border: none; text-align: left; font-size: 0.95rem; }
  .suggestions .suggestion-item:hover { background: var(--surface-alt); }
  .error { font-size: 0.85rem; color: var(--danger); text-align: center; padding: 0.5rem; background: var(--danger-bg); border-radius: var(--radius-sm); }
  .hint { font-size: 0.85rem; color: var(--text-secondary); padding: 0.5rem; }
  .add-guest { display: flex; flex-direction: column; gap: 0.35rem; }
  .guest-controls { display: flex; gap: 0.5rem; }
  .guest-controls input { flex: 1; min-width: 0; }
  label { font-size: 0.82rem; font-weight: 600; color: var(--text-secondary); }
  input { padding: 0.6rem; border: 1px solid var(--border); border-radius: var(--radius); font-size: 0.95rem; }
  button { padding: 0.6rem 1rem; background: var(--primary); color: white; border: none; border-radius: var(--radius-sm); cursor: pointer; font-weight: 700; }
  button:hover { background: var(--primary-hover); }
  button:disabled { opacity: 0.5; }
</style>
