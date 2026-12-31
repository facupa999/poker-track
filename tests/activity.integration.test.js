import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'

const requireFunctions = createRequire(new URL('../functions/package.json', import.meta.url))
let handlers
let db
beforeAll(async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Estas pruebas requieren Firestore Emulator')
  process.env.GCLOUD_PROJECT = 'poker-track-activity-test'
  handlers = await import('../functions/index.js')
  db = requireFunctions('firebase-admin/firestore').getFirestore()
})

const call = (name, userId, data, token) => handlers[name].run({ auth: { uid: userId, token }, app: { appId: 'test' }, data })
async function fixture(status = 'active') {
  const id = randomUUID()
  const admin = `admin-${id}`
  const player = `player-${id}`
  const other = `other-${id}`
  const sessionRef = db.collection('sessions').doc(id)
  await sessionRef.set({
    name: 'Prueba', status, stage: 'active', adminId: admin, createdBy: admin,
    playerIds: [admin, player, other], playerKeys: [admin, player, other], totalPot: 0,
    players: [{ userId: admin, displayName: 'Admin' }, { userId: player, displayName: 'Jugador' }, { userId: other, displayName: 'Otro' }],
  })
  return { id, admin, player, other, sessionRef }
}
const events = async (fixture) => (await fixture.sessionRef.collection('activity').get()).docs.map((doc) => doc.data())

