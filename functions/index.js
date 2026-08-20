import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { onDocumentCreated, onDocumentUpdated, onDocumentWritten } from 'firebase-functions/v2/firestore'
import { getMessaging } from 'firebase-admin/messaging'
import { initializeApp } from 'firebase-admin/app'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import { INITIAL_BUYIN_AMOUNT } from './constants.js'
import { assignRandomSeats, insertAtRandomSeats, playerKey } from './sessionPlayers.js'

initializeApp()

const messaging = getMessaging()
const db = getFirestore()

function validatePlayer(player) {
  if (!player || typeof player !== 'object') {
    throw new HttpsError('invalid-argument', 'Hay un jugador inválido')
  }
  const displayName = typeof player.displayName === 'string' ? player.displayName.trim() : ''
  const userId = typeof player.userId === 'string' && player.userId ? player.userId : null
  const guestId = typeof player.playerId === 'string' && player.playerId.startsWith('guest-')
    ? player.playerId
    : null
  if (!displayName || displayName.length > 80 || (!userId && !guestId)) {
    throw new HttpsError('invalid-argument', 'Hay un jugador inválido')
  }
  return userId
    ? { userId, displayName }
    : { userId: null, playerId: guestId, displayName }
}

function uniquePlayers(players) {
  const seen = new Set()
  return players.filter((player) => {
    const key = playerKey(player)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function calculateTransfers(players, buyins, cashouts) {
  const totals = Object.fromEntries(players.map((player) => [playerKey(player), 0]))

  for (const buyin of buyins) {
    if (buyin.status === 'confirmed') totals[buyin.playerId] = (totals[buyin.playerId] || 0) + buyin.amount
  }
  for (const cashout of cashouts) {
    totals[cashout.playerId] = (totals[cashout.playerId] || 0) - cashout.amount
  }

  const debts = []
  const credits = []
  for (const player of players) {
    const net = -totals[playerKey(player)]
    if (net > 0) debts.push({ playerId: playerKey(player), displayName: player.displayName, net })
    if (net < 0) credits.push({ playerId: playerKey(player), displayName: player.displayName, net: -net })
  }
  debts.sort((a, b) => b.net - a.net)
  credits.sort((a, b) => b.net - a.net)

  const transfers = []
  let debtor = 0
  let creditor = 0
  while (debtor < debts.length && creditor < credits.length) {
    const amount = Math.min(debts[debtor].net, credits[creditor].net)
    transfers.push({
      from: debts[debtor].playerId,
      to: credits[creditor].playerId,
      amount,
    })
    debts[debtor].net -= amount
    credits[creditor].net -= amount
    if (debts[debtor].net === 0) debtor++
    if (credits[creditor].net === 0) creditor++
  }
  return transfers
}

async function notifyUser(userId, notification, data) {
  const user = (await db.collection('users').doc(userId).get()).data()
  if (!user?.fcmToken) return
  try {
    await messaging.send({ token: user.fcmToken, notification, data })
  } catch (error) {
    console.warn(`No se pudo enviar una notificación a ${userId}`, error)
  }
}

export const notifySessionInvite = onDocumentCreated('sessions/{sessionId}', async (event) => {
  const session = event.data.data()
  const recipients = (session.playerIds || []).filter((userId) => userId !== session.createdBy)
  await Promise.all(recipients.map((userId) => notifyUser(userId, {
    title: 'Te agregaron a una partida',
    body: `Partida: ${session.name || 'Partida sin nombre'}`,
  }, { sessionId: event.params.sessionId, type: 'session-invite' })))
})

export const notifyPlayersAdded = onDocumentUpdated('sessions/{sessionId}', async (event) => {
  const before = event.data.before.data()
  const after = event.data.after.data()
  const previousIds = new Set(before.playerIds || [])
  const recipients = (after.playerIds || []).filter((userId) => !previousIds.has(userId))
  await Promise.all(recipients.map((userId) => notifyUser(userId, {
    title: 'Te agregaron a una partida en curso',
    body: `Partida: ${after.name || 'Partida sin nombre'}`,
  }, { sessionId: event.params.sessionId, type: 'session-invite' })))
})

export const createSession = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Tenés que iniciar sesión')

  const name = typeof request.data?.name === 'string' ? request.data.name.trim() : ''
  const adminDisplayName = typeof request.data?.adminDisplayName === 'string'
    ? request.data.adminDisplayName.trim()
    : ''
  const requestedPlayers = Array.isArray(request.data?.players) ? request.data.players : []
  if (name.length > 100 || !adminDisplayName || adminDisplayName.length > 80) {
    throw new HttpsError('invalid-argument', 'Los datos de la partida no son válidos')
  }
  if (requestedPlayers.length > 49) {
    throw new HttpsError('invalid-argument', 'La partida admite hasta 50 jugadores')
  }

  const creator = { userId: request.auth.uid, displayName: adminDisplayName }
  const players = uniquePlayers([
    creator,
    ...requestedPlayers.map(validatePlayer).filter((player) => player.userId !== request.auth.uid),
  ])
  if (players.length < 2) {
    throw new HttpsError('invalid-argument', 'Seleccioná al menos otro jugador')
  }

  const seatedPlayers = assignRandomSeats(players)
  const playerIds = seatedPlayers.filter((player) => player.userId).map((player) => player.userId)
  const playerKeys = seatedPlayers.map(playerKey)
  const sessionRef = db.collection('sessions').doc()
  const batch = db.batch()
  batch.set(sessionRef, {
    name,
    createdAt: FieldValue.serverTimestamp(),
    closedAt: null,
    status: 'active',
    createdBy: request.auth.uid,
    adminDisplayName,
    players: seatedPlayers,
    playerIds,
    playerKeys,
    totalPot: INITIAL_BUYIN_AMOUNT * seatedPlayers.length,
  })

  for (const player of seatedPlayers) {
    batch.set(db.collection('buyins').doc(), {
      sessionId: sessionRef.id,
      playerId: playerKey(player),
      playerDisplayName: player.displayName,
      amount: INITIAL_BUYIN_AMOUNT,
      createdAt: FieldValue.serverTimestamp(),
      status: 'confirmed',
      confirmedAt: FieldValue.serverTimestamp(),
      addedBy: request.auth.uid,
      cancelReason: null,
    })
  }
  await batch.commit()
  return { sessionId: sessionRef.id }
})

export const addPlayersToSession = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Tenés que iniciar sesión')
  const sessionId = request.data?.sessionId
  const requestedPlayers = request.data?.players
  if (typeof sessionId !== 'string' || !sessionId || !Array.isArray(requestedPlayers) || requestedPlayers.length === 0) {
    throw new HttpsError('invalid-argument', 'Faltan jugadores para agregar')
  }
  if (requestedPlayers.length > 20) {
    throw new HttpsError('invalid-argument', 'Solo se pueden agregar hasta 20 jugadores por vez')
  }
  const incomingPlayers = uniquePlayers(requestedPlayers.map(validatePlayer))
  const sessionRef = db.collection('sessions').doc(sessionId)

  return db.runTransaction(async (transaction) => {
    const sessionSnap = await transaction.get(sessionRef)
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    if (session.createdBy !== request.auth.uid) {
      throw new HttpsError('permission-denied', 'Solo el admin puede agregar jugadores')
    }
    if (session.status !== 'active') {
      throw new HttpsError('failed-precondition', 'La partida ya fue cerrada')
    }

    const existingKeys = new Set((session.players || []).map(playerKey))
    const playersToAdd = incomingPlayers.filter((player) => !existingKeys.has(playerKey(player)))
    if (playersToAdd.length === 0) {
      throw new HttpsError('already-exists', 'Los jugadores seleccionados ya están en la partida')
    }
    if ((session.players || []).length + playersToAdd.length > 50) {
      throw new HttpsError('invalid-argument', 'La partida admite hasta 50 jugadores')
    }

    const players = insertAtRandomSeats(session.players || [], playersToAdd)
    transaction.update(sessionRef, {
      players,
      playerIds: players.filter((player) => player.userId).map((player) => player.userId),
      playerKeys: players.map(playerKey),
    })
    return {
      added: playersToAdd.map((player) => ({
        playerId: playerKey(player),
        seatNumber: players.find((seated) => playerKey(seated) === playerKey(player)).seatNumber,
      })),
    }
  })
})

