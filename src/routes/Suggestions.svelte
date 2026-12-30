<script>
  import { push } from 'svelte-spa-router'
  import { auth, isGlobalAdmin } from '../lib/auth.js'
  import { getSuggestions, setSuggestionStatus, submitSuggestion } from '../lib/services/suggestionService.js'
  import { userFacingError } from '../lib/utils/errors.js'
  import MobileNav from '../components/MobileNav.svelte'

  /** @type {Record<string,string>} */
  const statuses = {
    pending: 'Pendiente',
    planned: 'Planificada',
    implemented: 'Implementada',
    declined: 'Descartada',
  }
  const dateLabel = new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeZone: 'America/Argentina/Buenos_Aires' })

  let title = $state('')
  let description = $state('')
  let sending = $state(false)
  let sent = $state(false)
  let submitError = $state('')
  /** @type {Suggestion[]} */
  let suggestions = $state([])
  let loading = $state(false)
  let resultLimit = $state(25)
  let refresh = $state(0)
  let updating = $state('')
  let reviewError = $state('')
  let showAll = $state(false)
  let canReview = $derived($isGlobalAdmin && showAll)

  $effect(() => {
    refresh
    const userId = auth.currentUser?.uid
    if (!userId) return
    let disposed = false
    loading = true
    reviewError = ''
    getSuggestions(resultLimit + 1, canReview ? undefined : userId).then((items) => {
      if (!disposed) suggestions = items
    }).catch((cause) => {
      if (!disposed) reviewError = userFacingError(cause, 'No se pudieron cargar las propuestas')
    }).finally(() => {
      if (!disposed) loading = false
    })
    return () => { disposed = true }
  })

  /** @param {SubmitEvent} event */
  async function send(event) {
    event.preventDefault()
    if (sending || !title.trim() || !description.trim()) return
    sending = true
    sent = false
    submitError = ''
    try {
      await submitSuggestion(title.trim(), description.trim())
      title = ''
      description = ''
      sent = true
      refresh++
    } catch (cause) {
      submitError = userFacingError(cause, 'No se pudo enviar la propuesta')
    } finally {
      sending = false
    }
  }

  /** @param {Suggestion} item @param {HTMLSelectElement} select */
  async function review(item, select) {
    const status = select.value
    if (!canReview || updating || status === item.status) return
    updating = item.id
    reviewError = ''
    try {
      await setSuggestionStatus(item.id, status)
      suggestions = suggestions.map((suggestion) => suggestion.id === item.id ? { ...suggestion, status } : suggestion)
    } catch (cause) {
      select.value = item.status
      reviewError = userFacingError(cause, 'No se pudo actualizar el estado')
    } finally {
      updating = ''
    }
  }
</script>

<header>
  <button type="button" onclick={() => push('/profile')}>← Perfil</button>
  <h1>Proponer una mejora</h1>
