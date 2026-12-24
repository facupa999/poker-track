<script>
  import { replace } from 'svelte-spa-router'
  import { auth } from '../lib/auth.js'
  import { invitePath } from '../lib/navigation.js'
  import { joinFromInvite } from '../lib/services/inviteService.js'
  import { userFacingError } from '../lib/utils/errors.js'

  let { params } = $props()
  let valid = $derived(Boolean(invitePath(params?.kind, params?.token)))
  let claiming = $derived(params?.kind === 'asiento')
  let sending = $state(false)
  let error = $state('')

  async function accept() {
    if (sending || !valid) return
    sending = true
    error = ''
    try {
      const sessionId = await joinFromInvite(params.token)
      await replace(`/session/${sessionId}`)
    } catch (cause) {
      error = userFacingError(cause, 'No se pudo aceptar la invitación')
    } finally {
      sending = false
    }
  }
</script>

<main>
  <section class="invite-card" aria-labelledby="invite-title">
    <h1 id="invite-title">{claiming ? 'Vinculá tu asiento' : 'Invitación a una partida'}</h1>
    {#if valid}
      <p>{claiming
        ? 'Vas a asociar los movimientos de un asiento invitado a tu cuenta.'
        : 'Aceptá la invitación para sumarte a la partida.'}</p>
      {#if auth.currentUser?.displayName}
        <p class="account">Cuenta activa <strong>{auth.currentUser.displayName}</strong></p>
      {/if}
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      <button type="button" class="primary" onclick={accept} disabled={sending}>
        {sending ? 'Aceptando…' : claiming ? 'Vincular mi asiento' : 'Sumarme a la partida'}
      </button>
    {:else}
      <p class="error" role="alert">El enlace de invitación no es válido.</p>
    {/if}
    <button type="button" class="secondary" onclick={() => replace('/dashboard')} disabled={sending}>Ir al inicio</button>
  </section>
</main>

<style>
  main { display: grid; min-height: 100dvh; place-items: center; padding: 1.25rem; }
  .invite-card { display: grid; gap: 0.8rem; width: min(100%, 420px); padding: clamp(1rem, 4vw, 2rem); border-radius: var(--radius-lg); border: 1px solid var(--border); background: var(--surface); box-shadow: var(--shadow-sm); }
  h1, p { margin: 0; overflow-wrap: anywhere; }
  h1 { font-size: clamp(1.4rem, 5vw, 1.9rem); }
  p { color: var(--text-secondary); }
  .account { font-size: 0.9rem; }
  .error { padding: 0.65rem; color: var(--danger); background: var(--danger-bg); border-radius: var(--radius-sm); }
  button { min-height: 44px; padding: 0.55rem 0.75rem; border: 1px solid transparent; border-radius: var(--radius-sm); font-weight: 700; }
  button:disabled { opacity: 0.55; }
  .primary { background: var(--primary); color: white; }
  .secondary { background: var(--surface-alt); color: var(--link); border-color: var(--border); }
</style>
