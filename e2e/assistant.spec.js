import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

const endpoint = 'http://127.0.0.1:5001/demo-poker-track-e2e/us-central1/mcp'

test('una cuenta conecta un asistente desde el teléfono y después lo desconecta', async ({ page, request }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.context().route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (route) => route.abort())
  const suffix = randomUUID().slice(0, 8)
  const password = 'prueba-123456'
  await page.goto('/#/register')
  await page.getByLabel('Nombre visible').fill(`Asistente ${suffix}`)
  await page.getByLabel('Email').fill(`asistente-${suffix}@example.com`)
  await page.getByLabel('Contraseña', { exact: true }).fill(password)
  await page.getByLabel('Repetir contraseña').fill(password)
  await page.getByRole('button', { name: 'Registrarse' }).click()
  await expect(page.getByRole('button', { name: 'Crear una partida', exact: true })).toBeVisible()

  // The emulator notice covers the bottom of the phone screen and never exists in production.
  await page.addStyleTag({ content: '.firebase-emulator-warning { display: none !important }' })
  await page.goto('/#/profile')
  await page.getByRole('button', { name: 'Conectar un asistente de IA' }).click()
  const dialog = page.getByRole('dialog', { name: 'Conectar un asistente' })
  await dialog.getByRole('button', { name: 'Generar clave' }).click()
  const field = dialog.getByRole('textbox', { name: 'Clave de acceso' })
  await expect(field).toHaveValue(/^ptk_/)
  const token = await field.inputValue()
  await expect(dialog.getByRole('textbox', { name: 'Comando para Claude Code' })).toHaveValue(new RegExp(`/mcp --header "Authorization: Bearer ptk_`))
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.screenshot({ path: 'test-results/conectar.png' })

  const call = () => request.post(endpoint, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json, text/event-stream' },
    data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'mis_resultados', arguments: {} } },
  })
  const answer = await call()
  expect(answer.status()).toBe(200)
  expect(JSON.parse((await answer.json()).result.content[0].text).resumen.partidas).toBe(0)

  await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click()
  await page.getByRole('button', { name: 'Conectar un asistente de IA' }).click()
  await expect(dialog.getByText('Tenés una clave activa')).toBeVisible()
  await expect(field).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Desconectar' }).click()
  await expect(dialog.getByRole('button', { name: 'Generar clave' })).toBeVisible()
  expect((await call()).status()).toBe(401)
})