describe('operaciones con cronología atómica', () => {
  it('permite administrar compras y cerrar la partida con el rol global desde afuera de la mesa', async () => {
    const f = await fixture()
    const actor = `global-${f.id}`
    const token = { globalAdmin: true }
    const purchase = { sessionId: f.id, playerId: f.player, amount: 4000, globalAdmin: true }
    await expect(call('createBuyin', actor, purchase)).rejects.toMatchObject({ code: 'permission-denied' })
    const { buyinId } = await call('createBuyin', actor, purchase, token)
    await call('cancelBuyin', actor, { buyinId, reason: 'Duplicada' }, token)
    expect((await events(f)).map((event) => event.actorName)).toEqual(['Administrador global', 'Administrador global'])
    await call('createBuyin', actor, purchase, token)
    await call('setSessionStage', actor, { sessionId: f.id, stage: 'cashout' }, token)
    await call('replaceCashouts', actor, { sessionId: f.id, amounts: { [f.admin]: 4000, [f.player]: 0, [f.other]: 0 } }, token)
    await call('finalizeSession', actor, { sessionId: f.id }, token)
    expect((await f.sessionRef.get()).data()).toMatchObject({ status: 'closed', adminId: f.admin, closedBy: actor })
    const settlements = await db.collection('settlements').where('sessionId', '==', f.id).get()
    await call('setSettlementStatus', actor, { settlementId: settlements.docs[0].id, status: 'paid' }, token)
    expect((await settlements.docs[0].ref.get()).data()).toMatchObject({ status: 'paid', updatedBy: actor })
  })

  it('genera el enlace de un invitado antiguo identificado por su nombre', async () => {
    const f = await fixture('closed')
    const session = (await f.sessionRef.get()).data()
    const guest = { userId: null, displayName: 'Juan Pérez' }
    const invite = (guestId) => call('createInviteLink', f.admin, { sessionId: f.id, guestId })
    await f.sessionRef.update({ players: [...session.players, guest] })
    await expect(invite('Juan Pérez')).resolves.toMatchObject({ token: expect.any(String) })
    for (const guestId of [' ', 'Otra persona', 'x'.repeat(201), 5]) {
      await expect(invite(guestId)).rejects.toMatchObject({ code: 'invalid-argument' })
    }
    await f.sessionRef.update({ players: [...session.players, guest, { ...guest }] })
    await expect(invite('Juan Pérez')).rejects.toMatchObject({ code: 'failed-precondition' })
  })

  it('acepta propuestas de miembros sin rol y fija su autor y estado en el servidor', async () => {
    const actor = randomUUID()
    await expect(call('submitSuggestion', actor, { title: ' ', description: 'Detalle' })).rejects.toMatchObject({ code: 'invalid-argument' })
    await call('submitSuggestion', actor, { title: ' Idea ', description: ' Detalle ', authorId: 'otro', status: 'implemented' })
    const results = await db.collection('suggestions').where('authorId', '==', actor).get()
    expect(results.docs.map((item) => item.data())).toEqual([
      { authorId: actor, title: 'Idea', description: 'Detalle', status: 'pending', createdAt: expect.anything() },
    ])
  })
  it('guarda autor, fecha y motivo de compras; los intentos fallidos no agregan eventos', async () => {
    const f = await fixture()
    const { buyinId, status } = await call('createBuyin', f.player, { sessionId: f.id, amount: 4000 })
    expect(status).toBe('confirmed')
    await expect(call('cancelBuyin', f.other, { buyinId, reason: 'No autorizado' })).rejects.toMatchObject({ code: 'permission-denied' })
    await call('cancelBuyin', f.player, { buyinId, reason: 'Compra duplicada' })
    const buyinRef = db.collection('buyins').doc(buyinId)
    expect((await buyinRef.get()).data()).toMatchObject({ status: 'confirmed', cancellationRequest: { requestedBy: f.player } })
    await expect(call('cancelBuyin', f.player, { buyinId, decision: 'approve' })).rejects.toMatchObject({ code: 'permission-denied' })
    await call('cancelBuyin', f.admin, { buyinId, decision: 'approve' })
    expect((await buyinRef.get()).data().status).toBe('cancelled')
    const log = await events(f)
    expect(log).toHaveLength(2)
    expect(log.find((event) => event.type === 'buyin_created')).toMatchObject({ actorId: f.player, actorName: 'Jugador', entityId: buyinId })
    expect(log.find((event) => event.type === 'buyin_cancelled')).toMatchObject({ actorId: f.admin, details: { reason: 'Compra duplicada', amount: 4000 } })
    expect(log.every((event) => typeof event.occurredAt?.toMillis() === 'number')).toBe(true)
  })

  it('solo permite al admin reabrir y conserva los pagos realizados una sola vez', async () => {
    const f = await fixture('closed')
    const paid = await db.collection('settlements').add({
      sessionId: f.id, fromPlayerId: f.player, toPlayerId: f.admin, amount: 4000, status: 'paid',
    })
    const pending = await db.collection('settlements').add({
      sessionId: f.id, fromPlayerId: f.other, toPlayerId: f.admin, amount: 2000, status: 'pending',
    })
    const data = { sessionId: f.id, stage: 'active' }
    await expect(call('setSessionStage', f.player, data)).rejects.toMatchObject({ code: 'permission-denied' })
    await call('setSessionStage', f.admin, data)
    await call('setSessionStage', f.admin, data)
    expect((await f.sessionRef.get()).data()).toMatchObject({ status: 'active', stage: 'active' })
    expect((await paid.get()).exists).toBe(false)
    expect((await pending.get()).exists).toBe(false)
    const payments = await db.collection('advancePayments').where('sessionId', '==', f.id).get()
    expect(payments.docs.map((doc) => doc.data())).toMatchObject([
      { fromPlayerId: f.player, toPlayerId: f.admin, amount: 4000, status: 'confirmed' },
    ])
  })

  it('conserva cada marca y reversión de pago; reintentos idénticos no duplican el registro', async () => {
    const f = await fixture('closed')
    const ref = db.collection('settlements').doc()
    await ref.set({ sessionId: f.id, fromPlayerId: f.player, toPlayerId: f.admin, amount: 4000, status: 'pending' })
    const data = { settlementId: ref.id, status: 'paid' }
    await expect(call('setSettlementStatus', f.other, data)).rejects.toMatchObject({ code: 'permission-denied' })
    await Promise.all([call('setSettlementStatus', f.player, data), call('setSettlementStatus', f.player, data)])
    expect(await events(f)).toHaveLength(1)
    await call('setSettlementStatus', f.admin, { ...data, status: 'pending' })
    await call('setSettlementStatus', f.player, data)
    expect((await events(f)).map((event) => event.type).sort()).toEqual(['settlement_paid', 'settlement_paid', 'settlement_reopened'])
    expect((await ref.get()).data()).toMatchObject({ status: 'paid', updatedBy: f.player })
  })

  it('quita a quien no vino, anula su entrada y deja la mesa lista para cerrar', async () => {
    const f = await fixture()
    const initial = { sessionId: f.id, amount: 4000, status: 'confirmed', isInitial: true }
    const [adminEntry, absentEntry, otherEntry] = await Promise.all([f.admin, f.player, f.other]
      .map((playerId) => db.collection('buyins').add({ ...initial, playerId })))
    await f.sessionRef.update({ cashoutDraft: [{ playerId: f.player, amount: 500 }, { playerId: f.other, amount: 700 }] })
    const data = { sessionId: f.id, playerId: f.player }
    await expect(call('removePlayer', f.other, data)).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(call('removePlayer', f.admin, { ...data, playerId: f.admin })).rejects.toMatchObject({ code: 'failed-precondition' })

    await call('removePlayer', f.admin, data)
    expect((await f.sessionRef.get()).data()).toMatchObject({
      playerIds: [f.admin, f.other], playerKeys: [f.admin, f.other], cashoutDraft: [{ playerId: f.other, amount: 700 }],
      players: [{ userId: f.admin }, { userId: f.other }],
    })
    expect((await absentEntry.get()).data()).toMatchObject({ status: 'cancelled', cancelReason: 'No participó de la partida', cancelledBy: f.admin })
    expect((await adminEntry.get()).data().status).toBe('confirmed')
    expect((await otherEntry.get()).data().status).toBe('confirmed')
    expect((await events(f)).map((event) => event.type).sort()).toEqual(['buyin_cancelled', 'player_removed'])
    await expect(call('removePlayer', f.admin, data)).rejects.toMatchObject({ code: 'not-found' })
    await expect(call('removePlayer', f.admin, { ...data, playerId: f.other })).rejects.toMatchObject({ code: 'failed-precondition' })

    await call('setSessionStage', f.admin, { sessionId: f.id, stage: 'cashout' })
    await call('replaceCashouts', f.admin, { sessionId: f.id, amounts: { [f.admin]: 5000, [f.other]: 3000 } })
    await call('finalizeSession', f.admin, { sessionId: f.id })
    expect((await f.sessionRef.get()).data()).toMatchObject({ status: 'closed', playerResults: { [f.other]: { buyins: 4000, cashouts: 3000 } } })
    expect((await db.collection('users').doc(f.player).collection('resultMonths').get()).empty).toBe(true)
  })

  it('no quita a quien ya tiene movimientos propios', async () => {
    const f = await fixture()
    await call('createBuyin', f.player, { sessionId: f.id, amount: 4000 })
    await expect(call('removePlayer', f.admin, { sessionId: f.id, playerId: f.player })).rejects.toMatchObject({ code: 'failed-precondition' })
    expect((await f.sessionRef.get()).data().players).toHaveLength(3)
  })

  it('anula una partida creada por error una sola vez y no deja seguir operando', async () => {
    const f = await fixture()
    const data = { sessionId: f.id }
    await call('createBuyin', f.player, { ...data, amount: 4000 })
    await expect(call('cancelSession', f.player, data)).rejects.toMatchObject({ code: 'permission-denied' })
    await call('cancelSession', f.admin, data)
    await expect(call('cancelSession', f.admin, data)).resolves.toEqual({ status: 'cancelled' })
    expect((await f.sessionRef.get()).data()).toMatchObject({ status: 'cancelled', cancelledBy: f.admin })
    expect((await events(f)).filter((event) => event.type === 'session_cancelled')).toHaveLength(1)
    for (const [name, extra] of [['createBuyin', { amount: 4000 }], ['setSessionStage', { stage: 'cashout' }], ['createInviteLink', {}]]) {
      await expect(call(name, f.admin, { ...data, ...extra })).rejects.toMatchObject({ code: 'failed-precondition' })
    }
  })

  it('no anula una partida cerrada, en cierre o con salidas confirmadas', async () => {
    const closed = await fixture('closed')
    await expect(call('cancelSession', closed.admin, { sessionId: closed.id })).rejects.toMatchObject({ code: 'failed-precondition' })
    const closing = await fixture()
    await closing.sessionRef.update({ stage: 'cashout' })
    await expect(call('cancelSession', closing.admin, { sessionId: closing.id })).rejects.toMatchObject({ code: 'failed-precondition' })
    const withExit = await fixture()
    await db.collection('earlyExits').add({ sessionId: withExit.id, playerId: withExit.player, status: 'confirmed', cashoutAmount: 0 })
    await expect(call('cancelSession', withExit.admin, { sessionId: withExit.id })).rejects.toMatchObject({ code: 'failed-precondition' })
    expect((await withExit.sessionRef.get()).data().status).toBe('active')
  })

  it('cierra sin fichas finales sin dejar resultados y permite reabrir para cargarlas', async () => {
    const f = await fixture()
    const data = { sessionId: f.id }
    const createdAt = new Date('2026-08-17T23:00:00Z')
    const expectPlayedThen = ({ closedAt }) => {
      expect(closedAt.toMillis()).toBeGreaterThan(createdAt.getTime())
      expect(closedAt.toMillis()).toBeLessThan(createdAt.getTime() + 24 * 60 * 60 * 1000)
    }
    await f.sessionRef.update({ createdAt })
    await call('createBuyin', f.admin, { ...data, playerId: f.player, amount: 6000 })
    // Old games can keep a request from when purchases needed a confirmation.
    const pending = await db.collection('buyins').add({ ...data, playerId: f.other, amount: 4000, status: 'pending' })
    const draftEdits = { [f.player]: 2500, [f.other]: null }
    await expect(call('closeWithoutResults', f.player, data)).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(call('closeWithoutResults', f.admin, { ...data, draftEdits: { desconocido: 1 } })).rejects.toMatchObject({ code: 'invalid-argument' })
    await call('closeWithoutResults', f.admin, { ...data, draftEdits })
    await expect(call('closeWithoutResults', f.admin, { ...data, draftEdits })).resolves.toEqual({ status: 'unrecorded' })

    const closed = (await f.sessionRef.get()).data()
    expect(closed).toMatchObject({ status: 'unrecorded', closedBy: f.admin, cashoutDraft: [{ playerId: f.player, amount: 2500 }] })
    expectPlayedThen(closed)
    expect(closed).not.toHaveProperty('playerResults')
    expect((await events(f)).filter((event) => event.type === 'session_unrecorded')).toHaveLength(1)
    expect((await db.collection('settlements').where('sessionId', '==', f.id).get()).empty).toBe(true)
    expect(await call('preparePlayerResults', f.player, {})).toEqual({ ready: true })
    expect((await db.collection('users').doc(f.player).collection('resultMonths').get()).empty).toBe(true)
    for (const [name, extra] of [['createBuyin', { amount: 4000 }], ['setSessionStage', { stage: 'cashout' }], ['finalizeSession', {}],
      ['cancelSession', {}], ['settleAllPayments', {}], ['createInviteLink', {}]]) {
      await expect(call(name, f.admin, { ...data, ...extra })).rejects.toMatchObject({ code: 'failed-precondition' })
    }

    await call('setSessionStage', f.admin, { ...data, stage: 'active' })
    const reopened = (await f.sessionRef.get()).data()
    expect(reopened).toMatchObject({ status: 'active', stage: 'active', closedAt: null, cashoutDraft: [{ playerId: f.player, amount: 2500 }] })
    expect(reopened).not.toHaveProperty('closedBy')
    expect((await pending.get()).data().status).toBe('pending')
    await call('resolveBuyin', f.admin, { buyinId: pending.id, decision: 'rejected' })
    await call('setSessionStage', f.admin, { ...data, stage: 'cashout' })
    await call('replaceCashouts', f.admin, { ...data, amounts: { [f.admin]: 1500, [f.player]: 2500, [f.other]: 2000 } })
    // Once the final chips are saved, closing without them would lose the results.
    await expect(call('closeWithoutResults', f.admin, data)).rejects.toMatchObject({ code: 'failed-precondition' })
    await call('finalizeSession', f.admin, data)
    const settled = (await f.sessionRef.get()).data()
    expect(settled).toMatchObject({ status: 'closed', playerResults: { [f.player]: { buyins: 6000, cashouts: 2500 } } })
    expectPlayedThen(settled)
    const months = await db.collection('users').doc(f.player).collection('resultMonths').get()
    expect(months.docs.map((month) => [month.id, Object.keys(month.data().rows)])).toEqual([['2026-08', [f.id]]])
    await expect(call('closeWithoutResults', f.admin, data)).rejects.toMatchObject({ code: 'failed-precondition' })
  })

  it('no cierra sin fichas una partida anulada', async () => {
    const f = await fixture('cancelled')
    await expect(call('closeWithoutResults', f.admin, { sessionId: f.id })).rejects.toMatchObject({ code: 'failed-precondition' })
    expect((await f.sessionRef.get()).data().status).toBe('cancelled')
  })

  it('marca juntos todos los pagos pendientes y cada uno se puede deshacer', async () => {
    const f = await fixture('closed')
    const previous = new Date('2026-08-01T12:00:00Z')
    const add = (fromPlayerId, amount, extra = { status: 'pending' }) => db.collection('settlements').add({
      sessionId: f.id, fromPlayerId, toPlayerId: f.admin, amount, ...extra,
    })
    const [first, second, paid] = await Promise.all([
      add(f.player, 4000), add(f.other, 2000), add(f.player, 500, { status: 'paid', updatedBy: f.player, updatedAt: previous }),
    ])
    const data = { sessionId: f.id }
    await expect(call('settleAllPayments', f.player, data)).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(call('settleAllPayments', f.admin, data)).resolves.toEqual({ paid: 2 })
    await expect(call('settleAllPayments', f.admin, data)).resolves.toEqual({ paid: 0 })
    for (const ref of [first, second]) expect((await ref.get()).data()).toMatchObject({ status: 'paid', updatedBy: f.admin })
    expect((await paid.get()).data()).toMatchObject({ updatedBy: f.player })
    expect((await paid.get()).data().updatedAt.toDate()).toEqual(previous)
    expect((await events(f)).map(({ type, entityId, details }) => [type, entityId, details.pendingAmountDelta]).sort((a, b) => a[2] - b[2]))
      .toEqual([['settlement_paid', first.id, -4000], ['settlement_paid', second.id, -2000]])
    await call('setSettlementStatus', f.admin, { settlementId: second.id, status: 'pending' })
    expect((await second.get()).data().status).toBe('pending')
    expect((await first.get()).data().status).toBe('paid')
  })

  it('respeta el admin transferido y rechaza pagos de partidas sin cerrar', async () => {
    const f = await fixture()
    const ref = db.collection('settlements').doc()
    await ref.set({ sessionId: f.id, fromPlayerId: f.player, toPlayerId: f.other, amount: 4000, status: 'pending' })
    await expect(call('setSettlementStatus', f.admin, { settlementId: ref.id, status: 'paid' })).rejects.toMatchObject({ code: 'permission-denied' })
    await f.sessionRef.update({ adminId: f.player, status: 'closed' })
    await expect(call('setSettlementStatus', f.admin, { settlementId: ref.id, status: 'paid' })).rejects.toMatchObject({ code: 'permission-denied' })
    await call('setSettlementStatus', f.player, { settlementId: ref.id, status: 'paid' })
    expect(await events(f)).toHaveLength(1)
  })

  it('registra salida, corrección, pago anticipado y reactivación sin perder versiones', async () => {
    const f = await fixture()
    for (const playerId of [f.admin, f.player, f.other]) await call('createBuyin', f.admin, { sessionId: f.id, playerId, amount: 4000 })
    const { exitId } = await call('requestEarlyExit', f.player, { sessionId: f.id, cashoutAmount: 1000 })
    await call('resolveEarlyExit', f.admin, { exitId, decision: 'confirmed' })
    const corrected = await call('correctEarlyExit', f.admin, { exitId, cashoutAmount: 2000, reason: '  Recuento de fichas  ' })
    const payment = await call('recordAdvancePayment', f.player, { exitId: corrected.exitId, toPlayerId: f.admin })
    await call('resolveAdvancePayment', f.admin, { paymentId: payment.paymentId, decision: 'confirmed' })
    const moved = await call('correctAdvancePayment', f.admin, { paymentId: payment.paymentId, toPlayerId: f.other })
    await call('resolveAdvancePayment', f.other, { paymentId: moved.paymentId, decision: 'confirmed' })
    await call('reactivatePlayer', f.admin, { sessionId: f.id, playerId: f.player })
    const log = await events(f)
    expect(log).toHaveLength(11)
    expect(log.find((event) => event.type === 'exit_corrected').details).toMatchObject({ previousAmount: 1000, amount: 2000, reason: 'Recuento de fichas' })
    expect(log.find((event) => event.type === 'advance_corrected').details).toMatchObject({ fromName: 'Admin', toName: 'Otro' })
  })

  it('registra los montos de cada revisión y conserva los intentos de cierre cancelados', async () => {
    const f = await fixture()
    await call('createBuyin', f.admin, { sessionId: f.id, playerId: f.admin, amount: 4000 })
    await call('setSessionStage', f.admin, { sessionId: f.id, stage: 'cashout' })
    await call('replaceCashouts', f.admin, { sessionId: f.id, amounts: { [f.admin]: 2000, [f.player]: 2000, [f.other]: 0 } })
    await call('setSessionStage', f.admin, { sessionId: f.id, stage: 'active' })
    await call('setSessionStage', f.admin, { sessionId: f.id, stage: 'cashout' })
    await call('replaceCashouts', f.admin, { sessionId: f.id, amounts: { [f.admin]: 1000, [f.player]: 3000, [f.other]: 0 } })
    await call('finalizeSession', f.admin, { sessionId: f.id })
    const log = await events(f)
    expect(log.filter((event) => event.type === 'cashouts_saved')).toHaveLength(2)
    expect(log.find((event) => event.type === 'closing_cancelled').details.preservedCashouts).toBe(3)
    expect(log.find((event) => event.type === 'session_closed')).toMatchObject({ actorId: f.admin, details: { amount: 4000 } })
  })
})
