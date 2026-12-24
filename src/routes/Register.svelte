<script>
  import { link, push } from 'svelte-spa-router'
  import { register } from '../lib/auth.js'
  import { destinationAfterAuth, invitePath } from '../lib/navigation.js'
  import { userFacingError } from '../lib/utils/errors.js'

  let { params } = $props()
  let invitation = $derived(invitePath(params?.kind, params?.token))
  let displayName = $state('')
  let email = $state('')
  let password = $state('')
  let passwordConfirmation = $state('')
  let error = $state('')
  let loading = $state(false)

  /** @param {SubmitEvent} event */
  async function handleSubmit(event) {
    event.preventDefault()
    loading = true
    error = ''
    if (password !== passwordConfirmation) {
      error = 'Las contraseñas no coinciden.'
      loading = false
      return
    }
    try {
      await register(email, password, displayName)
      push(destinationAfterAuth())
    } catch (cause) {
      error = userFacingError(cause, 'No se pudo crear la cuenta')
    } finally {
      loading = false
    }
  }
</script>

<div class="auth-page">
  <div class="auth-card">
    <span class="brand-mark" aria-hidden="true">PT</span>
    <h1>Poker Track</h1>
    <p class="sub">{invitation ? 'Creá tu cuenta para aceptar la invitación.' : 'Creá tu cuenta'}</p>
    <form onsubmit={handleSubmit}>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      <label for="register-name">Nombre visible</label>
      <input id="register-name" type="text" bind:value={displayName} autocomplete="name" maxlength="80" required />
      <label for="register-email">Email</label>
      <input id="register-email" type="email" bind:value={email} autocomplete="email" required />
      <label for="register-password">Contraseña</label>
      <input id="register-password" type="password" bind:value={password} autocomplete="new-password" minlength="6" required />
      <label for="register-password-confirmation">Repetir contraseña</label>
      <input id="register-password-confirmation" type="password" bind:value={passwordConfirmation} autocomplete="new-password" minlength="6" required />
      <button type="submit" disabled={loading}>{loading ? 'Registrando...' : 'Registrarse'}</button>
      <a href={invitation || '/login'} use:link>¿Ya tenés cuenta? Ingresá</a>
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
  .error { color: var(--danger); font-size: 0.85rem; background: var(--danger-bg); padding: 0.5rem 0.75rem; border-radius: var(--radius-sm); }
  a { margin-top: 0.25rem; font-size: 0.9rem; }
</style>
