<script>
  import { replaceCashouts } from '../lib/services/cashoutService.js'

  let { sessionId, players, cashouts = [], expectedTotal, disabled = false, onDone } = $props()
  let amounts = $state({})
  let saving = $state(false)
  let error = $state('')

  $effect(() => {
    const hasSavedCashouts = cashouts.length > 0
    amounts = Object.fromEntries(players.map((player) => {
      const id = player.userId || player.playerId || player.displayName
      const amount = cashouts
        .filter((cashout) => cashout.playerId === id)
        .reduce((sum, cashout) => sum + cashout.amount, 0)
      return [id, amount > 0 || hasSavedCashouts ? amount : '']
    }))
  })

  let totalCashouts = $derived(
    Object.values(amounts).reduce((sum, amount) => sum + (Number(amount) || 0), 0)
  )
  let allValid = $derived(players.every((player) => {
    const id = player.userId || player.playerId || player.displayName
    const raw = amounts[id]
    const value = Number(raw)
    return raw !== undefined && raw !== ''
      && Number.isSafeInteger(value) && value >= 0 && value <= 100_000_000
  }))
  let balanced = $derived(allValid && totalCashouts === expectedTotal)
  let difference = $derived(expectedTotal - totalCashouts)

  async function handleSubmit(event) {
    event.preventDefault()
    if (!balanced || disabled) return
    saving = true
    error = ''
    try {
      const normalized = Object.fromEntries(Object.entries(amounts).map(([id, amount]) => [id, Number(amount)]))
      await replaceCashouts({ sessionId, amounts: normalized })
      onDone?.()
    } catch (cause) {
      error = cause.message || 'No se pudieron guardar los cash-outs'
    } finally {
      saving = false
    }
  }

  function setAmount(id, value) {
    amounts = { ...amounts, [id]: value }
  }
</script>

<form class="cashout-form" onsubmit={handleSubmit}>
  <h3>Cash-outs — Stack final de cada jugador</h3>
  <p class="hint">Ingresá cuánto se lleva cada uno en efectivo, incluido cero.</p>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <div class="balance" class:balanced>
    <span>Ingresado <strong>${totalCashouts.toLocaleString()}</strong></span>
    <span>Pozo <strong>${expectedTotal.toLocaleString()}</strong></span>
  </div>
  {#if allValid && !balanced}
    <p class="difference" role="status">
      {difference > 0 ? `Faltan $${difference.toLocaleString()}` : `Sobran $${Math.abs(difference).toLocaleString()}`}
    </p>
  {/if}
  {#each players as player}
    {@const id = player.userId || player.playerId || player.displayName}
    <div class="field">
      <label for="cashout-{id}">{player.displayName}</label>
      <input
        id="cashout-{id}"
        type="number"
        value={amounts[id] ?? ''}
        oninput={(event) => setAmount(id, event.currentTarget.value)}
        min="0"
        max="100000000"
        step="1"
        inputmode="numeric"
        placeholder="0"
        disabled={disabled || saving}
        required
      />
    </div>
  {/each}
  <button type="submit" disabled={!balanced || saving || disabled}>
    {saving ? 'Guardando...' : balanced ? 'Calcular liquidación' : 'El total debe coincidir con el pozo'}
  </button>
</form>

<style>
  .cashout-form { display: flex; flex-direction: column; gap: 0.75rem; padding: 1rem; background: var(--surface); border-radius: var(--radius); box-shadow: var(--shadow-sm); }
  h3 { margin: 0; font-size: 1rem; }
  .hint { margin: 0; font-size: 0.85rem; color: var(--text-secondary); }
  .balance { display: flex; justify-content: space-between; gap: 1rem; padding: 0.65rem; border-radius: var(--radius-sm); background: var(--warning-bg); color: var(--warning-text); }
  .balance.balanced { background: var(--success-bg); color: var(--success); }
  .difference { margin: 0; text-align: center; color: var(--warning-text); font-weight: 600; font-size: 0.9rem; }
  .field { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
  .field label { font-size: 0.95rem; font-weight: 600; }
  .field input { width: 130px; padding: 0.55rem; border: 1px solid var(--border); border-radius: var(--radius-sm); text-align: right; }
  button { padding: 0.65rem; background: var(--accent); color: white; border: none; border-radius: var(--radius-sm); font-weight: 600; font-size: 0.95rem; }
  button:disabled { opacity: 0.55; }
  .error { margin: 0; font-size: 0.85rem; color: var(--danger); text-align: center; padding: 0.5rem; background: var(--danger-bg); border-radius: var(--radius-sm); }
</style>
