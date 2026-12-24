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

const call = (name, userId, data, token) => handlers[name].run({ auth: { uid: userId, token }, app: { appId: 'test' }, data })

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

async function closedCashFixture() {
  const id = randomUUID()
  const admin = `admin-${id}`
  const payer = `payer-${id}`
  const otherPayer = `other-payer-${id}`
  const receiver = `receiver-${id}`
  const otherReceiver = `other-receiver-${id}`
  const guestPayer = `guest-payer-${id}`
  const guestReceiver = `guest-receiver-${id}`
  const playerIds = [admin, payer, otherPayer, receiver, otherReceiver]
  const sessionRef = db.collection('sessions').doc(id)
  await sessionRef.set({
    name: 'Liquidación en efectivo', status: 'closed', stage: 'settlement', adminId: admin, createdBy: admin,
    playerIds, playerKeys: [...playerIds, guestPayer, guestReceiver], settlementCount: 4,
    players: [
      ...playerIds.map((userId) => ({ userId, displayName: userId })),
      ...[guestPayer, guestReceiver].map((playerId) => ({ playerId, userId: null, displayName: playerId })),
    ],
  })
  const add = (fromPlayerId, toPlayerId, amount, status = 'pending') => db.collection('settlements').add({
    sessionId: id, fromPlayerId, toPlayerId, amount, status,
  })
  const [original, second, unchanged, previous] = await Promise.all([
    add(payer, receiver, 2500), add(otherPayer, otherReceiver, 1500),
    add(guestPayer, guestReceiver, 3500), add(payer, receiver, 300, 'paid'),
  ])
  return { id, sessionRef, admin, payer, otherPayer, receiver, otherReceiver, guestPayer, guestReceiver, original, second, unchanged, previous }
}

const cashRequest = (f, overrides = {}) => ({
  sessionId: f.id, fromPlayerId: f.payer, toPlayerId: f.otherReceiver, amount: 1000, requestId: randomUUID(), ...overrides,
})

describe('alias de cobro por partida', () => {
  it('solo lo comparte con el pagador autorizado mientras el pago esté pendiente', async () => {
    const f = await closedCashFixture()
    const own = { sessionId: f.id }
    const payment = { ...own, settlementId: f.original.id }
    await expect(call('setSettlementAlias', f.receiver, { ...own, alias: 'alias con espacios' }))
      .rejects.toMatchObject({ code: 'invalid-argument' })
    await expect(call('setSettlementAlias', 'outsider', { ...own, alias: 'alias.poker' }))
      .rejects.toMatchObject({ code: 'permission-denied' })
    expect(await call('setSettlementAlias', f.receiver, { ...own, alias: 'alias.poker' })).toEqual({ alias: 'alias.poker' })
    expect(await call('getSettlementAlias', f.receiver, own)).toEqual({ alias: 'alias.poker' })
    expect(await call('getSettlementAlias', f.payer, payment)).toEqual({ alias: 'alias.poker' })
    await expect(call('getSettlementAlias', f.otherPayer, payment))
      .rejects.toMatchObject({ code: 'permission-denied' })
    await expect(call('getSettlementAlias', f.admin, payment, { globalAdmin: true }))
      .rejects.toMatchObject({ code: 'permission-denied' })

    await call('setSettlementAlias', f.receiver, { ...own, alias: '' })
    expect(await call('getSettlementAlias', f.payer, payment)).toEqual({ alias: '' })
    await call('setSettlementAlias', f.receiver, { ...own, alias: 'alias.poker' })
    await call('setSettlementStatus', f.payer, { settlementId: f.original.id, status: 'paid' })
    await expect(call('getSettlementAlias', f.payer, payment))
      .rejects.toMatchObject({ code: 'permission-denied' })
  }, 30000)
})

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

