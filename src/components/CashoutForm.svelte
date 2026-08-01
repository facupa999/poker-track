<script>
  import { replaceCashouts } from '../lib/services/cashoutService.js'

  let { sessionId, players, cashouts = [], addedBy, onDone } = $props()

  let amounts = $state({})

  $effect(() => {
    amounts = Object.fromEntries(players.map((p) => {
      const id = p.userId || p.playerId || p.displayName
      const amount = cashouts
        .filter((c) => c.playerId === id)
        .reduce((sum, c) => sum + c.amount, 0)
      return [id, amount || '']
    }))
  })

  const totalCashouts = $derived(
    Object.values(amounts).reduce((sum, amount) => sum + (Number(amount) || 0), 0)
  )

  let saving = $state(false)
  let error = $state('')

  const allEntered = $derived(players.every((p) => {
    const id = p.userId || p.playerId || p.displayName
    return amounts[id] !== undefined && amounts[id] !== ''
  }))

  async function handleSubmit() {
    saving = true
    error = ''
    try {
      await replaceCashouts({ sessionId, players, amounts, addedBy })
      onDone?.()
    } catch {
      error = 'Error al guardar cash-outs'
    } finally {
      saving = false
    }
  }

  function setAmount(id, val) {
    amounts = { ...amounts, [id]: val }
  }
</script>

<div class="cashout-form">
  <h3>Cash-outs — Stack final de cada jugador</h3>
  <p class="hint">Ingresá cuánto se lleva cada uno en efectivo</p>
  {#if error}<p class="error">{error}</p>{/if}
  <p class="hint">Total ingresado: ${totalCashouts.toLocaleString()}</p>
  {#each players as p}
    {@const id = p.userId || p.playerId || p.displayName}
    <div class="field">
      <label for="cashout-{id}">{p.displayName}</label>
      <input
        id="cashout-{id}"
        type="number"
        value={amounts[id] ?? ''}
        oninput={(e) => setAmount(id, e.target.value)}
        min="0"
        placeholder="0"
      />
    </div>
  {/each}
  <button onclick={handleSubmit} disabled={!allEntered || saving}>
    {saving ? 'Guardando...' : 'Calcular liquidación'}
  </button>
</div>

<style>
  .cashout-form { display: flex; flex-direction: column; gap: 0.75rem; padding: 1rem; background: var(--surface); border-radius: var(--radius); box-shadow: var(--shadow-sm); }
  .cashout-form h3 { margin: 0; font-size: 1rem; }
  .hint { font-size: 0.85rem; color: var(--text-secondary); }
  .field { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
  .field label { font-size: 0.95rem; font-weight: 600; }
  .field input { width: 120px; padding: 0.5rem; border: 1px solid var(--border); border-radius: var(--radius-sm); text-align: right; font-size: 0.95rem; }
  button { padding: 0.65rem; background: var(--accent); color: white; border: none; border-radius: var(--radius-sm); font-weight: 600; cursor: pointer; font-size: 1rem; }
  button:disabled { opacity: 0.5; }
  .error { font-size: 0.85rem; color: var(--danger); text-align: center; padding: 0.5rem; background: var(--danger-bg); border-radius: var(--radius-sm); }
</style>
