<script>
  import { push } from 'svelte-spa-router'
  import { auth, getPrivateProfile, logout, saveProfile } from '../lib/auth.js'
  import { storage } from '../lib/firebase.js'
  import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage'
  import MobileNav from '../components/MobileNav.svelte'
  import { enableNotifications } from '../lib/notifications.js'
  import { getTheme, toggleTheme } from '../lib/theme.js'

  let displayName = $state(auth.currentUser?.displayName || '')
  let photoURL = $state('')
  let selectedFile = $state(null)
  let loading = $state(true)
  let saving = $state(false)
  let error = $state('')
  let success = $state('')
  let dark = $state(getTheme() === 'dark')
  let enablingNotifications = $state(false)
  let notificationsReady = $state('Notification' in window && Notification.permission === 'granted')
  let settingsMessage = $state('')
  let settingsError = $state(false)

  const avatarRef = () => ref(storage, `avatars/${auth.currentUser.uid}/profile`)

  $effect(() => {
    getPrivateProfile(auth.currentUser.uid)
      .then((profile) => { photoURL = profile?.photoURL || auth.currentUser?.photoURL || '' })
      .catch(() => { error = 'No se pudo cargar tu perfil' })
      .finally(() => { loading = false })
  })

  function handleFile(event) {
    const file = event.currentTarget.files?.[0]
    error = ''
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      error = 'Elegí una imagen JPEG, PNG o WebP de hasta 5 MB.'
      event.currentTarget.value = ''
      return
    }
    selectedFile = file
    photoURL = URL.createObjectURL(file)
  }

  async function handleSave(event) {
    event.preventDefault()
    saving = true
    error = ''
    success = ''
    try {
      let nextPhotoURL = photoURL
      if (selectedFile) {
        await uploadBytes(avatarRef(), selectedFile, { contentType: selectedFile.type })
        nextPhotoURL = await getDownloadURL(avatarRef())
      }
      await saveProfile({ displayName, photoURL: nextPhotoURL })
      photoURL = nextPhotoURL
      selectedFile = null
      success = 'Perfil actualizado.'
    } catch (cause) {
      error = cause.message || 'No se pudo actualizar el perfil'
    } finally {
      saving = false
    }
  }

  async function removePhoto() {
    saving = true
    error = ''
    success = ''
    try {
      try { await deleteObject(avatarRef()) } catch (cause) {
        if (cause.code !== 'storage/object-not-found') throw cause
      }
      await saveProfile({ displayName, photoURL: null })
      photoURL = ''
      selectedFile = null
      success = 'Foto eliminada.'
    } catch (cause) {
      error = cause.message || 'No se pudo eliminar la foto'
    } finally {
      saving = false
    }
  }

  async function handleNotifications() {
    enablingNotifications = true
    settingsMessage = ''
    settingsError = false
    try {
      await enableNotifications(auth.currentUser.uid)
      notificationsReady = true
      settingsMessage = 'Notificaciones activadas en este dispositivo.'
    } catch (cause) {
      settingsError = true
      settingsMessage = cause.message || 'No se pudieron activar las notificaciones'
    } finally {
      enablingNotifications = false
    }
  }

  async function handleLogout() {
    await logout()
    push('/login')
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
        <input id="display-name" type="text" bind:value={displayName} maxlength="80" required />
        <label for="photo">Foto opcional</label>
        <input id="photo" type="file" accept="image/jpeg,image/png,image/webp" onchange={handleFile} />
        <p class="hint">JPEG, PNG o WebP; máximo 5 MB. Tu foto es privada.</p>
        <button type="submit" disabled={saving}>{saving ? 'Guardando...' : 'Guardar cambios'}</button>
        {#if photoURL}
          <button type="button" class="secondary" onclick={removePhoto} disabled={saving}>Eliminar foto</button>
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
          disabled={enablingNotifications || notificationsReady}
        >
          <span>Notificaciones</span>
          <strong>{enablingNotifications ? 'Activando...' : notificationsReady ? 'Activadas' : 'Activar'}</strong>
        </button>
        <button type="button" class="setting-row logout-button" onclick={handleLogout}>
          <span>Cerrar sesión</span>
          <strong>Salir</strong>
        </button>
      </section>
    {/if}
  </main>
  <MobileNav active="profile" />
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
  button { min-height: 46px; padding: 0.7rem; border: 0; border-radius: var(--radius-sm); background: var(--primary); color: white; font-weight: 700; }
  button:hover { background: var(--primary-hover); }
  .secondary { background: var(--surface-alt); color: var(--text); border: 1px solid var(--border); }
  .secondary:hover { background: var(--chip-bg); }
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
