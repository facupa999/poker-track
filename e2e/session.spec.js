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
