import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { expect, test } from '@playwright/test'

const requireFunctions = createRequire(new URL('../functions/package.json', import.meta.url))
const projectId = 'demo-poker-track-e2e'

async function seedGoogleAdmin(email, activeName, closedName) {
  const localhost = /^(?:localhost|127\.0\.0\.1):\d+$/
  if (!localhost.test(process.env.FIREBASE_AUTH_EMULATOR_HOST)
    || !localhost.test(process.env.FIRESTORE_EMULATOR_HOST)) {
    throw new Error('Esta prueba requiere los emuladores locales de Firebase Auth y Firestore')
  }

  const { initializeApp, deleteApp } = requireFunctions('firebase-admin/app')
  const { getAuth } = requireFunctions('firebase-admin/auth')
  const { getFirestore } = requireFunctions('firebase-admin/firestore')
  const app = initializeApp({ projectId }, randomUUID())
  try {
    const auth = getAuth(app)
    const user = await auth.createUser({ email, emailVerified: true, displayName: 'Administración E2E' })
    const linked = await auth.updateUser(user.uid, {
      providerToLink: { providerId: 'google.com', uid: randomUUID(), email, displayName: 'Administración E2E' },
    })
    expect(linked.providerData.map(({ providerId }) => providerId)).toEqual(['google.com'])
    await auth.setCustomUserClaims(user.uid, { globalAdmin: true })

    const db = getFirestore(app)
    const ownerId = randomUUID()
    const player = { userId: ownerId, displayName: 'Otro organizador' }
    const session = { createdBy: ownerId, adminId: ownerId, players: [player], playerIds: [ownerId], createdAt: new Date() }
    await Promise.all([
      db.collection('sessions').add({ ...session, name: activeName, status: 'active', closedAt: null }),
      db.collection('sessions').add({ ...session, name: closedName, status: 'closed', closedAt: new Date() }),
    ])
    return user.uid
  } finally {
    await deleteApp(app)
  }
}

test('el administrador entra con Google aunque el perfil no se pueda sincronizar', async ({ page, baseURL }) => {
  const suffix = randomUUID()
  const email = `admin-google-${suffix}@example.com`
  const activeName = `Mesa activa ${suffix}`
  const closedName = `Mesa cerrada ${suffix}`
  const uid = await seedGoogleAdmin(email, activeName, closedName)
  await page.context().route(/^https?:\/\//, (route) => {
    const { hostname } = new URL(route.request().url())
    // El SDK carga el transporte del popup desde Google aun con Auth Emulator.
    return ['localhost', '127.0.0.1', 'apis.google.com'].includes(hostname)
      ? route.continue()
      : route.abort()
  })

  let deniedProfileReads = 0
  await page.route(/\/documents:batchGet(?:\?|$)/, async (route) => {
    const request = route.request()
    const documents = request.method() === 'POST' ? request.postDataJSON()?.documents : null
    if (!documents?.some((path) => path.endsWith('/users/' + uid) || path.endsWith('/publicProfiles/' + uid))) {
      return route.continue()
    }
    await route.fulfill({
      status: 403,
      headers: { 'access-control-allow-origin': baseURL },
      json: { error: { code: 403, status: 'PERMISSION_DENIED', message: 'Perfil inaccesible durante la prueba' } },
    })
    deniedProfileReads++
  })

  await page.goto('/#/login')
  const [popup] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('button', { name: 'Ingresar con Google', exact: true }).click(),
  ])
  // El popup entrega el resultado a través del iframe del emulador en la ventana original.
  const relay = page.locator('iframe[src*="/emulator/auth/iframe"]')
  await relay.waitFor({ state: 'attached' })
  const frame = await (await relay.elementHandle()).contentFrame()
  // El iframe oculto no recibe cuadros de animación para el sondeo predeterminado.
  await frame.waitForFunction(() => Boolean(window.parentContainer), null, { polling: 100 })
  await popup.getByText(email, { exact: true }).click()

  await expect.poll(() => deniedProfileReads).toBeGreaterThan(0)
  await expect(page).toHaveURL(/#\/dashboard$/)
  await expect(page.getByText('Administración global', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: new RegExp(activeName) })).toBeVisible()
  await page.getByLabel('Ver partidas').selectOption('closed')
  await expect(page.getByRole('button', { name: new RegExp(closedName) })).toBeVisible()

  await page.reload()
  await expect(page.getByText('Administración global', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: new RegExp(activeName) })).toBeVisible()
})
