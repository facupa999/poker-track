import { readFileSync } from 'node:fs'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { deleteObject, getBytes, ref, uploadBytes } from 'firebase/storage'

let testEnv

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'poker-track-storage-rules-test',
    storage: { rules: readFileSync('storage.rules', 'utf8') },
  })
})

afterEach(async () => testEnv.clearStorage())
afterAll(async () => testEnv.cleanup())

function avatar(userId, ownerId = userId) {
  const storage = testEnv.authenticatedContext(userId).storage()
  return ref(storage, `avatars/${ownerId}/profile`)
}

describe('Storage rules', () => {
  it('devuelve archivo inexistente, no falta de permisos, al leer un avatar propio ausente', async () => {
    await expect(getBytes(avatar('player'))).rejects.toMatchObject({ code: 'storage/object-not-found' })
  })

  it('permite leer y borrar un avatar antiguo sin aplicar validaciones de subida', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await uploadBytes(ref(context.storage(), 'avatars/player/profile'), new Uint8Array([1]), { contentType: 'image/gif' })
    })
    await assertSucceeds(getBytes(avatar('player')))
    await assertSucceeds(deleteObject(avatar('player')))
  })

  it('permite subir, leer y borrar el avatar propio', async () => {
    const ownAvatar = avatar('player')
    await assertSucceeds(uploadBytes(ownAvatar, new Uint8Array([1, 2, 3]), { contentType: 'image/png' }))
    await assertSucceeds(getBytes(ownAvatar))
    await assertSucceeds(deleteObject(ownAvatar))
  })

  it('impide leer y escribir el avatar de otro usuario', async () => {
    await assertSucceeds(uploadBytes(avatar('owner'), new Uint8Array([1]), { contentType: 'image/webp' }))
    await assertFails(getBytes(avatar('intruder', 'owner')))
    await assertFails(uploadBytes(avatar('intruder', 'owner'), new Uint8Array([2]), { contentType: 'image/png' }))
    await assertFails(deleteObject(avatar('intruder', 'owner')))
  })

  it('impide el acceso sin autenticaci\u00f3n', async () => {
    const anonymousAvatar = ref(testEnv.unauthenticatedContext().storage(), 'avatars/player/profile')
    await assertFails(getBytes(anonymousAvatar))
    await assertFails(uploadBytes(anonymousAvatar, new Uint8Array([1]), { contentType: 'image/png' }))
  })

  it('rechaza tipos de archivo que no sean im\u00e1genes permitidas', async () => {
    await assertFails(uploadBytes(avatar('player'), new Uint8Array([1]), { contentType: 'text/html' }))
    await assertFails(uploadBytes(avatar('player'), new Uint8Array([1]), { contentType: 'image/gif' }))
  })

  it('rechaza archivos mayores a 5 MB', async () => {
    const oversized = new Uint8Array(5 * 1024 * 1024 + 1)
    await assertFails(uploadBytes(avatar('player'), oversized, { contentType: 'image/jpeg' }))
  })
})
