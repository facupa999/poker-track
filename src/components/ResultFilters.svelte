<script>
  let { sessions, from = $bindable(''), to = $bindable(''), location = $bindable('') } = $props()
  let locations = $derived([...new Set(sessions.map((session) => session.sessionLocation).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es-AR')))
</script>

<section class="filters" aria-label="Filtrar partidas">
  <div class="fields">
    <label>Desde<input type="date" bind:value={from} /></label>
    <label>Hasta<input type="date" bind:value={to} /></label>
    <label>Lugar<select bind:value={location}>
      <option value="">Todos los lugares</option>
      {#each locations as place}<option value={`place:${place}`}>{place}</option>{/each}
      {#if sessions.some((session) => !session.sessionLocation)}<option value="none">Sin lugar registrado</option>{/if}
    </select></label>
    <button onclick={() => { from = ''; to = ''; location = '' }} disabled={!from && !to && !location}>Limpiar filtros</button>
  </div>
  <p>Fechas de cierre en horario de Argentina. Los filtros abarcan todo tu historial.</p>
  {#if from && to && from > to}<p class="error" role="alert">La fecha Desde debe ser igual o anterior a Hasta.</p>{/if}
</section>

<style>
  .filters { margin-bottom: 1rem; padding: 1rem; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); }
  .fields { display: grid; grid-template-columns: 1fr 1fr 1.4fr auto; align-items: end; gap: 0.75rem; }
  label { min-width: 0; display: flex; flex-direction: column; gap: 0.35rem; color: var(--text-secondary); font-size: 0.82rem; }
  input, select, button { min-width: 0; width: 100%; min-height: 44px; padding: 0.55rem; background: var(--surface-alt); color: var(--text); border: 1px solid var(--border); border-radius: var(--radius-sm); font: inherit; }
  button { color: var(--link); font-size: 0.85rem; font-weight: 650; }
  button:disabled { opacity: 0.5; }
  p { margin: 0.65rem 0 0; color: var(--text-secondary); font-size: 0.78rem; }
  .error { color: var(--danger); }
  @media (max-width: 640px) { .fields { grid-template-columns: 1fr 1fr; } }
</style>
