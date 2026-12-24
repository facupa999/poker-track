import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

async function fillRegistration(page, name, email) {
  await page.getByLabel('Nombre visible').fill(name)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Contraseña', { exact: true }).fill('prueba-123456')
  await page.getByLabel('Repetir contraseña').fill('prueba-123456')
  await page.getByRole('button', { name: 'Registrarse' }).click()
}

test('una invitación creada en la mesa permite registrarse y entrar desde el teléfono', async ({ browser, page: admin, baseURL }) => {
  const suffix = randomUUID().slice(0, 8)
  const mobile = await browser.newContext({
    baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block',
  })
  try {
    for (const context of [admin.context(), mobile]) {
      await context.route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (route) => route.abort())
    }
    await admin.goto('/#/register')
    await fillRegistration(admin, `Admin ${suffix}`, `admin-${suffix}@example.com`)
    await admin.getByRole('button', { name: 'Nueva partida', exact: true }).click()
    const create = admin.getByRole('dialog', { name: 'Nueva partida' })
    await create.getByLabel('Mesa habitual (opcional)').fill('Mesa de martes')
    await create.getByLabel('Invitado', { exact: true }).fill('Invitado de la mesa')
    await create.getByRole('button', { name: 'Agregar', exact: true }).click()
    const createSession = '**/us-central1/createSession'
    await admin.route(createSession, async (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      const response = await route.fetch()
      if (!response.ok()) return route.fulfill({ response })
      await route.abort('connectionreset')
    })
    await create.getByRole('button', { name: 'Crear partida', exact: true }).click()
    await expect(create.getByRole('button', { name: 'Reintentar creación' })).toBeVisible()
    await admin.unroute(createSession)
    await admin.reload()
    await admin.getByRole('button', { name: 'Nueva partida', exact: true }).click()
    await create.getByRole('button', { name: 'Reintentar creación' }).click()
    await expect(admin).toHaveURL(/#\/session\/[^/]+$/)
    const sessionUrl = admin.url()
    await admin.getByRole('button', { name: 'Volver al dashboard' }).click()
    const onlySession = admin.getByRole('button', { name: /Mesa de martes/ })
    await expect(onlySession).toHaveCount(1)
    await onlySession.click()
    await expect(admin).toHaveURL(sessionUrl)
    await admin.getByRole('button', { name: 'Invitar con enlace o QR' }).click()
    const invite = admin.getByRole('dialog', { name: 'Invitación a la mesa' })
    await invite.getByRole('button', { name: 'Generar invitación' }).click()
    await expect(invite.getByRole('img', { name: 'Código QR de la invitación' })).toBeVisible()
    const url = await invite.getByLabel('Enlace de invitación').inputValue()

    const player = await mobile.newPage()
    await player.goto(url)
    await player.getByRole('link', { name: /Registrate/ }).click()
    await fillRegistration(player, `Jugador ${suffix}`, `jugador-${suffix}@example.com`)
    await expect(player.getByRole('heading', { name: 'Invitación a una partida' })).toBeVisible()
    await player.getByRole('button', { name: 'Sumarme a la partida' }).click()
    await expect(player).toHaveURL(sessionUrl)
    // The Auth emulator banner overlays the app's fixed toolbar at this viewport.
    await player.addStyleTag({ content: '.firebase-emulator-warning { display: none !important; }' })
    await player.getByRole('button', { name: 'Nueva compra', exact: true }).click()
    const buyin = player.getByRole('dialog', { name: 'Cargar mi compra' })
    await expect(buyin.getByLabel('Monto (ARS)')).toBeEnabled()
    expect(await player.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  } finally {
    await mobile.close()
  }
})