</header>
<main>
  <form onsubmit={send}>
    <label for="title">Título</label>
    <input id="title" bind:value={title} maxlength="100" disabled={sending} required />
    <label for="description">¿Qué cambiarías y por qué?</label>
    <textarea id="description" bind:value={description} maxlength="2000" rows="5" disabled={sending} required></textarea>
    <button type="submit" disabled={sending || !title.trim() || !description.trim()}>
      {sending ? 'Enviando…' : 'Enviar propuesta'}
    </button>
    {#if sent}<p role="status">Propuesta enviada.</p>{/if}
    {#if submitError}<p class="error" role="alert">{submitError}</p>{/if}
  </form>

  <section aria-labelledby="suggestions-title">
      <div class="section-heading">
        <h2 id="suggestions-title">{canReview ? 'Propuestas recibidas' : 'Mis propuestas'}</h2>
        {#if $isGlobalAdmin}
          <button type="button" onclick={() => { showAll = !showAll; resultLimit = 25; suggestions = [] }} disabled={Boolean(updating)}>
            {canReview ? 'Ver mis propuestas' : 'Ver todas las propuestas'}
          </button>
        {/if}
        <button type="button" onclick={() => refresh++} disabled={loading || Boolean(updating)}>Actualizar</button>
      </div>
      {#if reviewError}<p class="error" role="alert">{reviewError}</p>{/if}
      {#if loading}<p role="status">Cargando propuestas…</p>{/if}
      {#if !loading && !reviewError && suggestions.length === 0}<p>Todavía no hay propuestas.</p>{/if}
      {#each suggestions.slice(0, resultLimit) as item (item.id)}
        <article>
          <h3>{item.title}</h3>
          {#if item.createdAt}<time datetime={item.createdAt.toDate().toISOString()}>{dateLabel.format(item.createdAt.toDate())}</time>{/if}
          <p class="description">{item.description}</p>
          {#if canReview}
            <label for={'status-' + item.id}>Estado</label>
            <select id={'status-' + item.id} value={item.status} disabled={loading || Boolean(updating)} onchange={(event) => review(item, event.currentTarget)}>
              {#each Object.entries(statuses) as [value, label] (value)}
                <option {value}>{label}</option>
              {/each}
            </select>
          {:else}
            <p class="status-label">{statuses[item.status] || 'Pendiente'}</p>
          {/if}
        </article>
      {/each}
      {#if suggestions.length > resultLimit}
        <button type="button" onclick={() => resultLimit += 25} disabled={loading || Boolean(updating)}>Cargar más propuestas</button>
      {/if}
  </section>
</main>
<MobileNav active="profile" />

<style>
  header { display: flex; align-items: center; gap: 0.75rem; min-height: var(--header-h); padding: 0.75rem clamp(1rem, 4vw, 2.5rem); background: var(--primary); color: white; box-shadow: 0 8px 28px rgba(5, 32, 26, 0.16); }
  header h1 { font-size: 1.15rem; margin: 0; letter-spacing: -0.025em; }
  header button { min-height: 44px; padding: 0.5rem 0.85rem; background: rgba(255,255,255,0.06); color: white; border: 1px solid rgba(255,255,255,0.22); border-radius: var(--radius-sm); }
  header button:hover { background: rgba(255,255,255,0.13); border-color: rgba(255,255,255,0.42); }
  main { width: min(100%, 720px); margin-inline: auto; padding: 1.25rem 1rem calc(6rem + var(--safe-b)); }
  form, article { display: grid; gap: 0.55rem; padding: 1rem; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); }
  label { font-size: 0.9rem; font-weight: 600; }
  input, textarea, select { min-width: 0; min-height: 46px; padding: 0.65rem 0.8rem; border: 1px solid var(--border); border-radius: var(--radius-sm); }
  textarea { resize: vertical; }
  main button { min-height: 44px; padding: 0.55rem 0.9rem; color: var(--link); background: var(--surface-alt); border: 1px solid var(--border); border-radius: var(--radius-sm); font-size: 0.9rem; font-weight: 700; }
  main button:hover { background: var(--chip-bg); }
  form button[type='submit'] { color: white; background: var(--primary); border-color: transparent; }
  form button[type='submit']:hover { background: var(--primary-hover); }
  main button:disabled { opacity: 0.55; }
  form [role='status'] { color: var(--success); }
  select { justify-self: start; }
  section { display: grid; gap: 0.75rem; margin-top: 1.75rem; }
  .section-heading { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.5rem; }
  h2, h3, p { margin: 0; }
  h2 { font-size: 1.15rem; letter-spacing: -0.025em; }
  h3 { font-size: 1rem; }
  time { font-size: 0.85rem; color: var(--text-secondary); }
  h3, .description { overflow-wrap: anywhere; }
  .description { white-space: pre-wrap; }
  .status-label { color: var(--text-secondary); font-weight: 700; }
  .error { color: var(--danger); }
</style>