describe('pagos en efectivo en la liquidación', () => {
  it('recalcula los pendientes entre cualquier deudor y acreedor y conserva los pagos previos', async () => {
    const f = await closedCashFixture()
    const request = cashRequest(f)
    const { paymentId } = await call('recordSettlementCashPayment', f.payer, request)
    expect(await call('recordSettlementCashPayment', f.payer, request)).toMatchObject({ paymentId })
    await expect(call('recordSettlementCashPayment', f.payer, { ...request, amount: 400 })).rejects.toBeDefined()

    const docs = await settlements(f)
    expect(docs.find((doc) => doc.id === paymentId)?.data()).toMatchObject({
      fromPlayerId: f.payer, toPlayerId: f.otherReceiver, amount: 1000, status: 'paid', method: 'cash',
    })
    expect(docs.find((doc) => doc.id === f.previous.id)?.data()).toMatchObject({ amount: 300, status: 'paid' })
    expect(docs.find((doc) => doc.id === f.unchanged.id)?.data()).toMatchObject({ amount: 3500, status: 'pending' })
    expect(docs.some((doc) => [f.original.id, f.second.id].includes(doc.id))).toBe(false)
    const pending = docs.filter((doc) => doc.data().status === 'pending').map((doc) => doc.data())
    expect(pending).toHaveLength(4)
    expect(pending).toEqual(expect.arrayContaining([
      expect.objectContaining({ fromPlayerId: f.otherPayer, toPlayerId: f.receiver, amount: 1500 }),
      expect.objectContaining({ fromPlayerId: f.payer, toPlayerId: f.receiver, amount: 1000 }),
      expect.objectContaining({ fromPlayerId: f.payer, toPlayerId: f.otherReceiver, amount: 500 }),
    ]))
    expect((await f.sessionRef.get()).data().settlementCount).toBe(docs.length)
    await expect(call('setSettlementStatus', f.payer, { settlementId: f.original.id, status: 'paid' })).rejects.toBeDefined()
  }, 30000)

  it('valida montos y jugadores, y admite que un administrador registre el efectivo de invitados', async () => {
    const f = await closedCashFixture()
    const request = cashRequest(f)
    await expect(call('recordSettlementCashPayment', f.otherReceiver, request)).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(call('recordSettlementCashPayment', `outsider-${f.id}`, request)).rejects.toMatchObject({ code: 'permission-denied' })
    for (const amount of [0, -1, 10.5, 100_000_001]) {
      await expect(call('recordSettlementCashPayment', f.payer, { ...request, amount })).rejects.toMatchObject({ code: 'invalid-argument' })
    }
    for (const invalid of [
      { toPlayerId: f.payer }, { toPlayerId: 'unknown' }, { toPlayerId: f.otherPayer }, { amount: 1501 },
    ]) {
      await expect(call('recordSettlementCashPayment', f.payer, { ...request, ...invalid })).rejects.toBeDefined()
    }
    expect(await settlements(f)).toHaveLength(4)

    const guestPayment = cashRequest(f, { fromPlayerId: f.guestPayer, toPlayerId: f.guestReceiver, amount: 500 })
    await call('recordSettlementCashPayment', f.admin, guestPayment)
    await call('recordSettlementCashPayment', `global-${f.id}`, { ...guestPayment, requestId: randomUUID() }, { globalAdmin: true })
    expect((await settlements(f)).filter((doc) => doc.data().method === 'cash' && doc.data().status === 'paid')).toHaveLength(2)
  }, 30000)

  it('aplica un solo pago cuando dos importes concurrentes compiten por el mismo saldo', async () => {
    const f = await closedCashFixture()
    const requests = [cashRequest(f), cashRequest(f)]
    const results = await Promise.allSettled(requests.map((request) => call('recordSettlementCashPayment', f.payer, request)))
    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected'])
    const docs = await settlements(f)
    expect(docs.filter((doc) => doc.data().method === 'cash' && doc.data().status === 'paid')).toHaveLength(1)
    const pending = docs.filter((doc) => doc.data().status === 'pending' && doc.data().toPlayerId === f.otherReceiver)
    expect(pending.reduce((sum, doc) => sum + doc.data().amount, 0)).toBe(500)
  }, 30000)

  it('deshace el efectivo sin duplicarlo en un reintento y conserva solo los pagos vigentes al reabrir', async () => {
    const f = await fixture()
    const sessionId = f.id
    const playerPayment = cashRequest(f, { fromPlayerId: f.admin, toPlayerId: f.player })
    await expect(call('recordSettlementCashPayment', f.admin, playerPayment)).rejects.toBeDefined()
    await call('finalizeSession', f.admin, { sessionId })
    const confirmed = await call('recordSettlementCashPayment', f.admin, playerPayment)
    const guestPayment = cashRequest(f, { fromPlayerId: f.admin, toPlayerId: f.guest, amount: 900 })
    const cancelled = await call('recordSettlementCashPayment', f.admin, guestPayment)
    const update = { settlementId: cancelled.paymentId, status: 'pending' }
    expect(await call('setSettlementStatus', f.admin, update)).toEqual({ status: 'cancelled' })
    expect(await call('setSettlementStatus', f.admin, update)).toEqual({ status: 'cancelled' })
    expect(await call('recordSettlementCashPayment', f.admin, guestPayment)).toMatchObject({ paymentId: cancelled.paymentId })
    await expect(call('setSettlementStatus', f.admin, { ...update, status: 'paid' })).rejects.toBeDefined()

    const docs = await settlements(f)
    expect(docs.some((doc) => doc.id === cancelled.paymentId)).toBe(false)
    expect((await f.sessionRef.get()).data().settlementCount).toBe(docs.length)
    const pending = docs.filter((doc) => doc.data().status === 'pending')
    expect(pending.map((doc) => doc.data())).toEqual(expect.arrayContaining([
      expect.objectContaining({ toPlayerId: f.player, amount: 1500 }),
      expect.objectContaining({ toPlayerId: f.guest, amount: 1500 }),
    ]))
    const paymentEvents = (await f.sessionRef.collection('activity').where('entityId', '==', cancelled.paymentId).get()).docs
    expect(paymentEvents.map((doc) => doc.data().type).sort()).toEqual(['settlement_cash_cancelled', 'settlement_cash_recorded'])
    await call('setSessionStage', f.admin, { sessionId, stage: 'active' })
    const advances = await db.collection('advancePayments').where('sessionId', '==', sessionId).get()
    expect(advances.docs.map((doc) => doc.data())).toEqual([
      expect.objectContaining({ sourceSettlementId: confirmed.paymentId, toPlayerId: f.player, amount: 1000, status: 'confirmed', method: 'cash' }),
    ])
    await call('setSessionStage', f.admin, { sessionId, stage: 'cashout' })
    await call('replaceCashouts', f.admin, { sessionId, amounts: { [f.admin]: 0, [f.player]: 2500, [f.guest]: 1500 } })
    const reclosed = await call('finalizeSession', f.admin, { sessionId })
    expect(sortTransfers(reclosed.transfers)).toEqual(sortTransfers([
      { from: f.admin, to: f.player, amount: 1500 }, { from: f.admin, to: f.guest, amount: 1500 },
    ]))
  }, 30000)
})

