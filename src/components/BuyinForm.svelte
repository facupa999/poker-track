<script>
  import { addBuyin } from '../lib/services/buyinService.js'

  let { sessionId, players, addedBy, onAdded } = $props()

  let selectedPlayer = $state('')
  let amount = $state('')
  let loading = $state(false)
  let error = $state('')

  const playerOptions = $derived(players.filter((p) => p.userId !== addedBy || true))

  async function handleSubmit(e) {
    e.preventDefault()
    if (!selectedPlayer || !amount) return
    loading = true
    const player = players.find((p) => p.userId === selectedPlayer || p.displayName === selectedPlayer)
    if (!player) return
    try {
      error = ''
      await addBuyin({
        sessionId,
        playerId: player.userId,
        playerDisplayName: player.displayName,
        amount: Number(amount),
        addedBy,
      })
      amount = ''
      onAdded?.()
    } catch {
      error = 'Error al agregar la compra'
    } finally {
      loading = false
    }
  }

  function selectPlayer(id) {
    selectedPlayer = id
  }
</script>

<form onsubmit={handleSubmit} class="buyin-form">
  <h3>Agregar compra</h3>
  {#if error}<p class="error">{error}</p>{/if}
  <div class="field">
    <label for="player-select">Jugador</label>
    <select id="player-select" bind:value={selectedPlayer}>
      <option value="">Seleccionar...</option>
      {#each players as p}
        <option value={p.userId || p.displayName}>{p.displayName}</option>
      {/each}
    </select>
  </div>
  <div class="field">
    <label for="amount-input">Monto ($)</label>
    <input id="amount-input" type="number" bind:value={amount} min="1" placeholder="0" />
  </div>
  <button type="submit" disabled={!selectedPlayer || !amount || loading}>
    {loading ? 'Agregando...' : 'Agregar'}
  </button>
</form>

<style>
  .buyin-form { display: flex; flex-direction: column; gap: 0.75rem; padding: 1rem; background: var(--surface); border-radius: var(--radius); box-shadow: var(--shadow-sm); }
  .buyin-form h3 { margin: 0; font-size: 1rem; }
  .field { display: flex; flex-direction: column; gap: 0.3rem; }
  .field label { font-size: 0.8rem; color: var(--text-secondary); font-weight: 600; }
  select, input { padding: 0.65rem; border: 1px solid var(--border); border-radius: var(--radius-sm); font-size: 0.95rem; background: var(--surface); }
  button { padding: 0.65rem; background: var(--primary); color: white; border: none; border-radius: var(--radius-sm); font-weight: 600; cursor: pointer; }
  button:disabled { opacity: 0.5; }
  .error { font-size: 0.85rem; color: var(--danger); text-align: center; padding: 0.5rem; background: var(--danger-bg); border-radius: var(--radius-sm); }
</style>
