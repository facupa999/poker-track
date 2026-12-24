<script>
  import { listenActivity } from '../lib/services/activityService.js'
  import { buildActivity, activityCategory, activityTitle, activityDescription } from '../lib/utils/activity.js'
  import { timestampMillis } from '../lib/utils/playerStats.js'
  let { session, buyins, cashouts, earlyExits, advancePayments, settlements } = $props()
  let open = $state(false)
  /** @type {ActivityEvent[]} */
  let events = $state([])
  let loading = $state(true)
  let error = $state('')
  let retry = $state(0)
  let category = $state('')
  let search = $state('')
  let visibleLimit = $state(50)
  let timeline = $derived(buildActivity({ events, session, buyins, cashouts, earlyExits, advancePayments, settlements }))
  let filtered = $derived(timeline.filter((event) => (!category || activityCategory(event.type) === category)
    && `${event.actorName} ${activityTitle(event)} ${activityDescription(event)} ${event.details?.reason || ''}`.toLocaleLowerCase('es-AR').includes(search.trim().toLocaleLowerCase('es-AR'))))
  $effect(() => { category; search; visibleLimit = 50 })
  $effect(() => {
    retry
    if (!open) return
    loading = true
    error = ''
    return listenActivity(session.id, (items) => { events = items; loading = false }, () => {
      error = 'No se pudo cargar el registro de movimientos.'
      loading = false
    })
  })
  /** @param {DateValue} value */
  function date(value) {
    const millis = timestampMillis(value)
    return millis === null ? 'Fecha no registrada' : new Intl.DateTimeFormat('es-AR', {
      timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'short', timeStyle: 'medium',
    }).format(new Date(millis))
  }
</script>

<details class="timeline" bind:open>
  <summary>Registro de movimientos</summary>
  {#if open}
    <p class="hint">Del más reciente al más antiguo · Horario de Argentina.</p>
    {#if error}<p class="error" role="alert">{error}</p><button onclick={() => retry++}>Reintentar</button>
    {:else if loading}<p class="hint" role="status">Cargando movimientos...</p>
    {:else}
      <div class="filters">
        <label>Tipo<select bind:value={category}><option value="">Todos</option><option value="buyins">Compras</option><option value="exits">Salidas</option><option value="payments">Pagos</option><option value="table">Mesa y cierre</option></select></label>
        <label>Buscar<input type="search" bind:value={search} placeholder="Jugador, acción o motivo" /></label>
      </div>
      {#if timeline.some((event) => event.legacy)}<p class="hint">Los registros anteriores se reconstruyen con los datos disponibles. Pueden faltar autores, fechas o cambios intermedios.</p>{/if}
      <p class="hint" role="status">{filtered.length} {filtered.length === 1 ? 'movimiento' : 'movimientos'}</p>
      <ol>
        {#each filtered.slice(0, visibleLimit) as event (event.id)}
          <li>
            <span class="date">{date(event.occurredAt)}{event.legacy ? ' · Registro anterior' : ''}</span>
            <strong>{activityTitle(event)}</strong>
            <span>{activityDescription(event)}</span>
            <span class="actor">Por: {event.actorName || 'Autor no registrado'}</span>
            {#if event.details?.reason}<p class="reason">Motivo: {event.details.reason}</p>{/if}
            {#if event.details?.amounts}
              <details class="amounts"><summary>Ver montos por jugador</summary>
                {#each event.details.amounts as item}<p>{item.playerName}: ${Number(item.amount).toLocaleString('es-AR')}</p>{/each}
              </details>
            {/if}
          </li>
        {/each}
      </ol>
      {#if filtered.length > visibleLimit}<button onclick={() => visibleLimit += 50}>Cargar movimientos anteriores</button>{/if}
      {#if filtered.length === 0}<p class="hint">No hay movimientos para esta búsqueda.</p>{/if}
    {/if}
  {/if}
</details>

<style>
  .timeline { padding: 1rem; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); }
  summary { min-height: 44px; padding-block: 0.6rem; cursor: pointer; font-weight: 700; }
  .hint, .date, .actor { color: var(--text-secondary); font-size: 0.8rem; }
  .hint { margin: 0.5rem 0; }
  .filters { display: grid; grid-template-columns: 1fr 2fr; gap: 0.65rem; margin-block: 0.75rem; }
  label { min-width: 0; display: flex; flex-direction: column; gap: 0.3rem; font-size: 0.8rem; }
  input, select, button { width: 100%; min-width: 0; min-height: 44px; padding: 0.55rem; color: var(--text); background: var(--surface-alt); border: 1px solid var(--border); border-radius: var(--radius-sm); }
  ol { list-style: none; display: flex; flex-direction: column; margin-block: 0.75rem; }
  li { display: flex; flex-direction: column; gap: 0.35rem; margin-left: 0.3rem; border-left: 2px solid var(--border); padding: 0.6rem 0 1rem 1rem; font-size: 0.88rem; overflow-wrap: anywhere; }
  .reason { margin: 0; padding: 0.5rem; border-radius: var(--radius-sm); background: var(--surface-alt); }
  .error { color: var(--danger); }
  .amounts { font-size: 0.8rem; }
  @media (max-width: 400px) { .filters { grid-template-columns: 1fr; } }
</style>
