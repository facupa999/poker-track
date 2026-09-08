<script>
  import { link, push } from 'svelte-spa-router'
  import { login, loginWithGoogle, resetPassword } from '../lib/auth.js'
  import { destinationAfterAuth } from '../lib/navigation.js'
  import { userFacingError } from '../lib/utils/errors.js'

  let email = $state('')
  let password = $state('')
  let error = $state('')
  let loading = $state(false)
  let message = $state('')

  async function handleSubmit(event) {
    event.preventDefault()
    loading = true
    error = ''
    message = ''
    try {
      await login(email, password)
      push(destinationAfterAuth())
    } catch (cause) {
      error = userFacingError(cause, 'No se pudo iniciar sesión')
    } finally {
      loading = false
    }
  }

  async function handleGoogle() {
    loading = true
    error = ''
    message = ''
    try {
      await loginWithGoogle()
      push(destinationAfterAuth())
    } catch (cause) {
      error = userFacingError(cause, 'No se pudo iniciar sesión con Google')
    } finally {
      loading = false
    }
  }

  async function handleResetPassword() {
    error = ''
    message = ''
    loading = true
    try {
      await resetPassword(email)
      message = 'Si existe una cuenta con ese email, recibirás un enlace para recuperar la contraseña.'
    } catch (cause) {
      error = userFacingError(cause, 'No se pudo enviar el enlace de recuperación')
    } finally {
      loading = false
    }
  }
</script>

<div class="auth-page">
  <div class="auth-card">
    <span class="brand-mark" aria-hidden="true">PT</span>
    <h1>Poker Track</h1>
    <p class="sub">Ingresá a tu cuenta</p>
    <form onsubmit={handleSubmit}>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      {#if message}<p class="success" role="status">{message}</p>{/if}
      <label for="login-email">Email</label>
      <input id="login-email" type="email" bind:value={email} autocomplete="email" required />
      <label for="login-password">Contraseña</label>
      <input id="login-password" type="password" bind:value={password} autocomplete="current-password" required />
      <button type="submit" disabled={loading}>{loading ? 'Ingresando...' : 'Ingresar'}</button>
      <button type="button" class="text-button" onclick={handleResetPassword} disabled={loading}>Olvidé mi contraseña</button>
      <div class="divider">o</div>
      <button type="button" class="google-btn" onclick={handleGoogle} disabled={loading}>Ingresar con Google</button>
      <a href="/register" use:link>¿No tenés cuenta? Registrate</a>
    </form>
  </div>
</div>

<style>
  .auth-page { display: flex; align-items: center; justify-content: center; min-height: 100dvh; padding: 1.5rem; }
  .auth-card { width: 100%; max-width: 420px; padding: clamp(1.5rem, 5vw, 2.4rem); text-align: center; background: color-mix(in srgb, var(--surface) 94%, transparent); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow-lg); backdrop-filter: blur(12px); }
  .brand-mark { display: grid; place-items: center; width: 58px; height: 58px; margin: 0 auto 1.1rem; border-radius: 18px; color: white; background: var(--primary); font-size: 0.85rem; font-weight: 900; letter-spacing: -0.04em; box-shadow: 0 10px 28px color-mix(in srgb, var(--primary) 28%, transparent); }
  h1 { font-size: 2rem; color: var(--text); margin-bottom: 0.3rem; letter-spacing: -0.045em; }
  .sub { color: var(--text-secondary); margin-bottom: 1.8rem; }
  form { display: flex; flex-direction: column; gap: 0.85rem; }
  label { text-align: left; font-size: 0.85rem; font-weight: 600; color: var(--text-secondary); margin-bottom: -0.45rem; }
  input { min-height: 48px; padding: 0.75rem 0.9rem; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface); }
  button { min-height: 48px; padding: 0.75rem; background: var(--primary); color: white; border: none; border-radius: var(--radius-sm); font-weight: 700; }
  button:hover { background: var(--primary-hover); }
  button:disabled { opacity: 0.6; }
  .google-btn { background: var(--surface); color: var(--text); border: 1px solid var(--border); display: flex; align-items: center; justify-content: center; }
  .google-btn:hover { background: var(--surface-alt); }
  .divider { display: flex; align-items: center; gap: 1rem; color: var(--text-secondary); font-size: 0.85rem; }
  .divider::before, .divider::after { content: ''; flex: 1; height: 1px; background: var(--border); }
  .error { color: var(--danger); font-size: 0.85rem; background: var(--danger-bg); padding: 0.5rem 0.75rem; border-radius: var(--radius-sm); }
  .success { color: var(--success); font-size: 0.85rem; background: var(--success-bg); padding: 0.5rem 0.75rem; border-radius: var(--radius-sm); }
  .text-button { min-height: 36px; padding: 0.2rem; color: var(--link); background: transparent; }
  .text-button:hover { background: var(--surface-alt); }
  a { margin-top: 0.25rem; font-size: 0.9rem; }
</style>
