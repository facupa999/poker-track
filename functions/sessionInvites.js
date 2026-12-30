import { indexClosedSession } from './resultIndex.js'
import { totalPlayerResults } from './playerResults.js'
import { randomBytes } from 'node:crypto'
import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import { HttpsError } from 'firebase-functions/v2/https'
import { activityPlayer, recordActivity } from './activity.js'
import { currentAdminId, isSessionOpenForPlay } from './finance.js'
import { stableDocumentId } from './security.js'
import { insertAtRandomSeats, playerKey } from './sessionPlayers.js'

const INVITE_LIFETIME_MS = 8 * 60 * 60 * 1000

function inviteRef(db, token) {
  return db.collection('sessionInvites').doc(stableDocumentId('invite', token))
}

export async function createSessionInvite(db, actor, sessionId, guestId) {
  const token = randomBytes(24).toString('base64url')
  const sessionRef = db.collection('sessions').doc(sessionId)
  const expiresAt = Timestamp.fromMillis(Date.now() + INVITE_LIFETIME_MS)
  await db.runTransaction(async (transaction) => {
    const session = (await transaction.get(sessionRef)).data()
    if (!session || (currentAdminId(session) !== actor.uid && actor.token?.globalAdmin !== true)) {
      throw new HttpsError('permission-denied', 'Solo el admin puede generar enlaces de esta partida')
    }
    if (guestId == null && !isSessionOpenForPlay(session)) {
      throw new HttpsError('failed-precondition', 'La partida tiene que estar en juego para sumar jugadores')
    }
    if (guestId != null) {
      const seats = session.players.filter((player) => playerKey(player) === guestId)
      if (!seats.some((player) => !player.userId)) throw new HttpsError('invalid-argument', 'Elegí un invitado de esta partida')
      // Legacy guests with the same name share their movements.
      if (seats.length > 1) throw new HttpsError('failed-precondition', 'Hay más de un invitado con ese nombre y no se pueden separar sus movimientos')
    }
    transaction.create(inviteRef(db, token), {
      sessionId, guestId: guestId ?? null, expiresAt,
    })
  })
  return { token, expiresAt: expiresAt.toMillis() }
}

export async function redeemSessionInvite(db, player, token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{32}$/.test(token)) {
    throw new HttpsError('invalid-argument', 'El enlace de invitación no es válido')
  }
  const ref = inviteRef(db, token)
  return db.runTransaction(async (transaction) => {
    const invite = (await transaction.get(ref)).data()
    if (!invite || invite.expiresAt.toMillis() <= Date.now()) {
      throw new HttpsError('not-found', 'El enlace de invitación venció o ya no está disponible')
    }
    const sessionRef = db.collection('sessions').doc(invite.sessionId)
    const session = (await transaction.get(sessionRef)).data()
    if (!session) throw new HttpsError('not-found', 'La partida no existe')
    if (session.status === 'cancelled') throw new HttpsError('failed-precondition', 'La partida fue anulada')

    const joined = session.players.some((item) => item.userId === player.userId)
    if (invite.guestId != null) {
      if (invite.claimedBy === player.userId) return { sessionId: sessionRef.id }
      if (invite.claimedBy) throw new HttpsError('already-exists', 'Este asiento ya se vinculó a una cuenta')
      if (joined) throw new HttpsError('already-exists', 'Tu cuenta ya tiene un asiento en la partida')
      await claimGuestSeat(db, transaction, sessionRef, session, invite.guestId, player.userId)
      transaction.update(ref, { claimedBy: player.userId })
    } else if (!joined) {
      if (!isSessionOpenForPlay(session)) throw new HttpsError('failed-precondition', 'La partida ya no admite jugadores nuevos')
      if (session.players.length >= 50) throw new HttpsError('resource-exhausted', 'La partida ya tiene 50 jugadores')
      const players = insertAtRandomSeats(session.players, [{ ...player, state: 'active' }])
      updatePlayers(transaction, sessionRef, players)
      recordActivity(transaction, sessionRef, { ...session, players }, player.userId, 'player_added',
        activityPlayer({ players }, player.userId), player.userId)
    }
    return { sessionId: sessionRef.id }
  })
}

function updatePlayers(transaction, ref, players, extra = {}) {
  transaction.update(ref, {
    players, playerIds: players.filter((player) => player.userId).map((player) => player.userId),
    playerKeys: players.map(playerKey), ...extra,
  })
}

async function claimGuestSeat(db, transaction, sessionRef, session, guestId, userId) {
  const guest = session.players.find((player) => !player.userId && playerKey(player) === guestId)
  if (!guest) throw new HttpsError('failed-precondition', 'El asiento ya no está disponible')
  if (session.status === 'active' && !isSessionOpenForPlay(session)) {
    throw new HttpsError('failed-precondition', 'Esperá a que termine el cierre para vincular el asiento')
  }
  const collections = ['buyins', 'cashouts', 'earlyExits', 'advancePayments', 'settlements']
  const snapshots = await Promise.all(collections.map((name) =>
    transaction.get(db.collection(name).where('sessionId', '==', sessionRef.id))))
  const changes = snapshots.flatMap((snapshot) => snapshot.docs.flatMap((doc) => {
    const data = doc.data()
    const updates = Object.fromEntries(['playerId', 'fromPlayerId', 'toPlayerId']
      .filter((field) => data[field] === guestId).map((field) => [field, userId]))
    return Object.keys(updates).length ? [{ doc, updates, data }] : []
  }))
  const cashPayments = changes.filter(({ doc, data }) => doc.ref.parent.id === 'settlements' && data.method === 'cash')
  const receipts = await Promise.all(cashPayments.map(({ doc }) => transaction.get(db.collection('functionEvents')
    .doc(stableDocumentId('settlement-cash-receipt', doc.id)))))
  if (changes.length + receipts.length > 475) {
    throw new HttpsError('failed-precondition', 'Esta partida tiene demasiados movimientos para vincular el asiento')
  }
  for (const { doc, updates } of changes) transaction.update(doc.ref, updates)
  receipts.forEach((receipt, index) => {
    if (receipt.exists) transaction.update(receipt.ref, cashPayments[index].updates)
  })

  const players = session.players.map((player) => player === guest ? { ...player, userId } : player)
  const extra = {}
  if (Array.isArray(session.cashoutDraft)) {
    extra.cashoutDraft = session.cashoutDraft.map((item) => item.playerId === guestId ? { ...item, playerId: userId } : item)
  }
  if (session.playerResults && Object.hasOwn(session.playerResults, guestId)) {
    const { [guestId]: result, ...otherResults } = session.playerResults
    extra.playerResults = { ...otherResults, [userId]: result }
  }
  if (session.status === 'closed') {
    const totals = extra.playerResults?.[userId] || totalPlayerResults(
      ...snapshots.slice(0, 3).map((snapshot) => snapshot.docs.map((doc) => doc.data()))
    ).get(guestId)
    indexClosedSession(db, transaction, sessionRef.id, { ...session, playerIds: [userId], playerResults: { [userId]: totals } })
  }
  updatePlayers(transaction, sessionRef, players, extra)
  recordActivity(transaction, sessionRef, { ...session, players }, userId, 'guest_linked',
    activityPlayer({ players }, userId), guestId)
}
