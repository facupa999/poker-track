<script>
  import { cumulativeResults, sessionDateKey } from '../lib/utils/playerStats.js'
  /** @type {{sessions: ResultRow[]}} */
  let { sessions } = $props()
  let selected = $state(0)
  let points = $derived(cumulativeResults(sessions))
  let maximum = $derived(Math.max(0, ...points.map((point) => point.cumulative)))
  let minimum = $derived(Math.min(0, ...points.map((point) => point.cumulative)))
  /** @param {number} value */
  const y = (value) => 180 - (value - minimum) / (maximum - minimum || 1) * 150
  /** @param {number} index */
  const x = (index) => 80 + index / (points.length || 1) * 470
  let line = $derived([`${x(0)},${y(0)}`, ...points.map((point, index) => `${x(index + 1)},${y(point.cumulative)}`)].join(' '))
  let focused = $derived(points[Math.min(Number(selected), points.length - 1)])
  /** @param {number} number */
  const money = (number) => (number > 0 ? '+' : number < 0 ? '−' : '') + '$' + Math.abs(number).toLocaleString('es-AR')
</script>

<section class="chart" aria-label="Evolución del resultado acumulado">
  <h2>Resultado acumulado</h2>
  <p>Empieza en $0 y suma el resultado de cada partida incluida en los filtros.</p>
  {#if points.length > 0}
    <svg viewBox="0 0 580 215" role="img" aria-label={`Resultado acumulado de ${points.length} partidas: ${money(points[points.length - 1].cumulative)}`}>
      <line x1="80" x2="550" y1={y(0)} y2={y(0)} class="zero" />
      <text x="73" y="30" text-anchor="end">{money(maximum)}</text>
      <text x="73" y="185" text-anchor="end">{money(minimum)}</text>
      <polyline points={line} />
      {#if focused}<circle cx={x(Math.min(Number(selected), points.length - 1) + 1)} cy={y(focused.cumulative)} r="5" />{/if}
      <text x="80" y="207">Inicio</text>
      <text x="550" y="207" text-anchor="end">{points.length} partidas</text>
    </svg>
    <label>Explorar partida<input type="range" min="0" max={points.length - 1} step="1" bind:value={selected} aria-valuetext={focused ? `${focused.sessionName}: ${money(focused.cumulative)} acumulados` : ''} /></label>
    {#if focused}<p class="selected" role="status"><strong>{focused.sessionName}</strong> · {sessionDateKey(focused.closedAt)}<br />Partida: {money(focused.net)} · Acumulado: <strong>{money(focused.cumulative)}</strong></p>{/if}
  {:else}<p>No hay partidas con fecha de cierre para graficar.</p>{/if}
  {#if points.length < sessions.length}<p>Las partidas sin fecha figuran en los totales y el detalle, pero no en la curva.</p>{/if}
</section>

<style>
  .chart { margin-bottom: 1.5rem; padding: 1rem; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); }
  h2 { margin: 0 0 0.4rem; font-size: 1rem; }
  p, label { margin: 0; color: var(--text-secondary); font-size: 0.82rem; line-height: 1.5; }
  svg { width: 100%; display: block; margin-block: 0.75rem; overflow: visible; }
  text { fill: var(--text-secondary); font-size: 10px; }
  .zero { stroke: var(--border); stroke-dasharray: 4 4; }
  polyline { fill: none; stroke: var(--link); stroke-width: 3; stroke-linejoin: round; }
  circle { fill: var(--accent); stroke: var(--surface); stroke-width: 2; }
  label { display: flex; flex-direction: column; gap: 0.25rem; }
  input { width: 100%; min-height: 44px; accent-color: var(--primary); }
  .selected { padding: 0.6rem; background: var(--surface-alt); border-radius: var(--radius-sm); color: var(--text); }
</style>
