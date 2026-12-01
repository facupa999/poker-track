import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'

const requireFunctions = createRequire(new URL('../functions/package.json', import.meta.url))
let handlers
let db

beforeAll(async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Estas pruebas requieren Firestore Emulator')
  process.env.GCLOUD_PROJECT = 'poker-track-settlement-test'
  handlers = await import('../functions/index.js')
  db = requireFunctions('firebase-admin/firestore').getFirestore()
})

const call = (name, userId, data) => handlers[name].run({ auth: { uid: userId }, app: { appId: 'test' }, data })

async function fixture({ saveCashouts = true } = {}) {
  const id = randomUUID()
  const admin = `admin-${id}`
  const player = `player-${id}`
  const guest = `guest-${id}`
  const sessionRef = db.collection('sessions').doc(id)
  await sessionRef.set({
    name: 'Liquidacion', status: 'active', stage: 'active', adminId: admin, createdBy: admin,
    playerIds: [admin, player], playerKeys: [admin, player, guest], totalPot: 0,
    players: [
      { userId: admin, displayName: 'Admin' },
      { userId: player, displayName: 'Jugador' },
      { playerId: guest, userId: null, displayName: 'Invitado' },
    ],
  })
  await call('createBuyin', admin, { sessionId: id, playerId: admin, amount: 4000 })
  await call('setSessionStage', admin, { sessionId: id, stage: 'cashout' })
  if (saveCashouts) {
    await call('replaceCashouts', admin, { sessionId: id, amounts: { [admin]: 0, [player]: 2500, [guest]: 1500 } })
  }
  return { id, admin, player, guest, sessionRef }
}

const settlements = async (f) => (await db.collection('settlements').where('sessionId', '==', f.id).get()).docs
const closeEvents = async (f) => (await f.sessionRef.collection('activity').get()).docs.filter((doc) => doc.data().type === 'session_closed')
const sortTransfers = (transfers) => [...transfers].sort((a, b) => a.to.localeCompare(b.to))

