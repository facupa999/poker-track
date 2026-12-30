<script>
  import { cumulativeResults } from '../lib/utils/playerStats.js'
  import { formatSignedMoney } from '../lib/utils/format.js'

  /** @type {{sessions: ResultRow[]}} */
  let { sessions } = $props()
  const TOP = 12
  const BOTTOM = 160
  // The drawing uses the real width, so labels keep their size on phones.
  let width = $state(320)
  /** @type {number | null} */
  let picked = $state(null)
  let points = $derived(cumulativeResults(sessions))
  let last = $derived(points.length - 1)
  let selected = $derived(Math.min(picked ?? last, last))
  let focused = $derived(points[selected])
  let maximum = $derived(Math.max(0, ...points.map((point) => point.cumulative)))
  let minimum = $derived(Math.min(0, ...points.map((point) => point.cumulative)))
  let left = $derived(12 + 7 * Math.max(formatSignedMoney(maximum).length, formatSignedMoney(minimum).length))
  let right = $derived(Math.max(left + 1, width - 8))
  /** @param {number} value */
  const y = (value) => BOTTOM - (value - minimum) / (maximum - minimum || 1) * (BOTTOM - TOP)
  /** @param {number} position */
  const x = (position) => left + position / (points.length || 1) * (right - left)
  let line = $derived([`${x(0)},${y(0)}`, ...points.map((point, index) => `${x(index + 1)},${y(point.cumulative)}`)].join(' '))
  let ticks = $derived([maximum, minimum].some((value) => Math.abs(y(value) - y(0)) < 16)
    ? [...new Set([maximum, minimum])]
    : [maximum, 0, minimum])

  $effect.pre(() => {
    sessions
    picked = null
  })

  /** @param {PointerEvent & {currentTarget: SVGElement}} event */
  function explore(event) {
    const position = event.clientX - event.currentTarget.getBoundingClientRect().left
    const nearest = Math.round((position - left) / (right - left) * points.length) - 1
    picked = Math.min(last, Math.max(0, nearest))
  }
</script>

<section class="chart" aria-label="Evolución del resultado acumulado">
  <h2>Resultado acumulado</h2>
  <p>Empieza en $0 y suma el resultado de cada partida incluida en los filtros.</p>
  {#if focused}
    <div class="plot" bind:clientWidth={width}>
      <svg viewBox={`0 0 ${width} 186`} role="img" onpointerdown={explore} onpointermove={explore}
        aria-label={`Resultado acumulado de ${points.length} ${points.length === 1 ? 'partida' : 'partidas'}: ${formatSignedMoney(points[last].cumulative)}`}>
        <line class="zero" x1={left} x2={right} y1={y(0)} y2={y(0)} />
        {#each ticks as value (value)}
          <text x={left - 8} y={y(value)} text-anchor="end" dominant-baseline="middle">{formatSignedMoney(value)}</text>
        {/each}
        <line class="cursor" x1={x(selected + 1)} x2={x(selected + 1)} y1={TOP} y2={BOTTOM} />
        <polyline points={line} />
        <circle cx={x(selected + 1)} cy={y(focused.cumulative)} r="5" />
        <text x={left} y="182">Inicio</text>
        <text x={right} y="182" text-anchor="end">{points.length} {points.length === 1 ? 'partida' : 'partidas'}</text>
      </svg>
    </div>
    <p class="selected">
      <strong>{focused.sessionName}</strong>{focused.groupName || focused.sessionLocation ? ` · ${focused.groupName || focused.sessionLocation}` : ''}<br />
      Partida: {formatSignedMoney(focused.net)} · Acumulado: <strong>{formatSignedMoney(focused.cumulative)}</strong>
    </p>
    {#if points.length > 1}
      <label>Explorar partida<input type="range" min="0" max={last} step="1" value={selected} oninput={(event) => picked = Number(event.currentTarget.value)}
        aria-valuetext={`${focused.sessionName}: ${formatSignedMoney(focused.cumulative)} acumulados`} /></label>
    {/if}
  {:else}<p>No hay partidas con fecha de cierre para graficar.</p>{/if}
  {#if points.length < sessions.length}<p>Las partidas sin fecha figuran en los totales y el detalle, pero no en la curva.</p>{/if}
</section>

<style>
  .chart { margin-bottom: 1.5rem; padding: 1rem; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); }
  h2 { margin: 0 0 0.4rem; font-size: 1rem; }
  p, label { margin: 0; color: var(--text-secondary); font-size: 0.82rem; line-height: 1.5; }
  .plot { margin-block: 0.75rem; }
  svg { width: 100%; height: 186px; display: block; touch-action: pan-y; }
  text { fill: var(--text-secondary); font-size: 12px; font-variant-numeric: tabular-nums; }
  .zero, .cursor { stroke: var(--border-strong); stroke-width: 1; }
  polyline { fill: none; stroke: var(--link); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
  circle { fill: var(--link); stroke: var(--surface); stroke-width: 2; }
  label { display: flex; flex-direction: column; gap: 0.25rem; margin-top: 0.75rem; }
  input { width: 100%; min-height: 44px; accent-color: var(--link); }
  .selected { padding: 0.6rem; background: var(--surface-alt); border-radius: var(--radius-sm); color: var(--text); overflow-wrap: anywhere; }
</style>
