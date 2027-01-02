<script>
  import { onMount } from 'svelte'
  import Modal from './Modal.svelte'
  import { createAssistantKey, getAssistantAccess, revokeAssistantKey } from '../lib/services/assistantService.js'
  import { userFacingError } from '../lib/utils/errors.js'
  import { formatDateTime } from '../lib/utils/format.js'

  /** @type {{onClose: () => void}} */
  let { onClose } = $props()
  const url = new URL('/mcp', window.location.origin).href
  let loading = $state(true)
  let busy = $state(false)
  /** @type {number | null} */
  let createdAt = $state(null)
  let token = $state('')
  let error = $state('')
  let feedback = $state('')
  let command = $derived(`claude mcp add --transport http poker-track ${url} --header "Authorization: Bearer ${token}"`)

  /** @param {() => Promise<{createdAt: number | null, token?: string}>} request @param {string} fallback */
  async function run(request, fallback) {
    busy = true
    error = ''
    feedback = ''
    try {
      const result = await request()
      createdAt = result.createdAt
      token = result.token ?? ''
      return true
    } catch (cause) {
      error = userFacingError(cause, fallback)
      return false
    } finally {
      busy = false
    }
  }

  onMount(async () => {
    await run(getAssistantAccess, 'No se pudo consultar la conexión')
    loading = false
  })

  const create = () => run(createAssistantKey, 'No se pudo generar la clave')

  async function revoke() {
    if (await run(revokeAssistantKey, 'No se pudo desconectar')) feedback = 'Listo. La clave dejó de funcionar.'
  }

  /** @param {string} text */
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text)
      feedback = 'Copiado.'
    } catch {
      feedback = 'Seleccioná el texto y copialo desde el campo.'
    }
  }
</script>

<Modal title="Conectar un asistente" {onClose} closeDisabled={busy}>
  <div class="access">
    <p>Preguntale a tu asistente de IA por tus resultados, tus deudas o la mesa en curso. Solo puede consultar: no puede cargar compras ni cambiar nada.</p>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if loading}
      <p class="hint" role="status">Cargando…</p>
    {:else if token}
      <p class="warning">Guardá la clave ahora: no se vuelve a mostrar. Quien la tenga puede ver tus partidas.</p>
      {#each [['Clave de acceso', token], ['Dirección del servidor', url], ['Comando para Claude Code', command]] as [label, value] (label)}
        <label>
          {label}
          <span class="field">
            <input {value} readonly />
            <button type="button" class="secondary" aria-label={`Copiar: ${label}`} onclick={() => copy(value)}>Copiar</button>
          </span>
        </label>
      {/each}
      <p class="hint">En otros asistentes, agregá un servidor MCP con la dirección y el encabezado <code>Authorization: Bearer</code> seguido de la clave.</p>
    {:else if createdAt}
      <p class="hint">Tenés una clave activa, creada el {formatDateTime(new Date(createdAt))}. Si la perdiste, generá otra: la anterior deja de funcionar.</p>
      <button type="button" onclick={create} disabled={busy}>Generar otra clave</button>
    {:else}
      <button type="button" onclick={create} disabled={busy}>Generar clave</button>
    {/if}
    {#if createdAt}<button type="button" class="secondary danger" onclick={revoke} disabled={busy}>Desconectar</button>{/if}
    {#if feedback}<p class="hint" role="status">{feedback}</p>{/if}
    <button type="button" class="secondary" onclick={onClose} disabled={busy}>Cerrar</button>
  </div>
</Modal>

<style>
  .access { display: grid; gap: 0.75rem; min-width: 0; }
  p { margin: 0; overflow-wrap: anywhere; }
  label { display: grid; gap: 0.35rem; min-width: 0; font-size: 0.9rem; font-weight: 650; }
  .field { display: flex; gap: 0.5rem; min-width: 0; }
  input { flex: 1; min-width: 0; min-height: 44px; padding: 0.5rem 0.75rem; border: 1px solid var(--border); border-radius: var(--radius-sm); }
  button { min-height: 44px; padding: 0.5rem 0.75rem; background: var(--primary); color: white; border: 1px solid transparent; border-radius: var(--radius-sm); font-size: 0.9rem; font-weight: 700; }
  button:disabled { opacity: 0.55; }
  .secondary { background: var(--surface-alt); color: var(--link); border-color: var(--border); }
  .danger { color: var(--danger); }
  .hint { color: var(--text-secondary); font-size: 0.85rem; }
  .warning { font-size: 0.9rem; font-weight: 650; }
  .error { color: var(--danger); font-size: 0.85rem; }
</style>
