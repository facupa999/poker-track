<script>
  import { untrack } from 'svelte'
  import { requireUser } from '../lib/auth.js'
  import { getResultTables } from '../lib/services/statsService.js'
  import { tableOptions } from '../lib/utils/playerStats.js'

  let { sessions, from = $bindable(''), to = $bindable(''), table = $bindable('') } = $props()
  /** @type {TableOption[]} */
  let known = $state([])
  /** @type {TableOption[] | null} */
  let allTables = $state(null)
  let loading = $state(false)
  let error = $state(false)
  let open = $state(false)
  let activeCount = $derived([from || to, table].filter(Boolean).length)
  let options = $derived([...new Map([...(allTables || []), ...known].map((item) => [item.value, item])).values()]
    .sort((a, b) => a.label.localeCompare(b.label, 'es-AR')))
  let groups = $derived(options.filter(({ value }) => value.startsWith('group:')))
  let places = $derived(options.filter(({ value }) => value.startsWith('place:')))

  $effect(() => {
    const found = tableOptions(sessions)
    if (found.length) untrack(() => remember(found))
  })

  /** @param {TableOption[]} found */
  function remember(found) {
    // Keep options from earlier pages and retain the selected table across filters.
    known = [...new Map([...known, ...found].map((item) => [item.value, item])).values()]
  }

  async function loadTables() {
    if (loading) return
    loading = true
    error = false
    try {
      allTables = await getResultTables(requireUser().uid)
    } catch {
      error = true
    } finally {
      loading = false
    }
  }
</script>

<section class="filters" aria-label="Filtrar partidas">
  <button type="button" class="toggle" aria-expanded={open} aria-controls="result-filters" onclick={() => open = !open}>
    <span>Filtrar por fecha o mesa{activeCount ? ` · ${activeCount} ${activeCount === 1 ? 'activo' : 'activos'}` : ''}</span>
    <span aria-hidden="true">{open ? '−' : '+'}</span>
  </button>
  <div class="content" class:open id="result-filters">
    <div class="fields">
      <label>Desde<input type="date" bind:value={from} /></label>
      <label>Hasta<input type="date" bind:value={to} /></label>
      <label>Mesa o lugar<select bind:value={table}>
        <option value="">Todas las mesas y lugares</option>
        {#if groups.length}
          <optgroup label="Mesas">{#each groups as item (item.value)}<option value={item.value}>{item.label}</option>{/each}</optgroup>
        {/if}
        <optgroup label="Lugares">
          {#each places as item (item.value)}<option value={item.value}>{item.label}</option>{/each}
          <option value="none">Sin lugar registrado</option>
        </optgroup>
      </select></label>
      <button onclick={() => { from = ''; to = ''; table = '' }} disabled={!from && !to && !table}>Limpiar filtros</button>
    </div>
    {#if !allTables}<button class="more-tables" onclick={loadTables} disabled={loading}>{loading ? 'Buscando mesas…' : 'Ver todas mis mesas y lugares'}</button>{/if}
    {#if error}<p class="error" role="alert">No se pudieron cargar las mesas y lugares. Volvé a intentar.</p>{/if}
    <p>Fechas de cierre en horario de Argentina. Los filtros abarcan todo tu historial.</p>
  </div>
  {#if from && to && from > to}<p class="error" role="alert">La fecha Desde debe ser igual o anterior a Hasta.</p>{/if}
</section>

<style>
  .filters { margin-bottom: 1rem; padding: 1rem; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); }
  .fields { display: grid; grid-template-columns: 1fr 1fr 1.4fr auto; align-items: end; gap: 0.75rem; }
  label { min-width: 0; display: flex; flex-direction: column; gap: 0.35rem; color: var(--text-secondary); font-size: 0.82rem; }
  input, select, button { min-width: 0; width: 100%; min-height: 44px; padding: 0.55rem; background: var(--surface-alt); color: var(--text); border: 1px solid var(--border); border-radius: var(--radius-sm); font: inherit; }
  button { color: var(--link); font-size: 0.85rem; font-weight: 650; }
  .toggle { display: none; }
  .more-tables { width: auto; margin-top: 0.65rem; }
  button:disabled { opacity: 0.5; }
  p { margin: 0.65rem 0 0; color: var(--text-secondary); font-size: 0.78rem; }
  .error { color: var(--danger); }
  @media (max-width: 720px) {
    .filters { padding: 0 1rem; }
    .toggle { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; min-height: 48px; padding: 0; background: transparent; border: 0; text-align: left; }
    .content { display: none; }
    .content.open { display: block; padding-bottom: 1rem; }
    .fields { grid-template-columns: 1fr 1fr; }
    .filters > .error { margin: 0 0 1rem; }
  }
</style>
