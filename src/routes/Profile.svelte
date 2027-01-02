<script>
  import { onDestroy } from 'svelte'
  import { push } from 'svelte-spa-router'
  import { auth, getPrivateProfile, logout, saveProfile, requireUser } from '../lib/auth.js'
  import { storage } from '../lib/firebase.js'
  import { deleteObject, getBlob, ref, uploadBytes } from 'firebase/storage'
  import AssistantAccess from '../components/AssistantAccess.svelte'
  import MobileNav from '../components/MobileNav.svelte'
  import { enableNotifications, notificationsAreReady } from '../lib/notifications.js'
  import { getTheme, toggleTheme } from '../lib/theme.js'
  import { errorCode, userFacingError } from '../lib/utils/errors.js'

  let displayName = $state(auth.currentUser?.displayName || '')
  let photoURL = $state('')
  /** @type {File | null} */
  let selectedFile = $state(null)
  let storedPreview = $state('')
  let selectedPreview = $state('')
  let hasStoredPhoto = $state(false)
  let confirmingPhotoRemoval = $state(false)
  let loading = $state(true)
  let saving = $state(false)
  let error = $state('')
  let success = $state('')
  let dark = $state(getTheme() === 'dark')
  let enablingNotifications = $state(false)
  let notificationsReady = $state(notificationsAreReady(auth.currentUser?.uid))
  let settingsMessage = $state('')
  let settingsError = $state(false)
  let loggingOut = $state(false)
  let connectingAssistant = $state(false)

  const avatarRef = () => ref(storage, `avatars/${requireUser().uid}/profile`)

  /** @param {string} url */
  function revokePreview(url) {
    if (url?.startsWith('blob:')) URL.revokeObjectURL(url)
  }

  function clearSelectedPreview() {
    revokePreview(selectedPreview)
    selectedPreview = ''
  }

  /** @param {string} url */
  function setStoredPreview(url) {
    revokePreview(storedPreview)
    storedPreview = url
    photoURL = url
  }

  onDestroy(() => {
    revokePreview(storedPreview)
    revokePreview(selectedPreview)
  })

  $effect(() => {
    let cancelled = false
    async function loadProfile() {
      try {
        const profile = await getPrivateProfile(requireUser().uid)
        if (cancelled) return
        displayName = profile?.displayName || auth.currentUser?.displayName || ''
        if (profile?.hasPhoto || profile?.photoURL) {
          try {
            const blob = await getBlob(avatarRef())
            if (cancelled) return
            hasStoredPhoto = true
            setStoredPreview(URL.createObjectURL(blob))
          } catch (cause) {
            if (errorCode(cause) !== 'storage/object-not-found') throw cause
            hasStoredPhoto = false
          }
        }
      } catch (cause) {
        if (!cancelled) error = userFacingError(cause, 'No se pudo cargar tu perfil')
      } finally {
        if (!cancelled) loading = false
      }
    }
    loadProfile()
    return () => { cancelled = true }
  })

  $effect(() => {
    /** @param {WindowEventMap['pokertrack:notification-state']} event */
    const handler = (event) => {
      if (event.detail?.userId === auth.currentUser?.uid) notificationsReady = event.detail.ready
    }
    window.addEventListener('pokertrack:notification-state', handler)
    return () => window.removeEventListener('pokertrack:notification-state', handler)
  })

  /** @param {Event & {currentTarget: HTMLInputElement}} event */
  function handleFile(event) {
    const file = event.currentTarget.files?.[0]
    error = ''
    if (!file) {
      selectedFile = null
      clearSelectedPreview()
      photoURL = storedPreview
      return
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      error = 'Elegí una imagen JPEG, PNG o WebP de hasta 5 MB.'
      selectedFile = null
      clearSelectedPreview()
      photoURL = storedPreview
      event.currentTarget.value = ''
      return
    }
    clearSelectedPreview()
    selectedFile = file
    selectedPreview = URL.createObjectURL(file)
    photoURL = selectedPreview
  }

  /** @param {SubmitEvent} event */
  async function handleSave(event) {
    event.preventDefault()
    if (saving) return
    saving = true
    error = ''
    success = ''
    try {
      let uploadedBlob = null
      if (selectedFile) {
        await uploadBytes(avatarRef(), selectedFile, { contentType: selectedFile.type })
        uploadedBlob = await getBlob(avatarRef())
      }
      await saveProfile({ displayName, hasPhoto: Boolean(selectedFile || hasStoredPhoto) })
      if (uploadedBlob) {
        clearSelectedPreview()
        setStoredPreview(URL.createObjectURL(uploadedBlob))
        hasStoredPhoto = true
      }
      selectedFile = null
      success = 'Perfil actualizado.'
    } catch (cause) {
      error = userFacingError(cause, 'No se pudo actualizar el perfil')
    } finally {
      saving = false
    }
  }

  async function removePhoto() {
    if (saving) return
    saving = true
    error = ''
    success = ''
    let deleted = false
    try {
      try { await deleteObject(avatarRef()) } catch (cause) {
        if (errorCode(cause) !== 'storage/object-not-found') throw cause
      }
      deleted = true
      await saveProfile({ displayName, hasPhoto: false })
      clearSelectedPreview()
      setStoredPreview('')
      hasStoredPhoto = false
      photoURL = ''
      selectedFile = null
      success = 'Foto eliminada.'
      confirmingPhotoRemoval = false
    } catch (cause) {
      if (deleted) {
        clearSelectedPreview()
        setStoredPreview('')
        hasStoredPhoto = false
        selectedFile = null
      }
      error = userFacingError(cause, 'No se pudo eliminar la foto')
    } finally {
      saving = false
    }
  }

  async function handleNotifications() {
    enablingNotifications = true
    settingsMessage = ''
    settingsError = false
    try {
      await enableNotifications(requireUser().uid)
      notificationsReady = true
      settingsMessage = 'Notificaciones activadas en este dispositivo.'
    } catch (cause) {
      settingsError = true
      settingsMessage = userFacingError(cause, 'No se pudieron activar las notificaciones')
    } finally {
      enablingNotifications = false
    }
  }

  async function handleLogout() {
    if (loggingOut) return
    loggingOut = true
    settingsMessage = ''
    try {
      await logout()
      push('/login')
    } catch (cause) {
      settingsError = true
      settingsMessage = userFacingError(cause, 'No se pudo cerrar la sesión')
    } finally {
      loggingOut = false
    }
  }
