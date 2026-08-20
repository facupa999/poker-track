<script>
  import { link, push } from 'svelte-spa-router'
  import { login, loginWithGoogle } from '../lib/auth.js'
  import { destinationAfterAuth } from '../lib/navigation.js'

  let email = $state('')
  let password = $state('')
  let error = $state('')
  let loading = $state(false)

  async function handleSubmit(event) {
    event.preventDefault()
    loading = true
    error = ''
    try {
      await login(email, password)
      push(destinationAfterAuth())
    } catch (cause) {
      error = cause.code === 'auth/invalid-credential'
        ? 'El email o la contraseña no son correctos.'
        : (cause.message || 'No se pudo iniciar sesión')
    } finally {
      loading = false
    }
  }

  async function handleGoogle() {
    loading = true
    error = ''
    try {
      await loginWithGoogle()
      push(destinationAfterAuth())
    } catch (cause) {
      error = cause.code === 'auth/popup-closed-by-user'
        ? 'Se cerró la ventana de Google antes de completar el ingreso.'
        : (cause.message || 'No se pudo iniciar sesión con Google')
    } finally {
      loading = false
    }
  }
</script>

<div class="auth-page">
  <div class="auth-card">
    <h1>Poker Track</h1>
    <p class="sub">Ingresá a tu cuenta</p>
    <form onsubmit={handleSubmit}>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      <label for="login-email">Email</label>
      <input id="login-email" type="email" bind:value={email} autocomplete="email" required />
      <label for="login-password">Contraseña</label>
      <input id="login-password" type="password" bind:value={password} autocomplete="current-password" required />
      <button type="submit" disabled={loading}>{loading ? 'Ingresando...' : 'Ingresar'}</button>
      <div class="divider">o</div>
      <button type="button" class="google-btn" onclick={handleGoogle} disabled={loading}>Ingresar con Google</button>
      <a href="/register" use:link>¿No tenés cuenta? Registrate</a>
    </form>
  </div>
</div>

<style>
  .auth-page { display: flex; align-items: center; justify-content: center; min-height: 100dvh; padding: 1.5rem; }
  .auth-card { width: 100%; max-width: 380px; text-align: center; }
  h1 { font-size: 1.8rem; color: var(--link); margin-bottom: 0.25rem; }
  .sub { color: var(--text-secondary); margin-bottom: 1.5rem; }
  form { display: flex; flex-direction: column; gap: 0.75rem; }
  label { text-align: left; font-size: 0.85rem; font-weight: 600; color: var(--text-secondary); margin-bottom: -0.45rem; }
  input { padding: 0.75rem; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface); }
  button { padding: 0.75rem; background: var(--primary); color: white; border: none; border-radius: var(--radius-sm); font-weight: 600; }
  button:disabled { opacity: 0.6; }
  .google-btn { background: white; color: #333; border: 1px solid var(--border); display: flex; align-items: center; justify-content: center; }
  .divider { display: flex; align-items: center; gap: 1rem; color: var(--text-secondary); font-size: 0.85rem; }
  .divider::before, .divider::after { content: ''; flex: 1; height: 1px; background: var(--border); }
  .error { color: var(--danger); font-size: 0.85rem; background: var(--danger-bg); padding: 0.5rem 0.75rem; border-radius: var(--radius-sm); }
  a { font-size: 0.9rem; }
</style>
