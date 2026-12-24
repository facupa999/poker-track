<script>
  let { step = 1, complete = false } = $props()
  const steps = ['Cargar fichas', 'Revisar montos', 'Cerrar partida']
</script>

<nav aria-label="Progreso del cierre" class="closing-progress">
  <p role="status">{complete ? 'Partida cerrada' : `Cierre en curso · Paso ${step} de 3`}</p>
  <ol>
    {#each steps as label, index}
      <li class:current={!complete && step === index + 1} class:done={complete || step > index + 1} aria-current={!complete && step === index + 1 ? 'step' : undefined}>
        <span aria-hidden="true">{complete || step > index + 1 ? '✓' : index + 1}</span>
        {label}
        {#if complete || step > index + 1}<span class="sr-only">completado</span>{/if}
      </li>
    {/each}
  </ol>
</nav>

<style>
  .closing-progress { padding: 1rem; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); }
  p { margin: 0 0 0.75rem; color: var(--text-secondary); font-size: 0.82rem; font-weight: 650; }
  ol { list-style: none; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.5rem; }
  li { display: flex; flex-direction: column; align-items: flex-start; gap: 0.4rem; font-size: 0.8rem; color: var(--text-secondary); }
  li span[aria-hidden] { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--surface-alt); border: 1px solid var(--border); font-weight: 750; }
  .current { color: var(--text); font-weight: 750; }
  .current span[aria-hidden] { color: white; background: var(--primary); border-color: var(--primary); }
  .done span[aria-hidden] { color: var(--success); background: var(--success-bg); border-color: var(--success); }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
</style>
