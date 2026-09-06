<script>
  import { push } from 'svelte-spa-router'
</script>

<main class="not-found">
  <h1>Página no encontrada</h1>
  <p>La dirección que abriste no existe.</p>
  <button onclick={() => push('/')}>Volver al inicio</button>
</main>

<style>
  .not-found { width: min(calc(100% - 2rem), 460px); min-height: auto; margin: 15dvh auto 0; display: grid; place-content: center; gap: 0.75rem; padding: clamp(2rem, 6vw, 3rem); text-align: center; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow); }
  h1 { font-size: 1.55rem; letter-spacing: -0.03em; }
  p { color: var(--text-secondary); }
  button { min-height: 46px; padding: 0.7rem 1rem; border: 0; border-radius: var(--radius-sm); background: var(--primary); color: white; font-weight: 700; }
  button:hover { background: var(--primary-hover); }
</style>
