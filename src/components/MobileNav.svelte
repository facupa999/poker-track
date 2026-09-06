<script>
  import { push } from 'svelte-spa-router'

  let { active } = $props()

  const items = [
    { id: 'table', label: 'Mesa', path: '/' },
    { id: 'history', label: 'Historial', path: '/history' },
    { id: 'stats', label: 'Estadísticas', path: '/stats' },
    { id: 'profile', label: 'Perfil', path: '/profile' },
  ]
</script>

<nav class="mobile-nav" aria-label="Navegación principal">
  {#each items as item}
    <button
      class:active={active === item.id}
      aria-current={active === item.id ? 'page' : undefined}
      onclick={() => push(item.path)}
    >
      <span class="nav-mark" aria-hidden="true"></span>
      <span>{item.label}</span>
    </button>
  {/each}
</nav>

<style>
  .mobile-nav { display: none; }

  @media (max-width: 720px) {
    .mobile-nav {
      position: fixed;
      inset: auto 0 0;
      z-index: 40;
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      padding: 0.45rem max(0.45rem, var(--safe-r)) calc(0.4rem + var(--safe-b)) max(0.45rem, var(--safe-l));
      background: color-mix(in srgb, var(--surface-raised) 94%, transparent);
      border-top: 1px solid var(--border);
      box-shadow: 0 -10px 30px rgba(5, 32, 26, 0.12);
      backdrop-filter: blur(18px);
    }

    button {
      min-width: 0;
      min-height: 52px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 0.32rem;
      padding: 0.3rem 0.15rem;
      color: var(--text-secondary);
      background: transparent;
      border: 0;
      border-radius: var(--radius-sm);
      font-size: 0.72rem;
      font-weight: 700;
    }

    button.active { color: var(--link); background: var(--success-bg); }
    .nav-mark { width: 19px; height: 3px; border-radius: 999px; background: currentColor; opacity: 0.4; }
    button.active .nav-mark { width: 28px; opacity: 1; }
  }
</style>