export const notifyBuyinRequest = onDocumentCreated('buyins/{buyinId}', async (event) => {
  const buyin = event.data.data()
  if (buyin.status !== 'pending') return

  const sessionSnap = await db.collection('sessions').doc(buyin.sessionId).get()
  const session = sessionSnap.data()
  if (!session) return

  await notifyUser(session.createdBy, {
    title: `Compra pendiente en ${session.name || 'partida de poker'}`,
    body: `${buyin.playerDisplayName} solicitó $${buyin.amount.toLocaleString('es-AR')} ARS`,
  }, { sessionId: buyin.sessionId, buyinId: event.params.buyinId, type: 'buyin-request' })
})

export const notifyBuyinResolution = onDocumentUpdated('buyins/{buyinId}', async (event) => {
  const before = event.data.before.data()
  const after = event.data.after.data()
  if (before.status !== 'pending' || !['confirmed', 'rejected'].includes(after.status)) return

  const sessionSnap = await db.collection('sessions').doc(after.sessionId).get()
  const session = sessionSnap.data()
  if (!session || !session.playerIds?.includes(after.playerId)) return

  const accepted = after.status === 'confirmed'
  await notifyUser(after.playerId, {
    title: accepted ? 'Compra confirmada' : 'Compra rechazada',
    body: accepted
      ? `El admin confirmó tu compra de $${after.amount.toLocaleString('es-AR')} ARS`
      : `El admin rechazó tu compra de $${after.amount.toLocaleString('es-AR')} ARS`,
  }, { sessionId: after.sessionId, buyinId: event.params.buyinId, type: `buyin-${after.status}` })
})

