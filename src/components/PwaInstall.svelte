<script>
  let deferredPrompt = $state(null)
  let isInstalled = $state(false)
  let isIOS = $state(
    /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream
  )
  let isStandalone = $state(
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone
  )

  $effect(() => {
    if (isStandalone) return
    const handler = (e) => { e.preventDefault(); deferredPrompt = e }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  })

  async function install() {
    if (!deferredPrompt) return
    deferredPrompt.prompt()
    const result = await deferredPrompt.userChoice
    if (result.outcome === 'accepted') isInstalled = true
    deferredPrompt = null
  }
</script>

{#if !isStandalone}
  {#if deferredPrompt}
    <button class="install-btn" onclick={install}>
      Instalar app
    </button>
  {:else if isIOS}
    <p class="ios-hint">
      Compartir → Agregar a pantalla de inicio
    </p>
  {/if}
{/if}

<style>
  .install-btn {
    background: white;
    color: var(--primary);
    border: none;
    padding: 0.4rem 0.85rem;
    border-radius: var(--radius-sm);
    font-size: 0.85rem;
    font-weight: 600;
    min-height: 44px;
    cursor: pointer;
    white-space: nowrap;
  }

  .ios-hint {
    font-size: 0.75rem;
    color: rgba(255,255,255,0.75);
    margin: 0;
    white-space: nowrap;
  }
</style>
