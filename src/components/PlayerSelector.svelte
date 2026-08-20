<script>
  import { getAllPlayers } from '../lib/services/playerService.js'

  let { selectedPlayers = $bindable([]), excludedPlayers = [] } = $props()

  let registered = $state([])
  let search = $state('')
  let guestName = $state('')
  let loading = $state(false)
  let loadError = $state('')

  $effect(() => {
    loading = true
    loadError = ''
    getAllPlayers()
      .then((players) => {
        registered = players.filter((p) =>
          !selectedPlayers.some((sp) => sp.userId === p.id) &&
          !excludedPlayers.some((excluded) => excluded.userId === p.id)
        )
      })
      .catch(() => { loadError = 'Error al cargar jugadores' })
      .finally(() => { loading = false })
  })

  function addRegistered(player) {
    selectedPlayers = [...selectedPlayers, { userId: player.id, displayName: player.displayName }]
    registered = registered.filter((p) => p.id !== player.id)
  }

  function addGuest() {
    const name = guestName.trim()
    if (!name) return
    selectedPlayers = [...selectedPlayers, {
      userId: null,
      playerId: `guest-${crypto.randomUUID()}`,
      displayName: name,
    }]
    guestName = ''
  }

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
    search ? registered.filter((p) => p.displayName.toLowerCase().includes(search.toLowerCase())) : registered
  )
</script>

<div class="selector">
  <h3>Jugadores</h3>

  {#if loadError}
    <p class="error">{loadError}</p>
  {/if}

  {#if selectedPlayers.length > 0}
    <ul class="selected">
      {#each selectedPlayers as player, i}
        <li>
          <span>{player.displayName}</span>
          {#if !player.userId}<span class="badge">invitado</span>{/if}
          <button onclick={() => remove(i)} class="remove">x</button>
        </li>
      {/each}
    </ul>
  {/if}

  <div class="add-registered">
    <input type="text" bind:value={search} placeholder="Buscar jugador registrado..." />
    {#if loading}
      <p class="hint">Cargando jugadores...</p>
    {:else if search && filtered.length > 0}
      <ul class="suggestions">
        {#each filtered as player}
          <button class="suggestion-item" onclick={() => addRegistered(player)}>
            {player.displayName}
          </button>
        {/each}
      </ul>
    {/if}
  </div>

  <div class="add-guest">
    <input type="text" bind:value={guestName} placeholder="Nombre de invitado..." />
    <button onclick={addGuest} disabled={!guestName.trim()}>Agregar</button>
  </div>
</div>

<style>
  .selector { display: flex; flex-direction: column; gap: 1rem; }
  .selected { list-style: none; display: flex; flex-direction: column; gap: 0.5rem; }
  .selected li { display: flex; align-items: center; gap: 0.5rem; padding: 0.5rem; background: var(--surface); border-radius: var(--radius); border: 1px solid var(--border); }
  .badge { font-size: 0.75rem; color: var(--text-secondary); background: var(--surface-alt); padding: 0.15rem 0.4rem; border-radius: 4px; }
  .remove { margin-left: auto; background: none; border: none; color: var(--danger); font-size: 1.1rem; cursor: pointer; }
  .add-registered { position: relative; }
  .suggestions { position: absolute; top: 100%; left: 0; right: 0; list-style: none; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); max-height: 200px; overflow-y: auto; z-index: 10; }
  .suggestions .suggestion-item { display: block; width: 100%; padding: 0.5rem; cursor: pointer; background: none; border: none; text-align: left; font-size: 0.95rem; }
  .suggestions .suggestion-item:hover { background: var(--surface-alt); }
  .error { font-size: 0.85rem; color: var(--danger); text-align: center; padding: 0.5rem; background: var(--danger-bg); border-radius: var(--radius-sm); }
  .hint { font-size: 0.85rem; color: var(--text-secondary); padding: 0.5rem; }
  .add-guest { display: flex; gap: 0.5rem; }
  .add-guest input { flex: 1; }
  input { padding: 0.6rem; border: 1px solid var(--border); border-radius: var(--radius); font-size: 0.95rem; }
  button { padding: 0.6rem 1rem; background: var(--primary); color: white; border: none; border-radius: var(--radius); cursor: pointer; }
  button:disabled { opacity: 0.5; }
</style>