export const syncTotalPot = onDocumentWritten('buyins/{buyinId}', async (event) => {
  const after = event.data.after.exists ? event.data.after.data() : null
  const before = event.data.before.exists ? event.data.before.data() : null
  const sessionId = after?.sessionId || before?.sessionId
  if (!sessionId) return

  const sessionRef = db.collection('sessions').doc(sessionId)
  const buyinsQuery = db.collection('buyins').where('sessionId', '==', sessionId)
  await db.runTransaction(async (transaction) => {
    const [sessionSnap, buyinsSnap] = await Promise.all([
      transaction.get(sessionRef),
      transaction.get(buyinsQuery),
    ])
    if (!sessionSnap.exists) return
    const totalPot = buyinsSnap.docs
      .map((doc) => doc.data())
      .filter((buyin) => buyin.status === 'confirmed')
      .reduce((sum, buyin) => sum + buyin.amount, 0)
    if (sessionSnap.data().totalPot !== totalPot) transaction.update(sessionRef, { totalPot })
  })
})

export const finalizeSession = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Tenés que iniciar sesión')
  const sessionId = request.data?.sessionId
  if (typeof sessionId !== 'string' || !sessionId) {
    throw new HttpsError('invalid-argument', 'Falta el identificador de sesión')
  }

  const sessionRef = db.collection('sessions').doc(sessionId)
  const buyinsQuery = db.collection('buyins').where('sessionId', '==', sessionId)
  const cashoutsQuery = db.collection('cashouts').where('sessionId', '==', sessionId)

  return db.runTransaction(async (transaction) => {
    const [sessionSnap, buyinsSnap, cashoutsSnap] = await Promise.all([
      transaction.get(sessionRef),
      transaction.get(buyinsQuery),
      transaction.get(cashoutsQuery),
    ])
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    if (session.createdBy !== request.auth.uid) {
      throw new HttpsError('permission-denied', 'Solo el admin puede cerrar la partida')
    }
    if (session.status !== 'active') {
      throw new HttpsError('failed-precondition', 'La partida ya fue cerrada')
    }

    const buyins = buyinsSnap.docs.map((item) => item.data())
    const cashouts = cashoutsSnap.docs.map((item) => item.data())
    if (buyins.some((buyin) => buyin.status === 'pending')) {
      throw new HttpsError('failed-precondition', 'Hay compras pendientes de confirmar')
    }

    const confirmedBuyins = buyins
      .filter((buyin) => buyin.status === 'confirmed')
      .reduce((sum, buyin) => sum + buyin.amount, 0)
    const totalCashouts = cashouts.reduce((sum, cashout) => sum + cashout.amount, 0)
    if (confirmedBuyins !== totalCashouts) {
      throw new HttpsError('failed-precondition', 'El total de cash-outs debe coincidir con el pozo confirmado')
    }

    const transfers = calculateTransfers(session.players, buyins, cashouts)
    for (const transfer of transfers) {
      transaction.set(db.collection('settlements').doc(), {
        sessionId,
        fromPlayerId: transfer.from,
        toPlayerId: transfer.to,
        amount: transfer.amount,
        status: 'pending',
        createdAt: FieldValue.serverTimestamp(),
      })
    }
    transaction.update(sessionRef, {
      status: 'closed',
      closedAt: FieldValue.serverTimestamp(),
      totalPot: confirmedBuyins,
    })

    return { transfers }
  })
})
