import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc } from 'firebase/firestore'
import { createSessionInvite, redeemSessionInvite } from '../functions/sessionInvites.js'
import { stableDocumentId } from '../functions/security.js'

const requireFunctions = createRequire(new URL('../functions/package.json', import.meta.url))
const { initializeApp, deleteApp } = requireFunctions('firebase-admin/app')
const { getFirestore, Timestamp } = requireFunctions('firebase-admin/firestore')
const projectId = 'poker-track-invites-test'
let app
let db
let environment

beforeAll(async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Estas pruebas requieren Firestore Emulator')
  app = initializeApp({ projectId }, projectId)
  db = getFirestore(app)
  environment = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  })
})

afterAll(async () => {
  if (environment) {
    await environment.clearFirestore()
    await environment.cleanup()
  }
  if (app) await deleteApp(app)
})

async function fixture(fields = {}) {
  const id = randomUUID()
  const admin = { uid: `admin-${id}` }
  const joiner = { userId: `joiner-${id}`, displayName: 'Cuenta registrada' }
  const other = { userId: `other-${id}`, displayName: 'Otra cuenta' }
  const guestId = `guest-${id}`
  const ref = db.collection('sessions').doc(id)
  const players = [
    { userId: admin.uid, displayName: 'Admin', seatNumber: 1, state: 'active' },
    { userId: null, playerId: guestId, displayName: 'Invitado', seatNumber: 2, state: 'active' },
  ]
  await ref.set({
    name: 'Mesa local', status: 'active', stage: 'active', adminId: admin.uid, createdBy: admin.uid,
    playerIds: [admin.uid], playerKeys: [admin.uid, guestId], players, totalPot: 8000,
    ...fields,
  })
  return { id, admin, joiner, other, guestId, ref }
}

function clientSession(userId, sessionId) {
  return doc(environment.authenticatedContext(userId).firestore(), 'sessions', sessionId)
}

it('incorpora una cuenta una sola vez, sin compra inicial, y habilita el acceso a su partida', async () => {
  const f = await fixture()
  await assertFails(getDoc(clientSession(f.joiner.userId, f.id)))
  await expect(createSessionInvite(db, { uid: f.other.userId }, f.id))
    .rejects.toMatchObject({ code: 'permission-denied' })
  const { token } = await createSessionInvite(db, f.admin, f.id)
  const replies = await Promise.all([
    redeemSessionInvite(db, f.joiner, token),
    redeemSessionInvite(db, f.joiner, token),
  ])
  expect(replies).toEqual([{ sessionId: f.id }, { sessionId: f.id }])

  const joined = (await assertSucceeds(getDoc(clientSession(f.joiner.userId, f.id)))).data()
  expect(joined.playerIds).toEqual(expect.arrayContaining([f.admin.uid, f.joiner.userId]))
  expect(joined.playerKeys.filter((id) => id === f.joiner.userId)).toHaveLength(1)
  expect(joined.players.filter((player) => player.userId === f.joiner.userId)).toHaveLength(1)
  expect(new Set(joined.players.map((player) => player.seatNumber)).size).toBe(3)
  expect(joined.totalPot).toBe(8000)
  expect((await db.collection('buyins').where('sessionId', '==', f.id).get()).empty).toBe(true)
  expect((await f.ref.collection('activity').where('type', '==', 'player_added').get()).size).toBe(1)
  await assertFails(getDoc(clientSession(f.other.userId, f.id)))

  await f.ref.update({ status: 'closed', stage: 'settlement' })
  await expect(redeemSessionInvite(db, f.other, token)).rejects.toMatchObject({ code: 'failed-precondition' })
  await expect(redeemSessionInvite(db, f.joiner, token)).resolves.toEqual({ sessionId: f.id })
}, 30000)