it('aplica una sola alta tardía por intento y permite invitados homónimos en altas distintas', async () => {
  const f = await fixture()
  await call('setSessionStage', f.admin, { sessionId: f.id, stage: 'active' })
  const data = { sessionId: f.id, requestId: randomUUID(), players: [{ userId: null, displayName: 'Luz' }] }
  const add = (request) => call('addPlayersToSession', f.admin, request)
  const [first, retry] = await Promise.all([add(data), add(data)])
  expect(retry).toEqual(first)
  expect(await add(data)).toEqual(first)
  expect((await f.sessionRef.get()).data().players).toHaveLength(4)
  await expect(add({ ...data, players: [{ displayName: 'Otra' }] })).rejects.toMatchObject({ code: 'invalid-argument' })
  await expect(call('addPlayersToSession', f.player, data)).rejects.toMatchObject({ code: 'permission-denied' })
  const next = await add({ ...data, requestId: randomUUID() })
  expect(next.added[0].playerId).not.toBe(first.added[0].playerId)
  expect((await f.sessionRef.collection('activity').where('type', '==', 'player_added').get()).size).toBe(2)
}, 30000)

it('actualiza los resúmenes privados al cerrar y reabrir y rechaza pagos de otro cierre', async () => {
  const f = await fixture()
  const data = { sessionId: f.id }
  await call('finalizeSession', f.admin, data)
  const months = db.collection('users').doc(f.player).collection('resultMonths')
  const rows = async () => (await months.get()).docs.flatMap((doc) => Object.values(doc.data().rows))
  expect(await rows()).toMatchObject([{ buyins: 0, cashouts: 2500 }])
  await expect(call('recordSettlementCashPayment', f.admin, {
    ...data, closedAtMs: 1, fromPlayerId: f.admin, toPlayerId: f.player, amount: 500, requestId: randomUUID(),
  })).rejects.toMatchObject({ code: 'failed-precondition' })
  await call('setSessionStage', f.admin, { ...data, stage: 'active' })
  expect(await rows()).toEqual([])
}, 30000)

it('sincroniza el pozo una sola vez si Firestore reenvía el evento de compra', async () => {
  const sessionRef = db.collection('sessions').doc()
  await sessionRef.set({ totalPot: 4000 })
  const event = {
    id: randomUUID(),
    data: {
      before: { exists: false },
      after: { exists: true, data: () => ({ sessionId: sessionRef.id, amount: 2000, status: 'confirmed' }) },
    },
  }
  await handlers.syncTotalPot.run(event)
  await handlers.syncTotalPot.run(event)
  expect((await sessionRef.get()).data().totalPot).toBe(6000)
}, 30000)
