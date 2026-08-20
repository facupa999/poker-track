<script>
  import Router from 'svelte-spa-router'
  import { onAuthChange } from './lib/auth.js'
  import PwaInstall from './components/PwaInstall.svelte'
  import { enableNotifications, registerSW, showForegroundNotification } from './lib/notifications.js'
  import { onForegroundMessage } from './lib/messaging.js'
  import { initTheme } from './lib/theme.js'
  import Login from './routes/Login.svelte'
  import Register from './routes/Register.svelte'
  import Dashboard from './routes/Dashboard.svelte'
  import SessionView from './routes/SessionView.svelte'
  import History from './routes/History.svelte'
  import Stats from './routes/Stats.svelte'
  import Profile from './routes/Profile.svelte'
  import NotFound from './routes/NotFound.svelte'

  let user = $state(null)
  let loading = $state(true)

  initTheme()

  onAuthChange((u) => {
    user = u
    loading = false
    if (u) {
      registerSW()
      if ('Notification' in window && Notification.permission === 'granted') {
        enableNotifications(u.uid).catch((error) => {
          console.info('Notification registration refresh failed', error)
        })
      }
    }
  })

  $effect(() => {
    if (!user) return
    let unsubscribe = () => {}
    let disposed = false
    onForegroundMessage((payload) => showForegroundNotification(payload)).then((stop) => {
      if (disposed) stop()
      else unsubscribe = stop
    })
    return () => {
      disposed = true
      unsubscribe()
    }
  })

  let routes = $derived({
    '/': user ? Dashboard : Login,
    '/login': user ? Dashboard : Login,
    '/register': user ? Dashboard : Register,
    '/dashboard': user ? Dashboard : Login,
    '/session/:id': user ? SessionView : Login,
    '/history': user ? History : Login,
    '/stats': user ? Stats : Login,
    '/profile': user ? Profile : Login,
    '*': NotFound,
  })
</script>

{#if loading}
  <div class="loading-screen">
    <p>Cargando...</p>
  </div>
  {:else}
  {#key user}
    <Router {routes} />
    {#if user}
      <PwaInstall />
    {/if}
  {/key}
{/if}

<style>
  .loading-screen {
    display: flex;
    justify-content: center;
    align-items: center;
    min-height: 100dvh;
    color: #888;
  }
</style>
