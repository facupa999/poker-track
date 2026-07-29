<script module>
  let deferredPrompt = null
  let promptFired = false

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferredPrompt = e
    promptFired = true
  })
</script>

<script>
  let showInstall = $state(false)
  let isIOS = $state(/iPad|iPhone|iPod/.test(navigator.userAgent))
  let isStandalone = $state(
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone
  )

  $effect(() => {
    showInstall = promptFired && !!deferredPrompt
  })

  async function install() {
    if (!deferredPrompt) return
    deferredPrompt.prompt()
    const result = await deferredPrompt.userChoice
    if (result.outcome === 'accepted') showInstall = false
    deferredPrompt = null
    promptFired = false
  }
</script>

{#if !isStandalone}
  <div class="pwa-banner">
    {#if showInstall}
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
    background: white;
    color: var(--primary);
    border: none;
    padding: 0.6rem 1.2rem;
    border-radius: var(--radius);
    font-size: 0.9rem;
    font-weight: 600;
    min-height: 44px;
    cursor: pointer;
    box-shadow: var(--shadow-lg);
  }
  .ios-hint {
    font-size: 0.8rem;
    color: var(--text-secondary);
    margin: 0;
    background: var(--surface);
    padding: 0.6rem 1rem;
    border-radius: var(--radius);
    box-shadow: var(--shadow-lg);
  }
</style>
