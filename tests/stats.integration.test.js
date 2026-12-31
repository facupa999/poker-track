import { createRequire } from 'node:module'
import { prepareResultIndex } from '../functions/resultIndex.js'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { assertFails, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { Timestamp, disableNetwork, doc, enableNetwork, getDoc, setDoc, writeBatch } from 'firebase/firestore'
import { getAllPlayerResults, getPlayerResultsPage, getResultTables, listenMonthlyResults, listenPlayerResults } from '../src/lib/services/statsService.js'

const requireFunctions = createRequire(new URL('../functions/package.json', import.meta.url))
const { initializeApp, deleteApp } = requireFunctions('firebase-admin/app')
const { getFirestore } = requireFunctions('firebase-admin/firestore')
const projectId = 'poker-track-stats-test'
let app
let server
let environment
let playerDb

vi.mock('../src/lib/firebase.js', () => ({
  get db() { return playerDb },
}))

beforeAll(async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Estas pruebas requieren Firestore Emulator')
  app = initializeApp({ projectId }, projectId)
  server = getFirestore(app)
  environment = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  })
  playerDb = environment.authenticatedContext('player').firestore()
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore()
    const batch = writeBatch(db)
    const session = {
      name: 'Viernes', status: 'closed', groupId: 'friends', groupName: 'Amigos',
      location: 'Casa de Juan', closedAt: Timestamp.fromDate(new Date('2026-09-08T02:59:59Z')),
      playerIds: ['player'], players: [{ userId: 'player' }],
      playerResults: { player: { buyins: 4000, cashouts: 5000 } },
    }
    for (let index = 1; index <= 27; index++) {
      const id = 'session-' + String(index).padStart(2, '0')
      batch.set(doc(db, 'sessions', id), session)
    }
    batch.set(doc(db, 'sessions/legacy'), {
      playerIds: ['player'], status: 'closed', closedAt: session.closedAt, location: 'Casa de Sofía',
    })
    batch.set(doc(db, 'sessions/undated'), {
      playerIds: ['player'], status: 'closed', closedAt: null, location: '',
    })
    // The earliest sessions were saved without a location field.
    batch.set(doc(db, 'sessions/no-location'), {
      playerIds: ['player'], players: [{ userId: 'player' }], status: 'closed',
      closedAt: Timestamp.fromDate(new Date('2026-07-15T12:00:00Z')),
      playerResults: { player: { buyins: 4000, cashouts: 4000 } },
    })
    batch.set(doc(db, 'sessions/another-day'), {
      ...session, closedAt: Timestamp.fromDate(new Date('2026-09-08T03:00:00Z')),
    })
    batch.set(doc(db, 'sessions/private'), { ...session, playerIds: ['other'], players: [{ userId: 'other' }] })
    batch.set(doc(db, 'buyins/legacy-buy'), { sessionId: 'legacy', playerId: 'player', status: 'confirmed', amount: 4000 })
    batch.set(doc(db, 'cashouts/legacy-out'), { sessionId: 'legacy', playerId: 'player', amount: 1500 })
    batch.set(doc(db, 'earlyExits/legacy-exit'), { sessionId: 'legacy', playerId: 'player', status: 'confirmed', cashoutAmount: 3000 })
    await batch.commit()
  })
  expect(await prepareResultIndex(server, 'player')).toEqual({ ready: false })
  expect(await prepareResultIndex(server, 'player')).toEqual({ ready: true })
}, 30000)

afterAll(async () => {
  if (app) await deleteApp(app)
  if (environment) {
    await environment.clearFirestore()
    await environment.cleanup()
  }
})

it('pagina un filtro de mesa y fecha en el servidor, incluso con fechas repetidas', async () => {
  const filters = { from: '2026-09-07', to: '2026-09-07', table: 'group:friends' }
  const first = await getPlayerResultsPage('player', filters)
  expect(first.rows).toHaveLength(25)
  expect(first.cursor).toBeTruthy()
  const second = await getPlayerResultsPage('player', filters, first.cursor)
  expect(second.rows).toHaveLength(2)
  expect(second.cursor).toBeNull()
  expect(new Set([...first.rows, ...second.rows].map((row) => row.sessionId)).size).toBe(27)
  expect(second.rows[0].net).toBe(1000)
})

it('carga resultados históricos debajo de la primera página y aplica el calendario argentino', async () => {
  expect(await getAllPlayerResults('player', { table: 'place:Casa de Sofía' })).toEqual([
    expect.objectContaining({ sessionId: 'legacy', buyins: 4000, cashouts: 4500, net: 500 }),
  ])
  expect(await getAllPlayerResults('player', { table: 'none' })).toEqual([
    expect.objectContaining({ sessionId: 'no-location' }),
    expect.objectContaining({ sessionId: 'undated', closedAt: null }),
  ])
  expect((await getAllPlayerResults('player', { from: '2026-09-08' })).map((row) => row.sessionId))
    .toEqual(['another-day'])
  expect(await getResultTables('player')).toContainEqual({ value: 'place:Casa de Sofía', label: 'Casa de Sofía' })
})

