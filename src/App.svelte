<script>
  import Router, { push } from 'svelte-spa-router'
  import { onAuthChange } from './lib/auth.js'
  import PwaInstall from './components/PwaInstall.svelte'
  import { registerSW, requestPermission } from './lib/notifications.js'
  import { onForegroundMessage } from './lib/messaging.js'
  import { initTheme } from './lib/theme.js'
  import Login from './routes/Login.svelte'
  import Register from './routes/Register.svelte'
  import Dashboard from './routes/Dashboard.svelte'
  import SessionView from './routes/SessionView.svelte'
  import History from './routes/History.svelte'
  import Stats from './routes/Stats.svelte'
  import Profile from './routes/Profile.svelte'

  let user = $state(null)
  let loading = $state(true)

  initTheme()

  onAuthChange(async (u) => {
    user = u
    loading = false
    if (u) {
      await registerSW()
      requestPermission(u.uid)
    }
  })

  $effect(() => {
    if (!user) return
    return onForegroundMessage((payload) => {
      const notification = payload.notification
      if (notification && Notification.permission === 'granted') {
        const visibleNotification = new Notification(notification.title, {
          body: notification.body,
          icon: '/favicon.svg',
          data: payload.data,
        })
        visibleNotification.onclick = () => {
          visibleNotification.close()
          window.focus()
          if (payload.data?.sessionId) push(`/session/${payload.data.sessionId}`)
        }
      }
    })
  })

  let routes = $derived({
    '/': user ? Dashboard : Login,
    '/login': Login,
    '/register': Register,
    '/dashboard': user ? Dashboard : Login,
    '/session/:id': user ? SessionView : Login,
    '/history': user ? History : Login,
    '/stats': user ? Stats : Login,
    '/profile': user ? Profile : Login,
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
