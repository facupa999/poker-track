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
  {#if showInstall}
    <button class="install-btn" onclick={install}>Instalar app</button>
  {:else if isIOS}
    <p class="ios-hint">Compartir → Agregar a pantalla de inicio</p>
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
