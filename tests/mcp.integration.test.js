import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { assertFails, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc } from 'firebase/firestore'
import { createMcpHandler } from '../functions/mcp.js'
import { manageAccess } from '../functions/mcpAccess.js'

const requireFunctions = createRequire(new URL('../functions/package.json', import.meta.url))
const { initializeApp, deleteApp } = requireFunctions('firebase-admin/app')
const { getFirestore, Timestamp } = requireFunctions('firebase-admin/firestore')
const { HttpsError } = requireFunctions('firebase-functions/v2/https')
const { Client } = requireFunctions('@modelcontextprotocol/sdk/client/index.js')
const { StreamableHTTPClientTransport } = requireFunctions('@modelcontextprotocol/sdk/client/streamableHttp.js')
const express = requireFunctions('express')

const projectId = 'poker-track-mcp-test'
const users = { ana: {}, beto: {}, caro: {}, dani: {}, baja: { disabled: true } }
let limited = false
let app
let db
let server
let url
let environment

const auth = {
  async getUser(uid) {
    if (!users[uid]) throw Object.assign(new Error('missing'), { code: 'auth/user-not-found' })
    return { disabled: false, ...users[uid] }
  },
}
const at = (iso) => Timestamp.fromDate(new Date(iso))
const players = [
  { userId: 'ana', displayName: 'Ana' }, { userId: 'beto', displayName: 'Beto' },
  { userId: null, playerId: 'guest-1', displayName: 'Invitado' },
]

