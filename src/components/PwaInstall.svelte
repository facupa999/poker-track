<script>
  /** @type {InstallPrompt | null} */
  let deferredPrompt = $state(null)
  let isIOS = $state(/iPad|iPhone|iPod/.test(navigator.userAgent))
  let isStandalone = $state(
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone
  )
  let installError = $state('')
  let dismissed = $state(Number(localStorage.getItem('pokertrack:pwa-dismissed-at') || 0) > Date.now() - 30 * 24 * 60 * 60 * 1000)

  $effect(() => {
    if (window.__deferredPrompt) {
      deferredPrompt = window.__deferredPrompt
      return
    }
    /** @param {InstallPrompt} e */
    const handler = (e) => {
      e.preventDefault()
      window.__deferredPrompt = e
      deferredPrompt = e
    }
    const installed = () => {
      deferredPrompt = null
      window.__deferredPrompt = null
      isStandalone = true
    }
    window.addEventListener('beforeinstallprompt', handler)
    window.addEventListener('appinstalled', installed)
    return () => {
      window.removeEventListener('beforeinstallprompt', handler)
      window.removeEventListener('appinstalled', installed)
    }
  })

  async function install() {
    if (!deferredPrompt) return
    installError = ''
    const prompt = deferredPrompt
    deferredPrompt = null
    window.__deferredPrompt = null
    try {
      await prompt.prompt()
      const result = await prompt.userChoice
      if (result.outcome !== 'accepted') dismiss()
    } catch {
      installError = 'No se pudo abrir la instalación. Probá desde el menú del navegador.'
    }
  }

  function dismiss() {
    dismissed = true
    localStorage.setItem('pokertrack:pwa-dismissed-at', String(Date.now()))
  }
</script>

{#if !isStandalone && !dismissed && (deferredPrompt || isIOS)}
  <div class="pwa-banner">
    {#if deferredPrompt}
      <button class="install-btn" onclick={install}>Instalar app</button>
    {:else if isIOS}
      <p class="ios-hint">Compartir → Agregar a pantalla de inicio</p>
    {/if}
    {#if installError}<p class="install-error" role="alert">{installError}</p>{/if}
    <button class="dismiss-btn" onclick={dismiss} aria-label="Ocultar sugerencia de instalación">×</button>
  </div>
{/if}

<style>
  .pwa-banner {
    position: fixed;
    bottom: calc(1.5rem + var(--safe-b));
    left: 1.5rem;
    z-index: 50;
    display: flex;
    align-items: center;
    gap: 0.4rem;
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
  .dismiss-btn { width: 34px; height: 34px; padding: 0; color: var(--text-secondary); background: var(--surface); border: 1px solid var(--border); border-radius: 50%; box-shadow: var(--shadow); }
  .install-error { max-width: 260px; margin: 0; padding: 0.5rem; color: var(--danger); background: var(--danger-bg); border-radius: var(--radius-sm); font-size: 0.78rem; }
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
