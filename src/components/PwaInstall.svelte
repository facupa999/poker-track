<script>
  let deferredPrompt = $state(null)
  let isIOS = $state(/iPad|iPhone|iPod/.test(navigator.userAgent))
  let isStandalone = $state(
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone
  )

  $effect(() => {
    if (window.__deferredPrompt) {
      deferredPrompt = window.__deferredPrompt
      return
    }
    const handler = (e) => { e.preventDefault(); deferredPrompt = e }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  })

  async function install() {
    if (!deferredPrompt) return
    deferredPrompt.prompt()
    const result = await deferredPrompt.userChoice
    deferredPrompt = null
  }
</script>

{#if !isStandalone}
  <div class="pwa-banner">
    {#if deferredPrompt}
      <button class="install-btn" onclick={install}>Instalar app</button>
    {:else if isIOS}
      <p class="ios-hint">Compartir → Agregar a pantalla de inicio</p>
    {/if}
  </div>
{/if}

<style>
  .pwa-banner {
    position: fixed;
    bottom: calc(1.5rem + var(--safe-b));
    left: 1.5rem;
    z-index: 50;
  }
  .install-btn {
    background: var(--surface);
    color: var(--link);
    border: 1px solid var(--border);
    padding: 0.6rem 1.2rem;
    border-radius: var(--radius);
    font-size: 0.9rem;
    font-weight: 600;
    min-height: 44px;
    cursor: pointer;
    box-shadow: var(--shadow-lg);
  }
  .install-btn:hover { background: var(--surface-alt); }
  .ios-hint {
    font-size: 0.8rem;
    color: var(--text-secondary);
    margin: 0;
    background: var(--surface);
    padding: 0.6rem 1rem;
    border-radius: var(--radius);
    box-shadow: var(--shadow-lg);
  }

  @media (max-width: 720px) {
    .pwa-banner { right: 5.5rem; bottom: calc(5.35rem + var(--safe-b)); left: 0.75rem; }
    .ios-hint { width: fit-content; max-width: 100%; }
  }
</style>
