import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

const password = 'prueba-123456'

async function useOnlyLocalServices(context) {
  await context.route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (route) => route.abort())
}

async function register(page, name, email) {
  await page.goto('/#/register')
  await page.getByLabel('Nombre visible').fill(name)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Contraseña', { exact: true }).fill(password)
  await page.getByLabel('Repetir contraseña').fill(password)
  await page.getByRole('button', { name: 'Registrarse' }).click()
  await expect(page.getByRole('button', { name: 'Nueva partida', exact: true })).toBeVisible()
}

async function closeSession(page) {
  const preliminary = page.getByRole('region', { name: 'Liquidación preliminar' })
  await expect(preliminary).toBeVisible()
  await expect(preliminary.getByRole('button', { name: /Marcar|Registrar pago/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Cerrar partida', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Confirmar cierre definitivo' })
  await dialog.getByRole('button', { name: 'Confirmar cierre' }).click()
  await expect(page.getByRole('region', { name: 'Liquidación final' })).toBeVisible()
}

test('dos cuentas juegan, liquidan y reabren sin duplicar pagos', async ({ browser, page: admin, baseURL }) => {
  const suffix = randomUUID().slice(0, 8)
  const adminName = `Anfitrión ${suffix}`
  const playerName = `Jugador ${suffix}`
  const playerEmail = `jugador-${suffix}@example.com`
  const playerContext = await browser.newContext({ baseURL, serviceWorkers: 'block' })
  const player = await playerContext.newPage()
  const adminChips = admin.getByRole('spinbutton', { name: new RegExp(adminName) })
  const playerChips = admin.getByRole('spinbutton', { name: new RegExp(playerName) })

  try {
    await useOnlyLocalServices(admin.context())
    await useOnlyLocalServices(playerContext)
    await test.step('Registrar las cuentas y crear la mesa', async () => {
      await register(admin, adminName, `anfitrion-${suffix}@example.com`)
      await register(player, playerName, playerEmail)
      await player.getByRole('button', { name: 'Salir', exact: true }).click()
      await expect(player.getByRole('button', { name: 'Ingresar', exact: true })).toBeVisible()

      await admin.getByRole('button', { name: 'Nueva partida', exact: true }).click()
      const dialog = admin.getByRole('dialog', { name: 'Nueva partida' })
      await dialog.getByLabel('Lugar').fill(adminName)
      await dialog.getByLabel('Buscar jugador registrado').fill(playerName)
      await dialog.getByRole('button', { name: playerName }).click()
      await dialog.getByRole('button', { name: 'Cerrar y conservar' }).click()
      await admin.reload()
      await admin.getByRole('button', { name: 'Nueva partida', exact: true }).click()
      await expect(dialog.getByLabel('Lugar')).toHaveValue(adminName)
      await expect(dialog.getByRole('button', { name: `Quitar a ${playerName}` })).toBeVisible()
      await dialog.getByRole('button', { name: 'Crear partida', exact: true }).click()
      await expect(admin).toHaveURL(/#\/session\/[^/]+$/)
    })

    await test.step('Ingresar por enlace y recuperar la conexión antes de recomprar', async () => {
      const sessionUrl = admin.url()
      await player.goto(sessionUrl)
      await player.getByLabel('Email').fill(playerEmail)
      await player.getByLabel('Contraseña', { exact: true }).fill(password)
      await player.getByRole('button', { name: 'Ingresar', exact: true }).click()
      await expect(player).toHaveURL(sessionUrl)

      const amount = player.getByLabel('Monto (ARS)')
      const buyin = player.getByRole('button', { name: 'Cargar compra', exact: true })
      await amount.fill('4000')
      await expect(buyin).toBeEnabled()
      await playerContext.setOffline(true)
      await expect(player.getByText(/Estás sin conexión/)).toBeVisible()
      await expect(buyin).toBeDisabled()
      await expect(amount).toHaveValue('4000')
      await playerContext.setOffline(false)
      await expect(buyin).toBeEnabled()
    })

    await test.step('Reintentar la compra tras perder su respuesta sin duplicar el registro', async () => {
      const createBuyin = '**/us-central1/createBuyin'
      await player.route(createBuyin, async (route) => {
        if (route.request().method() !== 'POST') return route.continue()
        // Dejar que el emulador guarde la compra antes de cortar la respuesta al navegador.
        const response = await route.fetch()
        if (!response.ok()) return route.fulfill({ response })
        await route.abort('connectionreset')
      })

      await player.getByRole('button', { name: 'Cargar compra', exact: true }).click()
      const retry = player.getByRole('button', { name: /Reintentar compra/ })
      await expect(retry).toBeVisible()
      const playerPurchases = player.getByRole('button', { name: new RegExp(`Solicitar cancelación de compra.*${playerName}`) })
      await expect(playerPurchases).toHaveCount(2)
      await player.unroute(createBuyin)
      await player.reload()
      await retry.click()
      await expect(retry).toHaveCount(0)
      await expect(playerPurchases).toHaveCount(2)
    })

    await test.step('Revisar fichas y cerrar desde la cuenta administradora', async () => {
      await admin.getByRole('button', { name: 'Iniciar cierre', exact: true }).click()
      await adminChips.fill('6000')
      await admin.context().setOffline(true)
      await expect(admin.getByText(/Estás sin conexión/)).toBeVisible()
      await playerChips.fill('6000')
      await admin.context().setOffline(false)
      await admin.reload()
      await expect(adminChips).toHaveValue('6000')
      await expect(playerChips).toHaveValue('6000')
      await admin.getByRole('button', { name: 'Revisar diferencias' }).click()
      await admin.getByRole('button', { name: 'Calcular liquidación', exact: true }).click()
      await closeSession(admin)
      await expect(player.getByRole('region', { name: 'Liquidación final' })).toBeVisible()
    })

    await test.step('Registrar efectivo y confirmar el saldo desde la otra cuenta', async () => {
      const playerPayments = player.getByRole('region', { name: 'Liquidación final' })
      const adminPayments = admin.getByRole('region', { name: 'Liquidación final' })
      await playerPayments.getByRole('button', { name: 'Registrar pago en efectivo' }).click()
      const cashDialog = player.getByRole('dialog', { name: 'Registrar pago en efectivo' })
      const receiver = cashDialog.getByLabel('Quién recibió')
      const receiverLabel = await receiver.getByRole('option', { name: new RegExp(adminName) }).textContent()
      await receiver.selectOption({ label: receiverLabel.trim() })
      await cashDialog.getByLabel('Monto en pesos').fill('1000')
      const endpoint = '**/us-central1/recordSettlementCashPayment'
      await player.route(endpoint, async (route) => {
        if (route.request().method() !== 'POST') return route.continue()
        const response = await route.fetch()
        if (!response.ok()) return route.fulfill({ response })
        await route.abort('connectionreset')
      })
      await cashDialog.getByRole('button', { name: 'Confirmar pago en efectivo' }).click()
      const retry = player.getByRole('button', { name: 'Reintentar pago en efectivo' })
      await expect(retry).toBeVisible()
      await player.unroute(endpoint)
      await player.reload()
      await retry.click()
      await expect(retry).toHaveCount(0)
      const cashReceipt = playerPayments.getByRole('listitem').filter({ hasText: 'Efectivo' })
      await expect(cashReceipt).toHaveCount(1)
      await expect(cashReceipt.getByText('$1.000', { exact: true })).toBeVisible()

      await adminPayments.getByRole('button', { name: 'Marcar recibido' }).click()
      await adminPayments.getByRole('button', { name: 'Confirmar cobro' }).click()
      await expect(playerPayments.getByText('Mesa saldada')).toBeVisible()
    })

    await test.step('Reabrir y cerrar de nuevo con el conteo y los pagos guardados', async () => {
      await admin.getByRole('button', { name: 'Corregir compras', exact: true }).click()
      const reopen = admin.getByRole('dialog', { name: 'Reabrir partida cerrada' })
      await expect(reopen.getByText('2 · $2.000')).toBeVisible()
      await reopen.getByRole('button', { name: 'Reabrir partida', exact: true }).click()
      await expect(player.getByRole('region', { name: 'Liquidación final' })).toHaveCount(0)
      await admin.getByRole('button', { name: 'Iniciar cierre', exact: true }).click()
      await expect(adminChips).toHaveValue('6000')
      await expect(playerChips).toHaveValue('6000')
      await admin.getByRole('button', { name: 'Revisar diferencias' }).click()
      await admin.getByRole('button', { name: 'Calcular liquidación', exact: true }).click()
      await closeSession(admin)
      await expect(player.getByRole('region', { name: 'Liquidación final' }).getByText('Mesa saldada')).toBeVisible()
    })
    await test.step('Consultar el resultado personal después del segundo cierre', async () => {
      await player.goto('/#/stats')
      await expect(player.locator('.session-row')).toHaveCount(1)
      await expect(player.locator('.stat-card.total')).toContainText('−$2.000')
    })
  } finally {
    await playerContext.close()
  }
})

test('reintenta un alta tardía tras recargar sin duplicar al invitado', async ({ page }) => {
  await useOnlyLocalServices(page.context())
  await register(page, 'Admin', 'alta-' + randomUUID() + '@example.com')
  await page.getByRole('button', { name: 'Nueva partida', exact: true }).click()
  const create = page.getByRole('dialog', { name: 'Nueva partida' })
  await create.getByLabel('Invitado', { exact: true }).fill('Inicial')
  await create.getByRole('button', { name: 'Agregar', exact: true }).click()
  await create.getByRole('button', { name: 'Crear partida', exact: true }).click()
  await page.getByRole('button', { name: /Agregar jugador durante/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Agregar durante la partida' })
  await dialog.getByLabel('Invitado', { exact: true }).fill('Tardío')
  await dialog.getByRole('button', { name: 'Agregar', exact: true }).first().click()
  const endpoint = '**/us-central1/addPlayersToSession'
  await page.route(endpoint, async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    const response = await route.fetch()
    if (!response.ok()) return route.fulfill({ response })
    await route.abort('connectionreset')
  })
  await dialog.getByRole('button', { name: 'Agregar', exact: true }).last().click()
  await expect(dialog.getByRole('button', { name: 'Reintentar alta' })).toBeVisible()
  await page.unroute(endpoint)
  await page.reload()
  await page.getByRole('button', { name: 'Verificar jugadores agregados' }).click()
  await dialog.getByRole('button', { name: 'Reintentar alta' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.player-card').filter({ hasText: 'Tardío' })).toHaveCount(1)
})

test('mantiene el historial ampliado en vivo y calcula el mes completo', async ({ page }) => {
  const local = /^(?:127\.0\.0\.1|localhost):\d+$/
  if (!local.test(process.env.FIRESTORE_EMULATOR_HOST) || !local.test(process.env.FIREBASE_AUTH_EMULATOR_HOST)) {
    throw new Error('Se requieren los emuladores locales de Auth y Firestore')
  }
  const requireFunctions = createRequire(new URL('../functions/package.json', import.meta.url))
  const { initializeApp, deleteApp } = requireFunctions('firebase-admin/app')
  const { getAuth } = requireFunctions('firebase-admin/auth')
  const { getFirestore } = requireFunctions('firebase-admin/firestore')
  const app = initializeApp({ projectId: 'demo-poker-track-e2e' }, randomUUID())
  try {
    const email = 'historial-' + randomUUID() + '@example.com'
    await useOnlyLocalServices(page.context())
    await register(page, 'Historial', email)
    const { uid } = await getAuth(app).getUserByEmail(email)
    const db = getFirestore(app)
    const batch = db.batch()
    const collection = db.collection('sessions')
    const session = {
      status: 'closed', playerIds: [uid], players: [{ userId: uid, displayName: 'Historial' }],
      closedAt: new Date('2026-09-03T13:00:00Z'), playerResults: { [uid]: { buyins: 2000, cashouts: 3000 } },
    }
    for (let i = 1; i <= 30; i++) batch.set(collection.doc(), { ...session, name: 'Mesa ' + i })
    await batch.commit()
    await page.goto('/#/history')
    const cards = page.locator('.session-card')
    await expect(cards).toHaveCount(25)
    await page.getByRole('button', { name: 'Cargar más' }).click()
    await expect(cards).toHaveCount(30)
    const latest = await collection.add({ ...session, name: 'Nueva', closedAt: new Date('2026-09-04T13:00:00Z') })
    await expect(cards).toHaveCount(31)
    await expect(cards.first()).toContainText('Nueva')
    await latest.update({ status: 'active', closedAt: null })
    await expect(cards).toHaveCount(30)
    await page.getByLabel('Desde').fill('2026-09-03')
    await expect(cards).toHaveCount(25)
    await page.goto('/#/stats')
    await expect(page.locator('.stat-card.total')).toContainText('$30.000')
    await expect(page.locator('.session-row')).toHaveCount(25)
    await page.getByRole('button', { name: 'Cargar más' }).click()
    await expect(page.locator('.session-row')).toHaveCount(30)
  } finally {
    await deleteApp(app)
  }
})

test('permite descartar una compra que nunca llegó al servidor', async ({ page }) => {
  await useOnlyLocalServices(page.context())
  await register(page, 'Admin', 'descarte-' + randomUUID() + '@example.com')
  await page.getByRole('button', { name: 'Nueva partida', exact: true }).click()
  const create = page.getByRole('dialog', { name: 'Nueva partida' })
  await create.getByLabel('Invitado', { exact: true }).fill('Inicial')
  await create.getByRole('button', { name: 'Agregar', exact: true }).click()
  await create.getByRole('button', { name: 'Crear partida', exact: true }).click()
  const purchases = page.getByRole('button', { name: /^Cancelar compra de/ })
  await expect(purchases).toHaveCount(2)

  const endpoint = '**/us-central1/createBuyin'
  await page.route(endpoint, (route) => route.abort('connectionreset'))
  const player = page.getByLabel('Jugador', { exact: true })
  const amount = page.getByLabel('Monto (ARS)')
  const submit = page.locator('#buyin-section').getByRole('button', { name: 'Agregar compra', exact: true })
  await player.selectOption({ index: 1 })
  await amount.fill('5000')
  await submit.click()
  await expect(page.getByRole('button', { name: /Reintentar compra/ })).toBeVisible()
  await page.unroute(endpoint)

  await page.reload()
  await page.getByRole('button', { name: 'Descartar intento' }).click()
  await page.getByRole('button', { name: 'Volver', exact: true }).click()
  await expect(page.getByRole('button', { name: /Reintentar compra/ })).toBeVisible()
  await page.getByRole('button', { name: 'Descartar intento' }).click()
  await page.getByRole('button', { name: 'Confirmar descarte' }).click()
  await expect(page.getByRole('button', { name: /Reintentar compra/ })).toHaveCount(0)
  await expect(purchases).toHaveCount(2)

  await player.selectOption({ index: 1 })
  await amount.fill('2000')
  await submit.click()
  await expect(purchases).toHaveCount(3)
  await expect(page.getByRole('button', { name: /^Cancelar compra de \$5\.000/ })).toHaveCount(0)
})

test('conserva sin conexión el historial y las estadísticas de partidas antiguas', async ({ page }) => {
  const local = /^(?:127\.0\.0\.1|localhost):\d+$/
  if (!local.test(process.env.FIRESTORE_EMULATOR_HOST) || !local.test(process.env.FIREBASE_AUTH_EMULATOR_HOST)) {
    throw new Error('Se requieren los emuladores locales de Auth y Firestore')
  }
  const requireFunctions = createRequire(new URL('../functions/package.json', import.meta.url))
  const { initializeApp, deleteApp } = requireFunctions('firebase-admin/app')
  const { getAuth } = requireFunctions('firebase-admin/auth')
  const { getFirestore } = requireFunctions('firebase-admin/firestore')
  const app = initializeApp({ projectId: 'demo-poker-track-e2e' }, randomUUID())
  try {
    const email = 'sin-red-' + randomUUID() + '@example.com'
    await useOnlyLocalServices(page.context())
    await register(page, 'Sin red', email)
    const { uid } = await getAuth(app).getUserByEmail(email)
    const db = getFirestore(app)
    const session = db.collection('sessions').doc()
    // Closed before playerResults and location existed.
    await session.set({
      name: 'Mesa antigua', status: 'closed', playerIds: [uid], players: [{ userId: uid, displayName: 'Sin red' }],
      closedAt: new Date('2026-07-15T13:00:00Z'),
    })
    await db.collection('buyins').add({ sessionId: session.id, playerId: uid, status: 'confirmed', amount: 2000 })
    await db.collection('cashouts').add({ sessionId: session.id, playerId: uid, amount: 3000 })

    const card = page.locator('.session-card')
    const total = page.locator('.stat-card.total')
    const notice = page.getByText(/Mostramos lo guardado en este dispositivo/)
    await page.goto('/#/stats')
    await expect(total).toContainText('$1.000')
    await page.goto('/#/history')
    await expect(card).toContainText('+$1.000')
    await page.getByLabel('Mesa o lugar').selectOption('none')
    await expect(card).toContainText('Mesa antigua')
    await page.getByRole('button', { name: 'Limpiar filtros' }).click()
    await expect(card).toContainText('+$1.000')
    await expect(notice).toHaveCount(0)

    await page.context().setOffline(true)
    await expect(notice).toBeVisible({ timeout: 40_000 })
    await expect(card).toContainText('+$1.000')
    await page.goto('/#/stats')
    await expect(total).toContainText('$1.000')
    await expect(notice).toBeVisible()
    await page.goto('/#/history')
    await expect(card).toContainText('+$1.000')
    await expect(page.getByRole('alert')).toHaveCount(0)
    await page.context().setOffline(false)
    await expect(notice).toHaveCount(0, { timeout: 40_000 })
  } finally {
    await deleteApp(app)
  }
})

test('una partida vieja se cierra sin fichas, se reabre para cargarlas y se saldan todos los pagos juntos', async ({ browser, page, baseURL }) => {
  const local = /^(?:127\.0\.0\.1|localhost):\d+$/
  if (!local.test(process.env.FIRESTORE_EMULATOR_HOST)) throw new Error('Se requiere el emulador local de Firestore')
  const requireFunctions = createRequire(new URL('../functions/package.json', import.meta.url))
  const { initializeApp, deleteApp } = requireFunctions('firebase-admin/app')
  const { getFirestore } = requireFunctions('firebase-admin/firestore')
  const app = initializeApp({ projectId: 'demo-poker-track-e2e' }, randomUUID())
  const playerName = 'Jugador ' + randomUUID().slice(0, 8)
  const playerContext = await browser.newContext({ baseURL, serviceWorkers: 'block' })
  const player = await playerContext.newPage()
  try {
    await useOnlyLocalServices(playerContext)
    await useOnlyLocalServices(page.context())
    await register(player, playerName, 'vieja-' + randomUUID() + '@example.com')
    await register(page, 'Admin', 'cierre-' + randomUUID() + '@example.com')
    await page.getByRole('button', { name: 'Nueva partida', exact: true }).click()
    const create = page.getByRole('dialog', { name: 'Nueva partida' })
    await create.getByLabel('Buscar jugador registrado').fill(playerName)
    await create.getByRole('button', { name: playerName }).click()
    await create.getByLabel('Invitado', { exact: true }).fill('Invitado')
    await create.getByRole('button', { name: 'Crear partida', exact: true }).click()
    await expect(page.locator('.player-card')).toHaveCount(3)
    await expect(page.getByRole('region', { name: 'Partida sin cerrar' })).toHaveCount(0)
    const sessionUrl = page.url()
    // An old game that kept a request from when purchases needed a confirmation.
    const db = getFirestore(app)
    const sessionId = sessionUrl.split('/').at(-1)
    const sessionRef = db.collection('sessions').doc(sessionId)
    const createdAt = new Date(Date.now() - 3.5 * 24 * 60 * 60 * 1000)
    const { players } = (await sessionRef.get()).data()
    const { userId: playerId } = players.find(({ displayName }) => displayName === playerName)
    await sessionRef.update({ createdAt })
    await db.collection('buyins').add({ sessionId, playerId, playerDisplayName: playerName, amount: 5000, status: 'pending', createdAt: new Date() })

    await test.step('Avisar que quedó abierta y cerrarla con una compra pendiente', async () => {
      await player.goto(sessionUrl)
      const notice = player.getByRole('region', { name: 'Partida sin cerrar' })
      await expect(notice).toContainText('Si estás jugando otra, buscala en el inicio')
      await expect(notice.getByRole('button')).toHaveCount(0)

      await page.goto('/#/')
      const card = page.locator('.session-card')
      await expect(card).toContainText('Abierta hace 3 días')
      await card.click()
      await expect(page.getByText('Resolvé las solicitudes pendientes').first()).toBeVisible()
      await page.getByRole('region', { name: 'Partida sin cerrar' }).getByRole('button', { name: 'Cerrar sin fichas finales' }).click()
      const dialog = page.getByRole('dialog', { name: 'Cerrar sin fichas finales' })
      await expect(dialog).toContainText('Hay una solicitud sin resolver')
      await dialog.getByRole('button', { name: 'Cerrar sin fichas finales' }).click()
      for (const view of [page, player]) await expect(view.getByRole('heading', { name: 'Cerrada sin fichas finales' })).toBeVisible()
      await expect(player.getByRole('button', { name: 'Cargar las fichas finales' })).toHaveCount(0)
      await expect(page.getByRole('button', { name: /Confirmar|Rechazar|Iniciar cierre|Cancelar compra/ })).toHaveCount(0)
    })

    await test.step('Listarla en el historial sin contarla en las estadísticas', async () => {
      await player.goto('/#/')
      await expect(player.getByText('No tenés partidas activas')).toBeVisible()
      await player.goto('/#/stats')
      await expect(player.getByText('Todavía no hay partidas cerradas.')).toBeVisible()
      await page.goto('/#/history')
      await expect(page.locator('.session-card')).toContainText('Sin fichas finales · No cuenta en tus estadísticas')
      await page.locator('.session-card').click()
    })

    await test.step('Reabrirla, cargar las fichas y saldar todos los pagos', async () => {
      await page.getByRole('button', { name: 'Cargar las fichas finales' }).click()
      await page.getByRole('dialog', { name: 'Reabrir partida cerrada' }).getByRole('button', { name: 'Reabrir partida' }).click()
      await page.getByRole('button', { name: /Rechazar/ }).click()
      await page.getByRole('button', { name: 'Iniciar cierre', exact: true }).click()
      await page.getByRole('spinbutton', { name: /Admin/ }).fill('12000')
      await page.getByRole('spinbutton', { name: new RegExp(playerName) }).fill('0')
      await page.getByRole('spinbutton', { name: /Invitado/ }).fill('0')
      await page.getByRole('button', { name: 'Cancelar cierre', exact: true }).click()
      await page.getByRole('dialog', { name: 'Cancelar el cierre' }).getByRole('button', { name: 'Seguir con el cierre' }).click()
      await page.getByRole('button', { name: 'Revisar diferencias' }).click()
      await page.getByRole('button', { name: 'Calcular liquidación', exact: true }).click()
      await closeSession(page)
      const payments = page.getByRole('region', { name: 'Liquidación final' })
      await payments.getByRole('button', { name: 'Marcar todo como pagado' }).click()
      const dialog = page.getByRole('dialog', { name: 'Marcar todo como pagado' })
      await expect(dialog).toContainText('2 pagos pendientes de la mesa, por $8.000')
      await dialog.getByRole('button', { name: 'Marcar todo como pagado' }).click()
      await expect(payments.getByText('Mesa saldada')).toBeVisible()
      await expect(dialog).toHaveCount(0)
      await expect(payments.getByRole('button', { name: /^Deshacer pago/ })).toHaveCount(2)
      await expect(player.locator('.stat-card.total')).toContainText('−$4.000')
    })
  } finally {
    await playerContext.close()
    await deleteApp(app)
  }
})

test('el admin quita a quien no vino, anula una partida creada por error y sale sin conexión', async ({ browser, page, baseURL }) => {
  const absentName = 'Ausente ' + randomUUID().slice(0, 8)
  const absentContext = await browser.newContext({ baseURL, serviceWorkers: 'block' })
  const absent = await absentContext.newPage()
  await useOnlyLocalServices(absentContext)
  await useOnlyLocalServices(page.context())
  await register(absent, absentName, 'ausente-' + randomUUID() + '@example.com')
  await register(page, 'Admin', 'mesa-' + randomUUID() + '@example.com')
  await page.getByRole('button', { name: 'Nueva partida', exact: true }).click()
  const create = page.getByRole('dialog', { name: 'Nueva partida' })
  await create.getByLabel('Buscar jugador registrado').fill(absentName)
  await create.getByRole('button', { name: absentName }).click()
  // The guest is typed but not added: creating the game has to include it.
  await create.getByLabel('Invitado', { exact: true }).fill('Presente')
  await create.getByRole('button', { name: 'Crear partida', exact: true }).click()
  const cards = page.locator('.player-card')
  const pot = page.getByText('Pozo total').locator('..')
  await expect(cards).toHaveCount(3)
  await expect(pot).toContainText('$12.000')
  await absent.goto(page.url())
  await expect(absent.locator('.player-card')).toHaveCount(3)

  await page.getByRole('button', { name: 'Quitar jugador', exact: true }).click()
  const remove = page.getByRole('dialog', { name: 'Quitar jugador' })
  const absentId = await remove.getByRole('option', { name: new RegExp(absentName) }).getAttribute('value')
  await remove.getByLabel('Jugador a quitar').selectOption(absentId)
  await remove.getByRole('button', { name: `Quitar a ${absentName}` }).click()
  await expect(cards).toHaveCount(2)
  await expect(cards.filter({ hasText: absentName })).toHaveCount(0)
  await expect(pot).toContainText('$8.000')
  await expect(absent.getByText('Ya no participás de esta partida.')).toBeVisible()
  await expect(absent.locator('.player-card')).toHaveCount(0)
  await absentContext.close()

  await page.getByRole('button', { name: 'Anular partida', exact: true }).click()
  await page.getByRole('dialog', { name: 'Anular partida' }).getByRole('button', { name: 'Anular partida' }).click()
  await expect(page.getByRole('heading', { name: 'Esta partida fue anulada' })).toBeVisible()
  await page.getByRole('button', { name: 'Volver al inicio' }).click()
  await expect(page.getByText('No tenés partidas activas')).toBeVisible()

  await page.context().setOffline(true)
  await page.getByRole('button', { name: 'Salir', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Ingresar', exact: true })).toBeVisible()
})