it('vincula el asiento de invitado al historial y a la liquidación cerrada una sola vez', async () => {
  const f = await fixture({ status: 'closed', stage: 'settlement' })
  const { guestId } = f
  const batch = db.batch()
  const buyin = db.collection('buyins').doc(f.id)
  const cashout = db.collection('cashouts').doc(f.id)
  const exit = db.collection('earlyExits').doc(f.id)
  const advance = db.collection('advancePayments').doc(f.id)
  const settlement = db.collection('settlements').doc(f.id)
  const cashReceipt = db.collection('functionEvents').doc(stableDocumentId('settlement-cash-receipt', f.id))
  const cash = { sessionId: f.id, fromPlayerId: f.admin.uid, toPlayerId: guestId, amount: 2500, method: 'cash', status: 'paid' }
  batch.set(buyin, { sessionId: f.id, playerId: guestId, amount: 4000, status: 'confirmed' })
  batch.set(cashout, { sessionId: f.id, playerId: guestId, amount: 5500 })
  batch.set(exit, { sessionId: f.id, playerId: guestId, cashoutAmount: 1000, status: 'confirmed' })
  batch.set(advance, { sessionId: f.id, fromPlayerId: guestId, toPlayerId: f.admin.uid, amount: 100, status: 'confirmed' })
  batch.set(settlement, cash)
  batch.set(cashReceipt, { ...cash, type: 'settlement_cash_payment' })
  batch.update(f.ref, {
    cashoutDraft: [{ playerId: guestId, amount: 5500 }],
    playerResults: {
      [f.admin.uid]: { buyins: 4000, cashouts: 1500 },
      [guestId]: { buyins: 4000, cashouts: 6500 },
    },
  })
  await batch.commit()
  const { token } = await createSessionInvite(db, f.admin, f.id, guestId)
  const payload = { sessionId: f.id }
  await expect(redeemSessionInvite(db, f.joiner, token)).resolves.toEqual(payload)
  await expect(redeemSessionInvite(db, f.joiner, token)).resolves.toEqual(payload)
  await expect(redeemSessionInvite(db, f.other, token)).rejects.toMatchObject({ code: 'already-exists' })

  const uid = f.joiner.userId
  const linked = (await assertSucceeds(getDoc(clientSession(uid, f.id)))).data()
  expect(linked).toMatchObject({
    playerIds: [f.admin.uid, uid], playerKeys: [f.admin.uid, uid],
    cashoutDraft: [{ playerId: uid, amount: 5500 }],
    playerResults: { [uid]: { buyins: 4000, cashouts: 6500 } },
  })
  const months = await db.collection('users').doc(uid).collection('resultMonths').get()
  expect(months.docs[0].data().rows[f.id]).toMatchObject({ buyins: 4000, cashouts: 6500 })
  expect(linked.playerResults).not.toHaveProperty(guestId)
  expect(linked.players[1]).toMatchObject({ userId: uid, seatNumber: 2, displayName: 'Invitado' })
  for (const item of [buyin, cashout, exit]) expect((await item.get()).data().playerId).toBe(uid)
  expect((await advance.get()).data().fromPlayerId).toBe(uid)
  for (const item of [settlement, cashReceipt]) expect((await item.get()).data()).toMatchObject({ toPlayerId: uid, amount: 2500, status: 'paid' })
  expect((await f.ref.collection('activity').where('type', '==', 'guest_linked').get()).size).toBe(1)
}, 30000)

it('rechaza un enlace vencido sin cambiar asientos ni consumir el vínculo', async () => {
  const f = await fixture()
  const { token } = await createSessionInvite(db, f.admin, f.id, f.guestId)
  const record = db.collection('sessionInvites').doc(stableDocumentId('invite', token))
  await record.update({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) })
  await expect(redeemSessionInvite(db, f.joiner, token)).rejects.toMatchObject({ code: 'not-found' })
  expect((await f.ref.get()).data().playerIds).toEqual([f.admin.uid])
  expect((await record.get()).data()).not.toHaveProperty('claimedBy')
})
