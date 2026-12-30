<script>
  import Router, { location } from 'svelte-spa-router'
  import { wrap } from 'svelte-spa-router/wrap'
  import { onAuthChange } from './lib/auth.js'
  import PwaInstall from './components/PwaInstall.svelte'
  import { enableNotifications, registerSW, showForegroundNotification } from './lib/notifications.js'
  import { onForegroundMessage } from './lib/messaging.js'
  import { initTheme } from './lib/theme.js'
  import Login from './routes/Login.svelte'
  import NotFound from './routes/NotFound.svelte'

  const Register = wrap({ asyncComponent: () => import('./routes/Register.svelte') })
  const Dashboard = wrap({ asyncComponent: () => import('./routes/Dashboard.svelte') })
  const SessionView = wrap({ asyncComponent: () => import('./routes/SessionView.svelte') })
  const History = wrap({ asyncComponent: () => import('./routes/History.svelte') })
  const Stats = wrap({ asyncComponent: () => import('./routes/Stats.svelte') })
  const Profile = wrap({ asyncComponent: () => import('./routes/Profile.svelte') })
  const Suggestions = wrap({ asyncComponent: () => import('./routes/Suggestions.svelte') })
  const Invite = wrap({ asyncComponent: () => import('./routes/Invite.svelte') })

  let user = $state(/** @type {import('firebase/auth').User | null} */ (null))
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
    '/suggestions': user ? Suggestions : Login,
    '/invite/:kind/:token/register': user ? Invite : Register,
    '/invite/:kind/:token': user ? Invite : Login,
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
    {#if user && ['/', '/dashboard'].includes($location)}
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
    color: var(--text-secondary);
  }
</style>
