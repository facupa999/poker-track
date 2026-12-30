import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'

// A tab left open during a deploy asks for files that no longer exist: load the new version, once.
window.addEventListener('vite:preloadError', (event) => {
  const key = 'pokertrack:reloaded-at'
  try {
    if (!navigator.onLine || Date.now() - Number(sessionStorage.getItem(key)) < 60_000) return
    sessionStorage.setItem(key, String(Date.now()))
  } catch {
    return
  }
  event.preventDefault()
  window.location.reload()
})

const target = document.getElementById('app')
if (!target) throw new Error('Falta el contenedor de la aplicación')
const app = mount(App, { target })

export default app