it('mantiene el mismo resultado con resúmenes mensuales y restringe el acceso al dueño', async () => {
  const months = await server.collection('users/player/resultMonths').get()
  expect(months.docs.map((item) => item.id)).toEqual(['2026-07', '2026-09', 'undated'])
  const other = environment.authenticatedContext('other').firestore()
  for (const path of ['users/player/resultMonths/2026-09', 'users/player/resultIndex/state']) {
    await assertFails(getDoc(doc(other, path)))
    await assertFails(setDoc(doc(playerDb, path), { ready: true }))
  }
  for (const filters of [{}, { from: '2026-09-08' }, { to: '2026-09-07', table: 'group:friends' },
    { table: 'place:Casa de Sofía' }, { table: 'none' }]) {
    const monthly = await new Promise((resolve, reject) => {
      const stop = listenMonthlyResults('player', filters, (rows, fromCache) => {
        if (fromCache) return
        stop()
        resolve(rows)
      }, reject)
    })
    expect(monthly).toEqual(await getAllPlayerResults('player', filters))
  }
}, 30000)

it('conserva las páginas cargadas cuando cambia la primera y al reabrir una partida', async () => {
  const added = server.collection('sessions').doc('fresh')
  const source = (await server.doc('sessions/session-01').get()).data()
  const updates = []
  let stop
  try {
    await new Promise((resolve, reject) => {
      stop = listenPlayerResults('player', {}, ({ rows }) => {
        updates.push(rows.map((row) => row.sessionId))
        if (updates.length === 1) added.set({ ...source, closedAt: new Date('2026-10-02') }).catch(reject)
        if (updates.length === 2) added.update({ status: 'active', closedAt: null }).catch(reject)
        if (updates.length === 3) resolve()
      }, reject, 50)
    })
    expect(updates.map((ids) => ids.length)).toEqual([31, 32, 31])
    expect(updates[1]).toEqual(['fresh', ...updates[0]])
    expect(updates[2]).toEqual(updates[0])
  } finally {
    stop?.()
  }
}, 30000)

it('lista en el historial las partidas sin fichas finales y las excluye de estadísticas y exportaciones', async () => {
  const live = (listen) => new Promise((resolve, reject) => {
    const stop = listen((rows, fromCache) => {
      if (fromCache) return
      stop()
      resolve(rows)
    }, reject)
  })
  const filters = { from: '2026-08-01', to: '2026-08-31' }
  const unrecorded = server.collection('sessions').doc('unrecorded')
  await unrecorded.set({
    name: 'Sin fichas', status: 'unrecorded', location: 'Casa de Juan', playerIds: ['player'], players: [{ userId: 'player' }],
    closedAt: Timestamp.fromDate(new Date('2026-08-23T12:00:00Z')).toDate(),
  })
  await server.doc('buyins/unrecorded-buy').set({ sessionId: 'unrecorded', playerId: 'player', status: 'confirmed', amount: 9000 })
  try {
    const history = await live((next, fail) => listenPlayerResults('player', filters, (page) => next(page.rows, page.fromCache), fail))
    expect(history).toEqual([expect.objectContaining({ sessionId: 'unrecorded', unrecorded: true, net: 0 })])
    expect(await live((next, fail) => listenMonthlyResults('player', filters, next, fail))).toEqual([])
    expect(await getAllPlayerResults('player', filters)).toEqual([])
  } finally {
    await unrecorded.delete()
  }
}, 30000)

it('muestra sin conexión el historial y las estadísticas ya consultados', async () => {
  const filters = { from: '2026-09-07', to: '2026-09-07', table: 'place:Casa de Sofía' }
  /** Resolves with the live rows, then with the cached ones after losing the connection. */
  const follow = (listen) => new Promise((resolve, reject) => {
    let live
    const stop = listen((rows, fromCache) => {
      if (!fromCache && !live) {
        live = rows
        disableNetwork(playerDb).catch(reject)
      } else if (fromCache && live) {
        stop()
        resolve({ live, cached: rows })
      }
    }, reject)
  })
  try {
    for (const listen of [
      (next, fail) => listenPlayerResults('player', filters, (page) => next(page.rows, page.fromCache), fail),
      (next, fail) => listenMonthlyResults('player', filters, next, fail),
    ]) {
      const { live, cached } = await follow(listen)
      expect(live).toEqual([expect.objectContaining({ sessionId: 'legacy' })])
      // A result whose movements are no longer cached is omitted instead of shown as $0.
      expect(cached.every((row) => row.sessionId === 'legacy' && row.net === 500)).toBe(true)
      await enableNetwork(playerDb)
    }
  } finally {
    await enableNetwork(playerDb)
  }
}, 30000)
