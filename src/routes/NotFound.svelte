<script>
  import { push } from 'svelte-spa-router'
</script>

<main class="not-found">
  <h1>Página no encontrada</h1>
  <p>La dirección que abriste no existe.</p>
  <button onclick={() => push('/')}>Volver al inicio</button>
</main>

<style>
  .not-found { min-height: 100dvh; display: grid; place-content: center; gap: 0.75rem; padding: 1.5rem; text-align: center; }
  h1 { font-size: 1.4rem; }
  p { color: var(--text-secondary); }
  button { padding: 0.7rem 1rem; border: 0; border-radius: var(--radius-sm); background: var(--primary); color: white; font-weight: 600; }
</style>
