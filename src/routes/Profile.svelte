<script>
  import { push } from 'svelte-spa-router'
  import { auth, getPrivateProfile, saveProfile } from '../lib/auth.js'
  import { storage } from '../lib/firebase.js'
  import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage'

  let displayName = $state(auth.currentUser?.displayName || '')
  let photoURL = $state('')
  let selectedFile = $state(null)
  let loading = $state(true)
  let saving = $state(false)
  let error = $state('')
  let success = $state('')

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
</script>

<div class="layout">
  <header>
    <button onclick={() => push('/')}>← Volver</button>
    <h1>Mi perfil</h1>
  </header>
  <main>
    {#if loading}
      <p class="status">Cargando...</p>
    {:else}
      <form onsubmit={handleSave} class="profile-card">
        {#if photoURL}<img class="avatar" src={photoURL} alt="Foto de perfil" />
        {:else}<div class="avatar fallback">{displayName.trim().slice(0, 1).toUpperCase() || '?'}</div>{/if}
        {#if error}<p class="error">{error}</p>{/if}
        {#if success}<p class="success">{success}</p>{/if}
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
    {/if}
  </main>
</div>

<style>
  .layout { min-height: 100dvh; }
  header { display: flex; align-items: center; gap: 0.5rem; padding: 0.75rem 1rem; padding-top: calc(0.75rem + var(--safe-t)); background: var(--primary); color: white; }
  header h1 { font-size: 1.1rem; margin: 0; }
  header button { background: transparent; border: 1px solid rgba(255,255,255,0.5); color: white; border-radius: var(--radius-sm); min-height: 44px; padding: 0.5rem 0.85rem; }
  main { padding: 1rem; }
  .profile-card { max-width: 430px; margin: 1rem auto; display: flex; flex-direction: column; gap: 0.65rem; background: var(--surface); padding: 1.25rem; border-radius: var(--radius); box-shadow: var(--shadow-sm); }
  .avatar { width: 96px; height: 96px; border-radius: 50%; object-fit: cover; align-self: center; }
  .fallback { display: grid; place-items: center; background: var(--primary); color: white; font-size: 2.25rem; font-weight: 700; }
  label { font-size: 0.9rem; font-weight: 600; }
  input { padding: 0.65rem; border: 1px solid var(--border); border-radius: var(--radius-sm); font-size: 1rem; }
  button { padding: 0.7rem; border: 0; border-radius: var(--radius-sm); background: var(--primary); color: white; font-weight: 600; }
  .secondary { background: var(--surface-alt); color: var(--text); }
  .hint, .status { color: var(--text-secondary); font-size: 0.85rem; margin: 0; }
  .error, .success { padding: 0.6rem; border-radius: var(--radius-sm); margin: 0; font-size: 0.9rem; }
  .error { background: var(--danger-bg); color: var(--danger); }
  .success { background: var(--success-bg); color: var(--success); }
</style>
