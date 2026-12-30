<script>
  let visible = $state(false)

  // Skip the notice while a normal connection replaces the cached data.
  $effect(() => {
    const timer = setTimeout(() => visible = true, 1500)
    return () => clearTimeout(timer)
  })
</script>

<div role="status">
  {#if visible}
    <p>Mostramos lo guardado en este dispositivo. Pueden faltar partidas hasta que recuperes la conexión.</p>
  {/if}
</div>

<style>
  p { margin: 0 0 1rem; padding: 0.65rem 0.8rem; border-radius: var(--radius-sm); color: var(--warning-text); background: var(--warning-bg); font-size: 0.85rem; }
</style>