async function post(token, body = { jsonrpc: '2.0', id: 1, method: 'tools/list' }) {
  return fetch(url, {
    method: 'POST', body: JSON.stringify(body),
    headers: {
      'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
  })
}

async function connect(uid) {
  const { token } = await manageAccess(db, uid, 'create')
  const client = new Client({ name: 'test', version: '1.0.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(url), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  }))
  return {
    client, token,
    async ask(name, args = {}) {
      const result = await client.callTool({ name, arguments: args })
      return result.isError ? { error: result.content[0].text } : JSON.parse(result.content[0].text)
    },
  }
}

beforeAll(async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Estas pruebas requieren Firestore Emulator')
  app = initializeApp({ projectId }, projectId)
  db = getFirestore(app)
  environment = await initializeTestEnvironment({
    projectId, firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  })
  await environment.clearFirestore()

  const batch = db.batch()
  const closed = (id, closedAt, net, extra = {}) => batch.set(db.doc(`sessions/${id}`), {
    name: id, status: 'closed', createdBy: 'ana', closedAt: at(closedAt), createdAt: at(closedAt),
    players, playerIds: ['ana', 'beto'], location: 'Casa de Sofía',
    playerResults: { ana: { buyins: 4000, cashouts: 4000 + net }, beto: { buyins: 4000, cashouts: 4000 - net } },
    ...extra,
  })
  closed('marzo', '2026-03-10T03:00:00Z', 1000)
  // 23:59 in Argentina: still belongs to June.
  closed('junio', '2026-07-01T02:59:00Z', -3000, { location: 'Club' })
  closed('ajena', '2026-06-01T12:00:00Z', 9000, { createdBy: 'beto', players: players.slice(1), playerIds: ['beto'] })
  batch.set(db.doc('sessions/hoy'), {
    name: 'hoy', status: 'active', stage: 'active', createdBy: 'ana', createdAt: at('2026-12-30T23:00:00Z'),
    players: [players[0], { ...players[1], state: 'departed' }, players[2]], playerIds: ['ana', 'beto'],
  })
  batch.set(db.doc('sessions/sin-fichas'), {
    name: 'sin-fichas', status: 'unrecorded', createdBy: 'ana', createdAt: at('2026-05-01T23:00:00Z'), closedAt: at('2026-05-02T03:00:00Z'),
    players: [players[0], { ...players[1], state: 'departed' }], playerIds: ['ana', 'beto'],
  })
  const recent = { createdBy: 'dani', createdAt: Timestamp.now(), players: [{ userId: 'dani', displayName: 'Dani' }, players[2]], playerIds: ['dani'] }
  batch.set(db.doc('sessions/reciente'), { ...recent, name: 'reciente', status: 'active' })
  batch.set(db.doc('sessions/recien-cerrada'), { ...recent, name: 'recien-cerrada', status: 'closed', closedAt: Timestamp.now() })
  const movement = (path, sessionId, playerId, data) => batch.set(db.doc(path), { sessionId, playerId, ...data })
  movement('buyins/1', 'hoy', 'ana', { amount: 4000, status: 'confirmed' })
  movement('buyins/2', 'hoy', 'beto', { amount: 4000, status: 'confirmed' })
  movement('buyins/3', 'hoy', 'guest-1', { amount: 2000, status: 'pending' })
  movement('earlyExits/1', 'hoy', 'beto', { cashoutAmount: 1500, status: 'confirmed' })
  movement('buyins/4', 'junio', 'ana', { amount: 4000, status: 'confirmed' })
  movement('buyins/5', 'sin-fichas', 'ana', { amount: 4000, status: 'confirmed' })
  movement('earlyExits/2', 'sin-fichas', 'beto', { cashoutAmount: 500, status: 'confirmed' })
  movement('cashouts/1', 'junio', 'ana', { amount: 1000 })
  const debt = (id, sessionId, fromPlayerId, toPlayerId, amount, status) =>
    batch.set(db.doc(`settlements/${id}`), { sessionId, fromPlayerId, toPlayerId, amount, status })
  debt('1', 'junio', 'ana', 'beto', 3000, 'pending')
  debt('2', 'marzo', 'guest-1', 'ana', 700, 'pending')
  debt('3', 'marzo', 'beto', 'ana', 1000, 'paid')
  debt('5', 'recien-cerrada', 'dani', 'guest-1', 500, 'pending')
  debt('4', 'ajena', 'guest-1', 'beto', 9000, 'pending')
  await batch.commit()

  // Cloud Functions hands over an Express request with its body already parsed.
  const web = express().use(express.json()).all('/mcp', createMcpHandler({
    db, auth,
    async limitRequests() {
      if (limited) throw new HttpsError('resource-exhausted', 'Se alcanzó el límite')
    },
  }))
  server = createServer(web)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  url = `http://127.0.0.1:${server.address().port}/mcp`
}, 30000)

afterAll(async () => {
  await new Promise((resolve) => server ? server.close(resolve) : resolve())
  await environment?.cleanup()
  if (app) await deleteApp(app)
})

it('publica solo herramientas de lectura', async () => {
  const { client } = await connect('ana')
  const { tools } = await client.listTools()
  expect(tools.map((tool) => tool.name)).toEqual(['mis_resultados', 'mis_pagos_pendientes', 'partidas_abiertas', 'ver_partida'])
  expect(tools.every((tool) => tool.annotations.readOnlyHint)).toBe(true)
})

it('resume los resultados propios y filtra por fecha y mesa', async () => {
  const { ask } = await connect('ana')
  const all = await ask('mis_resultados')
  expect(all.resumen).toMatchObject({ partidas: 2, partidas_ganadas: 1, resultado_total: -2000 })
  expect(all.partidas.map((row) => [row.id, row.fecha, row.resultado])).toEqual([
    ['junio', '2026-06-30', -3000], ['marzo', '2026-03-10', 1000],
  ])
  expect((await ask('mis_resultados', { desde: '2026-07-01' })).partidas).toEqual([])
  expect((await ask('mis_resultados', { desde: '2026-06-30', hasta: '2026-06-30' })).resumen.partidas).toBe(1)
  expect((await ask('mis_resultados', { mesa: 'sofia' })).partidas.map((row) => row.id)).toEqual(['marzo'])
  expect(await ask('mis_resultados', { limite: 1 })).toMatchObject({ resumen: { partidas: 2 }, partidas_sin_mostrar: 1 })
  expect((await ask('mis_resultados', { desde: '2026-05-01', hasta: '2026-04-01' })).error).toContain('posterior')
  expect((await ask('mis_resultados', { desde: 'ayer' })).error).toBeTruthy()
})

it('separa lo que debe de lo que le deben y omite lo pagado', async () => {
  const { ask } = await connect('ana')
  expect(await ask('mis_pagos_pendientes')).toMatchObject({
    debo: [{ jugador: 'Beto', monto: 3000, partida_id: 'junio' }], total_que_debo: 3000,
    me_deben: [{ jugador: 'Invitado', monto: 700, partida_id: 'marzo' }], total_que_me_deben: 700,
  })
})

it('describe la mesa en curso sin inventar resultados', async () => {
  const { ask } = await connect('ana')
  const { partidas: [session] } = await ask('partidas_abiertas')
  expect(session).toMatchObject({
    id: 'hoy', estado: 'abierta', etapa: 'en juego', pozo: 8000,
    compras_pendientes: [{ jugador: 'Invitado', monto: 2000 }], pagos: [],
  })
  expect(session.jugadores).toMatchObject([
    { nombre: 'Ana', soy_yo: true, compras: 4000, resultado: null },
    { nombre: 'Beto', se_retiro: true, resultado: -2500 },
    { nombre: 'Invitado', compras: 0, resultado: null },
  ])
})

it('muestra una partida solo a sus participantes', async () => {
  const ana = await connect('ana')
  const closed = await ana.ask('ver_partida', { id: 'junio' })
  expect(closed.pagos).toEqual([{ de: 'Ana', a: 'Beto', monto: 3000, estado: 'pendiente' }])
  expect(closed.jugadores[0]).toMatchObject({ nombre: 'Ana', resultado: -3000 })
  const foreign = await ana.ask('ver_partida', { id: 'ajena' })
  expect(foreign.error).toBeTruthy()
  expect(foreign).toEqual(await ana.ask('ver_partida', { id: 'no-existe' }))

  const caro = await connect('caro')
  expect((await caro.ask('mis_resultados')).resumen.partidas).toBe(0)
  expect((await caro.ask('partidas_abiertas')).partidas).toEqual([])
  expect(await caro.ask('mis_pagos_pendientes')).toMatchObject({ debo: [], me_deben: [] })
  expect((await caro.ask('ver_partida', { id: 'hoy' })).error).toBeTruthy()
})

it('distingue lo reciente de lo que quedó sin marcar', async () => {
  const ana = await connect('ana')
  expect((await ana.ask('mis_pagos_pendientes')).debo[0].probablemente_ya_saldado).toBe(true)
  expect((await ana.ask('partidas_abiertas')).partidas[0].probablemente_ya_termino).toBe(true)
  const dani = await connect('dani')
  expect((await dani.ask('mis_pagos_pendientes')).debo[0].probablemente_ya_saldado).toBe(false)
  expect((await dani.ask('partidas_abiertas')).partidas[0].probablemente_ya_termino).toBe(false)
})

it('no inventa resultados de una partida cerrada sin fichas finales', async () => {
  const { ask } = await connect('ana')
  const session = await ask('ver_partida', { id: 'sin-fichas' })
  expect(session).toMatchObject({ estado: 'cerrada sin fichas finales', etapa: null, pozo: 4000, pagos: [], probablemente_ya_termino: false })
  expect(session.jugadores.map((player) => [player.fichas_finales, player.resultado])).toEqual([[null, null], [null, null]])
})

it('rechaza claves ausentes, alteradas, reemplazadas, revocadas y de cuentas dadas de baja', async () => {
  const status = async (token) => (await post(token)).status
  const { token: old } = await manageAccess(db, 'beto', 'create')
  expect(await status(old)).toBe(200)
  expect(await status()).toBe(401)
  expect(await status('cualquiera')).toBe(401)
  expect(await status(old.replace('ptk_beto', 'ptk_ana'))).toBe(401)
  const { token } = await manageAccess(db, 'beto', 'create')
  expect(await status(old)).toBe(401)
  expect(await status(token)).toBe(200)
  expect((await db.doc('mcpAccess/beto').get()).data().secretHash).not.toContain(token.split('.')[1])
  await manageAccess(db, 'beto', 'revoke')
  expect(await status(token)).toBe(401)
  expect(await manageAccess(db, 'beto', 'status')).toEqual({ createdAt: null })
  for (const uid of ['baja', 'borrada']) {
    expect(await status((await manageAccess(db, uid, 'create')).token)).toBe(401)
  }
  expect((await fetch(url)).status).toBe(405)
})

it('respeta el límite por cuenta', async () => {
  const { token } = await manageAccess(db, 'ana', 'create')
  limited = true
  try {
    expect((await post(token)).status).toBe(429)
  } finally {
    limited = false
  }
})

it('impide que el navegador lea o escriba las claves guardadas', async () => {
  const client = environment.authenticatedContext('ana').firestore()
  await assertFails(getDoc(doc(client, 'mcpAccess/ana')))
  await assertFails(setDoc(doc(client, 'mcpAccess/ana'), { secretHash: 'x' }))
})
