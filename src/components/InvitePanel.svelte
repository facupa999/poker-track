<script>
  import Modal from './Modal.svelte'
  import { playerKey } from '../../functions/sessionPlayers.js'
  import { createInviteLink } from '../lib/services/inviteService.js'
  import { invitePath } from '../lib/navigation.js'
  import { userFacingError } from '../lib/utils/errors.js'
  import { formatDateTime } from '../lib/utils/format.js'

  /** @type {{sessionId: string, players: Player[], canInvite?: boolean, disabled?: boolean}} */
  let { sessionId, players, canInvite = false, disabled = false } = $props()
  // Legacy guests with the same name share a key, so their seats cannot be told apart.
  let guests = $derived(players.filter((player) => !player.userId
    && players.filter((other) => playerKey(other) === playerKey(player)).length === 1))
  let show = $state(false)
  let selected = $state('')
  let url = $state('')
  let qr = $state('')
  let expires = $state(0)
  let busy = $state(false)
  let error = $state('')
  let feedback = $state('')
  const canShare = typeof navigator.share === 'function'

  function clearLink() {
    url = ''
    qr = ''
    expires = 0
    error = ''
    feedback = ''
  }

  function open() {
    if (selected ? !guests.some((guest) => playerKey(guest) === selected) : !canInvite) {
      selected = canInvite ? '' : playerKey(guests[0])
      clearLink()
    }
    if (expires <= Date.now()) clearLink()
    show = true
  }

  /** @param {SubmitEvent} event */
  async function generate(event) {
    event.preventDefault()
    if (busy || disabled || (!selected && !canInvite)) return
    busy = true
    clearLink()
    try {
      const result = await createInviteLink(sessionId, selected)
      url = new URL(`/#${invitePath(selected ? 'asiento' : 'partida', result.token)}`, window.location.origin).href
      expires = result.expiresAt
      try {
        const { default: QRCode } = await import('qrcode')
        qr = await QRCode.toDataURL(url, { width: 216, margin: 3 })
      } catch {
        feedback = 'El enlace está listo. No se pudo generar el código QR.'
      }
    } catch (cause) {
      error = userFacingError(cause, 'No se pudo crear el enlace')
    } finally {
      busy = false
    }
  }

  async function share() {
    feedback = ''
    try {
      await navigator.share({
        title: 'Poker Track',
        text: selected ? 'Vinculá tu cuenta a tu asiento en la partida' : 'Sumate a la partida',
        url,
      })
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === 'AbortError')) await copy()
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      feedback = 'Enlace copiado.'
    } catch {
      feedback = 'Seleccioná el enlace y copialo desde el campo.'
    }
  }
</script>

{#if canInvite || guests.length}
  <button type="button" class="invite-trigger" aria-haspopup="dialog" onclick={open} {disabled}>
    {canInvite ? 'Invitar con enlace o QR' : 'Vincular asiento de invitado'}
  </button>
{/if}

{#if show}
  <Modal title={canInvite ? 'Invitación a la mesa' : 'Vincular asiento de invitado'} onClose={() => show = false} closeDisabled={busy}>
    <form onsubmit={generate}>
      <label for="invite-seat">Tipo de acceso</label>
      <select id="invite-seat" bind:value={selected} onchange={clearLink} disabled={busy || disabled}>
        {#if canInvite}<option value="">Agregar jugador nuevo</option>{/if}
        {#each guests as guest (playerKey(guest))}
          <option value={playerKey(guest)}>Vincular a {guest.displayName}{guest.seatNumber ? ` · Lugar ${guest.seatNumber}` : ''}</option>
        {/each}
      </select>
      <p class="hint">
        {selected
          ? 'El enlace vincula una sola cuenta al asiento y a sus movimientos. Compartilo con ese invitado.'
          : 'Quien reciba el enlace podrá sumarse con su cuenta mientras la partida esté en juego.'}
      </p>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      {#if !url}
        <button type="submit" disabled={busy || disabled}>{busy ? 'Generando…' : 'Generar invitación'}</button>
      {/if}
    </form>
    {#if url}
      {#if qr}<img class="qr" src={qr} width="216" height="216" alt="Código QR de la invitación" />{/if}
      <p class="hint">Vence el <time datetime={new Date(expires).toISOString()}>{formatDateTime(new Date(expires))}</time>.</p>
      <div class="link-field">
        <label for="invite-url">Enlace de invitación</label>
        <input id="invite-url" value={url} readonly />
        {#if canShare}<button type="button" onclick={share}>Compartir enlace</button>{/if}
        <button type="button" class:invite-trigger={canShare} onclick={copy}>Copiar enlace</button>
      </div>
    {/if}
    {#if feedback}<p class="hint" role="status">{feedback}</p>{/if}
    <button type="button" class="invite-trigger" onclick={() => show = false} disabled={busy}>Cerrar</button>
  </Modal>
{/if}

<style>
  form, .link-field { display: grid; gap: 0.55rem; min-width: 0; }
  .qr { display: block; max-width: 100%; height: auto; margin-inline: auto; border-radius: var(--radius-sm); }
  label { font-weight: 650; }
  input, select, button { min-width: 0; min-height: 44px; padding: 0.5rem 0.75rem; border-radius: var(--radius-sm); }
  input, select { width: 100%; border: 1px solid var(--border); }
  button { background: var(--primary); color: white; border: 1px solid transparent; font-size: 0.9rem; font-weight: 700; }
  button:disabled { opacity: 0.55; }
  .invite-trigger { background: var(--surface-alt); color: var(--link); border-color: var(--border); }
  .hint, .error { margin: 0; font-size: 0.85rem; overflow-wrap: anywhere; }
  .hint { color: var(--text-secondary); }
  .error { color: var(--danger); }
</style>
