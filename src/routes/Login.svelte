<script>
  import { link, push } from 'svelte-spa-router'
  import { login, loginWithGoogle, resetPassword } from '../lib/auth.js'
  import { destinationAfterAuth, invitePath } from '../lib/navigation.js'
  import { errorCode, userFacingError } from '../lib/utils/errors.js'

  let { params } = $props()
  let invitation = $derived(invitePath(params?.kind, params?.token))
  let email = $state('')
  let password = $state('')
  let error = $state('')
  let pendingAction = $state('')
  let message = $state('')
  const resetMessage = 'Si la cuenta admite contraseña, recibirás un enlace por email para configurarla.'

  /** @param {SubmitEvent} event */
  async function handleSubmit(event) {
    event.preventDefault()
    if (pendingAction) return
    pendingAction = 'email'
    error = ''
    message = ''
    try {
      await login(email, password)
      push(destinationAfterAuth())
    } catch (cause) {
      error = userFacingError(cause, 'No se pudo iniciar sesión')
    } finally {
      pendingAction = ''
    }
  }

  async function handleGoogle() {
    if (pendingAction) return
    pendingAction = 'google'
    error = ''
    message = ''
    try {
      await loginWithGoogle()
      push(destinationAfterAuth())
    } catch (cause) {
      error = userFacingError(cause, 'No se pudo iniciar sesión con Google')
    } finally {
      pendingAction = ''
    }
  }

  async function handleResetPassword() {
    if (pendingAction) return
    error = ''
    message = ''
    pendingAction = 'reset'
    try {
      await resetPassword(email)
      message = resetMessage
    } catch (cause) {
      if (errorCode(cause) === 'auth/user-not-found') message = resetMessage
      else error = userFacingError(cause, 'No se pudo enviar el enlace de recuperación')
    } finally {
      pendingAction = ''
    }
  }
</script>

<div class="auth-page">
  <div class="auth-card">
    <span class="brand-mark" aria-hidden="true">PT</span>
    <h1>Poker Track</h1>
    <p class="sub">{invitation ? 'Ingresá a tu cuenta para aceptar la invitación.' : 'Ingresá a tu cuenta'}</p>
    <form onsubmit={handleSubmit}>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      {#if message}<p class="success" role="status">{message}</p>{/if}
      <button type="button" onclick={handleGoogle} disabled={Boolean(pendingAction)} aria-describedby="google-login-help">
        {pendingAction === 'google' ? 'Conectando con Google…' : 'Ingresar con Google'}
      </button>
      <p class="method-help" id="google-login-help">Si creaste tu cuenta con Google, usá ese mismo botón para ingresar.</p>
      <div class="divider">O ingresá con email</div>
      <label for="login-email">Email</label>
      <input id="login-email" type="email" bind:value={email} autocomplete="email" required />
      <label for="login-password">Contraseña</label>
      <input id="login-password" type="password" bind:value={password} autocomplete="current-password" aria-describedby="login-password-help" required />
      <p class="method-help password-help" id="login-password-help">Usá tu contraseña de Poker Track.</p>
      <button type="submit" class="email-btn" disabled={Boolean(pendingAction)}>{pendingAction === 'email' ? 'Ingresando…' : 'Ingresar'}</button>
      <button type="button" class="text-button" onclick={handleResetPassword} disabled={Boolean(pendingAction)}>
        {pendingAction === 'reset' ? 'Enviando…' : 'Crear o recuperar contraseña'}
      </button>
      <a href={invitation ? invitation + '/register' : '/register'} use:link>¿No tenés cuenta? Registrate</a>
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
  .email-btn { background: var(--surface); color: var(--text); border: 1px solid var(--border); }
  .email-btn:hover { background: var(--surface-alt); }
  .method-help { margin-top: -0.2rem; color: var(--text-secondary); font-size: 0.85rem; }
  .password-help { text-align: left; }
  .divider { display: flex; align-items: center; gap: 1rem; color: var(--text-secondary); font-size: 0.85rem; }
  .divider::before, .divider::after { content: ''; flex: 1; height: 1px; background: var(--border); }
  .error { color: var(--danger); font-size: 0.85rem; background: var(--danger-bg); padding: 0.5rem 0.75rem; border-radius: var(--radius-sm); }
  .success { color: var(--success); font-size: 0.85rem; background: var(--success-bg); padding: 0.5rem 0.75rem; border-radius: var(--radius-sm); }
  .text-button { min-height: 36px; padding: 0.2rem; color: var(--link); background: transparent; }
  .text-button:hover { background: var(--surface-alt); }
  a { margin-top: 0.25rem; font-size: 0.9rem; }
</style>