</script>

<div class="layout">
  <header>
    <button class="back-button" onclick={() => push('/')}>← Volver</button>
    <h1>Mi perfil</h1>
  </header>
  <main>
    {#if loading}
      <p class="status">Cargando...</p>
    {:else}
      <form onsubmit={handleSave} class="profile-card">
        {#if photoURL}<img class="avatar" src={photoURL} alt="Foto de perfil" />
        {:else}<div class="avatar fallback">{displayName.trim().slice(0, 1).toUpperCase() || '?'}</div>{/if}
        {#if error}<p class="error" role="alert">{error}</p>{/if}
        {#if success}<p class="success" role="status">{success}</p>{/if}
        <label for="display-name">Nombre visible</label>
        <input id="display-name" type="text" bind:value={displayName} maxlength="80" disabled={saving} required />
        <label for="photo">Foto opcional</label>
        <input id="photo" type="file" accept="image/jpeg,image/png,image/webp" onchange={handleFile} disabled={saving} />
        <p class="hint">JPEG, PNG o WebP; máximo 5 MB. Se descarga con tu sesión y no se publica en perfiles.</p>
        <button type="submit" disabled={saving}>{saving ? 'Guardando...' : 'Guardar cambios'}</button>
        {#if photoURL || hasStoredPhoto}
          {#if confirmingPhotoRemoval}
            <div class="photo-confirmation" role="group" aria-label="Confirmar eliminación de foto">
              <span>¿Eliminar definitivamente la foto?</span>
              <div>
                <button type="button" class="secondary" onclick={() => confirmingPhotoRemoval = false} disabled={saving}>Volver</button>
                <button type="button" class="danger-button" onclick={removePhoto} disabled={saving}>{saving ? 'Eliminando...' : 'Confirmar eliminación'}</button>
              </div>
            </div>
          {:else}
            <button type="button" class="secondary" onclick={() => confirmingPhotoRemoval = true} disabled={saving}>Eliminar foto</button>
          {/if}
        {/if}
      </form>
      <section class="settings-card" aria-labelledby="preferences-title">
        <div>
          <p class="settings-eyebrow">Aplicación</p>
          <h2 id="preferences-title">Preferencias</h2>
        </div>
        {#if settingsMessage}
          <p class:error={settingsError} class:success={!settingsError} role={settingsError ? 'alert' : 'status'}>{settingsMessage}</p>
        {/if}
        <button
          type="button"
          class="setting-row"
          onclick={() => { toggleTheme(); dark = getTheme() === 'dark' }}
        >
          <span>Tema de la aplicación</span>
          <strong>{dark ? 'Oscuro' : 'Claro'}</strong>
        </button>
        <button
          type="button"
          class="setting-row"
          onclick={handleNotifications}
          disabled={enablingNotifications}
        >
          <span>Notificaciones</span>
          <strong>{enablingNotifications ? 'Activando...' : notificationsReady ? 'Activadas' : 'Activar'}</strong>
        </button>
        <button type="button" class="setting-row" aria-haspopup="dialog" onclick={() => connectingAssistant = true}>
          <span>Conectar un asistente de IA</span>
          <strong aria-hidden="true">→</strong>
        </button>
        <button type="button" class="setting-row" onclick={() => push('/suggestions')}>
          <span>Proponer una mejora</span>
          <strong aria-hidden="true">→</strong>
        </button>
        <button type="button" class="setting-row logout-button" onclick={handleLogout} disabled={loggingOut}>
          <span>Cerrar sesión</span>
          <strong>{loggingOut ? 'Saliendo...' : 'Salir'}</strong>
        </button>
      </section>
    {/if}
  </main>
  <MobileNav active="profile" />
  {#if connectingAssistant}<AssistantAccess onClose={() => connectingAssistant = false} />{/if}
</div>

<style>
  .layout { min-height: 100dvh; }
  header { display: flex; align-items: center; gap: 0.75rem; min-height: var(--header-h); padding: 0.75rem clamp(1rem, 4vw, 2.5rem); background: var(--primary); color: white; box-shadow: 0 8px 28px rgba(5, 32, 26, 0.16); }
  header h1 { font-size: 1.15rem; margin: 0; letter-spacing: -0.025em; }
  header button { background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.22); color: white; border-radius: var(--radius-sm); min-height: 44px; padding: 0.5rem 0.85rem; }
  header button:hover { background: rgba(255,255,255,0.13); border-color: rgba(255,255,255,0.42); }
  main { padding: clamp(1.5rem, 4vw, 3rem) 1rem; }
  .profile-card { max-width: 480px; margin: 0 auto; display: flex; flex-direction: column; gap: 0.8rem; background: var(--surface); padding: clamp(1.25rem, 4vw, 2rem); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow); }
  .avatar { width: 104px; height: 104px; border-radius: 32px; object-fit: cover; align-self: center; border: 4px solid var(--surface); box-shadow: 0 0 0 1px var(--border), var(--shadow); margin-bottom: 0.5rem; }
  .fallback { display: grid; place-items: center; background: var(--primary); color: white; font-size: 2.25rem; font-weight: 700; }
  label { font-size: 0.9rem; font-weight: 600; }
  input { min-height: 46px; padding: 0.7rem 0.8rem; border: 1px solid var(--border); border-radius: var(--radius-sm); font-size: 1rem; }
  input::file-selector-button { margin-right: 0.6rem; padding: 0.35rem 0.7rem; color: var(--link); background: var(--surface-alt); border: 1px solid var(--border); border-radius: 8px; font: inherit; font-size: 0.85rem; font-weight: 650; }
  button { min-height: 46px; padding: 0.7rem; border: 0; border-radius: var(--radius-sm); background: var(--primary); color: white; font-weight: 700; }
  button:hover { background: var(--primary-hover); }
  .secondary { background: var(--surface-alt); color: var(--text); border: 1px solid var(--border); }
  .secondary:hover { background: var(--chip-bg); }
  .photo-confirmation { display: flex; flex-direction: column; gap: 0.5rem; padding: 0.7rem; color: var(--danger); background: var(--danger-bg); border-radius: var(--radius-sm); font-size: 0.88rem; }
  .photo-confirmation > div { display: flex; gap: 0.5rem; }
  .photo-confirmation button { flex: 1; }
  .danger-button { color: var(--danger); background: var(--surface); border: 1px solid currentColor; }
  .danger-button:hover { background: var(--danger-bg); }
  .hint, .status { color: var(--text-secondary); font-size: 0.85rem; margin: 0; }
  .error, .success { padding: 0.6rem; border-radius: var(--radius-sm); margin: 0; font-size: 0.9rem; }
  .error { background: var(--danger-bg); color: var(--danger); }
  .success { background: var(--success-bg); color: var(--success); }
  .settings-card { max-width: 480px; margin: 1rem auto 0; display: flex; flex-direction: column; gap: 0.65rem; padding: 1.25rem; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow-sm); }
  .settings-eyebrow { margin: 0 0 0.15rem; color: var(--link); font-size: 0.75rem; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; }
  h2 { margin: 0; font-size: 1.15rem; letter-spacing: -0.025em; }
  .setting-row { min-height: 50px; display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 0.75rem 0.85rem; color: var(--text); background: var(--surface-alt); border: 1px solid var(--border); text-align: left; }
  .setting-row:hover { background: var(--chip-bg); }
  .setting-row strong { color: var(--link); font-size: 0.88rem; }
  .logout-button { color: var(--danger); }
  .logout-button strong { color: var(--danger); }

  @media (max-width: 720px) {
    .layout { padding-bottom: calc(4.8rem + var(--safe-b)); }
    header { padding-inline: 1rem; }
    .back-button { display: none; }
  }
</style>