describe('cierre de partida con liquidacion persistida', () => {
  it('recupera el conteo sin liquidar después de agregar una compra y permite corregirlo', async () => {
    const f = await fixture({ saveCashouts: false })
    const data = { sessionId: f.id }
    const amounts = { [f.admin]: 0, [f.player]: 2500, [f.guest]: 2500 }
    const reopen = { ...data, stage: 'active', draftEdits: amounts }
    await expect(call('setSessionStage', f.player, reopen)).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(call('setSessionStage', f.admin, { ...reopen, draftEdits: { [f.admin]: -1 } })).rejects.toMatchObject({ code: 'invalid-argument' })
    await call('setSessionStage', f.admin, reopen)
    await call('setSessionStage', f.admin, { ...reopen, draftEdits: { [f.admin]: 500 } })
    expect((await db.collection('cashouts').where('sessionId', '==', f.id).get()).empty).toBe(true)
    await call('createBuyin', f.admin, { ...data, playerId: f.player, amount: 1000 })
    await call('setSessionStage', f.admin, { ...data, stage: 'cashout' })
    const draft = (await f.sessionRef.get()).data().cashoutDraft
    expect(Object.fromEntries(draft.map(({ playerId, amount }) => [playerId, amount]))).toEqual(amounts)

    await call('setSessionStage', f.admin, { ...reopen, draftEdits: { [f.player]: null } })
    expect((await f.sessionRef.get()).data().cashoutDraft).toEqual([
      { playerId: f.admin, amount: 0 }, { playerId: f.guest, amount: 2500 },
    ])
    await call('setSessionStage', f.admin, { ...data, stage: 'cashout' })
    await call('replaceCashouts', f.admin, { ...data, amounts })
    expect((await f.sessionRef.get()).data()).not.toHaveProperty('cashoutDraft')
    await call('finalizeSession', f.admin, data)
    await call('setSessionStage', f.admin, { ...data, stage: 'active' })
    expect((await f.sessionRef.get()).data().cashoutDraft).toEqual(expect.arrayContaining(draft))
  }, 30000)

  it('conserva una sola liquidacion ante dos cierres concurrentes y devuelve los pagos guardados al reintentar', async () => {
    const f = await fixture()
    const data = { sessionId: f.id }
    const responses = await Promise.all([call('finalizeSession', f.admin, data), call('finalizeSession', f.admin, data)])
    expect(sortTransfers(responses[0].transfers)).toEqual(sortTransfers(responses[1].transfers))
    const docs = await settlements(f)
    expect(docs).toHaveLength(2)
    expect(await closeEvents(f)).toHaveLength(1)
    const closed = (await f.sessionRef.get()).data()
    expect(closed).toMatchObject({ status: 'closed', settlementCount: 2, settlementAlgorithmVersion: 3, closedBy: f.admin })
    await call('setSettlementStatus', f.admin, { settlementId: docs[0].id, status: 'paid' })
    const retried = await call('finalizeSession', f.admin, data)
    expect(retried.alreadyClosed).toBe(true)
    expect(sortTransfers(retried.transfers)).toEqual(sortTransfers(responses[0].transfers))
    expect((await docs[0].ref.get()).data().status).toBe('paid')
    expect((await f.sessionRef.get()).data().closedAt.toMillis()).toBe(closed.closedAt.toMillis())
    expect(await closeEvents(f)).toHaveLength(1)
    expect((await settlements(f)).map((doc) => doc.id).sort()).toEqual(docs.map((doc) => doc.id).sort())
    await expect(call('finalizeSession', f.player, data)).rejects.toMatchObject({ code: 'permission-denied' })
  }, 30000)

  it('conserva liquidaciones legacy sin reconstruirlas con el algoritmo nuevo', async () => {
    const f = await fixture()
    await f.sessionRef.update({ status: 'closed', settlementAlgorithmVersion: 2 })
    await db.collection('settlements').add({ sessionId: f.id, fromPlayerId: f.player, toPlayerId: f.guest, amount: 777, status: 'paid' })
    const response = await call('finalizeSession', f.admin, { sessionId: f.id })
    expect(response).toEqual({ alreadyClosed: true, transfers: [{ from: f.player, to: f.guest, amount: 777 }] })
    expect(await closeEvents(f)).toHaveLength(0)
    expect((await settlements(f))).toHaveLength(1)
  })

  it('cierra partidas sin transferencias y permite reintentar ese resultado vacio', async () => {
    const f = await fixture()
    await call('setSessionStage', f.admin, { sessionId: f.id, stage: 'cashout' })
    await call('replaceCashouts', f.admin, { sessionId: f.id, amounts: { [f.admin]: 4000, [f.player]: 0, [f.guest]: 0 } })
    expect((await call('finalizeSession', f.admin, { sessionId: f.id })).transfers).toEqual([])
    expect((await f.sessionRef.get()).data().settlementCount).toBe(0)
    expect(await call('finalizeSession', f.admin, { sessionId: f.id })).toEqual({ transfers: [], alreadyClosed: true })
    expect(await closeEvents(f)).toHaveLength(1)
  })

  it('acumula dos salidas del mismo jugador y su pago anterior al reingreso', async () => {
    const f = await fixture()
    await call('setSessionStage', f.admin, { sessionId: f.id, stage: 'active' })
    await call('createBuyin', f.admin, { sessionId: f.id, playerId: f.player, amount: 1000 })
    await call('createBuyin', f.admin, { sessionId: f.id, playerId: f.guest, amount: 1000 })
    const first = await call('requestEarlyExit', f.player, { sessionId: f.id, cashoutAmount: 500 })
    await call('resolveEarlyExit', f.admin, { exitId: first.exitId, decision: 'confirmed' })
    const payment = await call('recordAdvancePayment', f.player, { exitId: first.exitId, toPlayerId: f.guest })
    await call('resolveAdvancePayment', f.admin, { paymentId: payment.paymentId, decision: 'confirmed' })
    await call('reactivatePlayer', f.admin, { sessionId: f.id, playerId: f.player })
    await call('createBuyin', f.admin, { sessionId: f.id, playerId: f.player, amount: 500 })
    const second = await call('requestEarlyExit', f.player, { sessionId: f.id, cashoutAmount: 250 })
    await call('resolveEarlyExit', f.admin, { exitId: second.exitId, decision: 'confirmed' })
    await call('setSessionStage', f.admin, { sessionId: f.id, stage: 'cashout' })
    await call('replaceCashouts', f.admin, { sessionId: f.id, amounts: { [f.admin]: 4000, [f.guest]: 1750 } })
    expect((await call('finalizeSession', f.admin, { sessionId: f.id })).transfers).toEqual([
      { from: f.player, to: f.guest, amount: 250 },
    ])
    const exits = (await db.collection('earlyExits').where('sessionId', '==', f.id).get()).docs
    expect(exits.map((doc) => doc.data().status)).toEqual(['confirmed', 'confirmed'])
    expect((await f.sessionRef.get()).data().settlementCount).toBe(1)
  })

  it.each(['missing-zero', 'duplicate', 'unknown-player', 'fractional'])('bloquea cash-outs inconsistentes: %s', async (scenario) => {
    const f = await fixture()
    const docs = (await db.collection('cashouts').where('sessionId', '==', f.id).get()).docs
    if (scenario === 'missing-zero') await docs.find((doc) => doc.data().playerId === f.admin).ref.delete()
    if (scenario === 'duplicate') {
      const original = docs.find((doc) => doc.data().playerId === f.player)
      await original.ref.update({ amount: 1250 })
      await db.collection('cashouts').add({ ...original.data(), amount: 1250 })
    }
    if (scenario === 'unknown-player') await docs.find((doc) => doc.data().playerId === f.player).ref.update({ playerId: 'intruso' })
    if (scenario === 'fractional') {
      await docs.find((doc) => doc.data().playerId === f.player).ref.update({ amount: 2500.5 })
      await docs.find((doc) => doc.data().playerId === f.guest).ref.update({ amount: 1499.5 })
    }
    await expect(call('finalizeSession', f.admin, { sessionId: f.id })).rejects.toMatchObject({ code: 'failed-precondition' })
    expect((await f.sessionRef.get()).data().status).toBe('active')
    expect(await settlements(f)).toHaveLength(0)
    expect(await closeEvents(f)).toHaveLength(0)
  })
})
