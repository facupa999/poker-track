import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { onDocumentCreated, onDocumentUpdated, onDocumentWritten } from 'firebase-functions/v2/firestore'
import { getMessaging } from 'firebase-admin/messaging'
import { getAuth } from 'firebase-admin/auth'
import { initializeApp } from 'firebase-admin/app'
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore'
import { logger } from 'firebase-functions'
import { INITIAL_BUYIN_AMOUNT } from './constants.js'
import {
  MAX_CANCEL_REASON_LENGTH,
  MAX_HOST_NAME_LENGTH,
  buyinRequestId,
  buyinRequestBlockReason,
  cashoutDocumentId,
  confirmedContribution,
  formatSessionName,
  isValidAmount,
  isActiveSessionStatus,
  normalizeCashoutAmounts,
  normalizeHostName,
} from './finance.js'
import { assignRandomSeats, insertAtRandomSeats, playerKey } from './sessionPlayers.js'
import {
  RATE_LIMITS,
  canonicalDisplayName,
  nextRateLimitState,
  parseRequestedPlayers,
  potContributionDelta,
  stableDocumentId,
} from './security.js'

initializeApp()

const messaging = getMessaging()
const db = getFirestore()
const firebaseAuth = getAuth()

const CALLABLE_OPTIONS = Object.freeze({
  enforceAppCheck: process.env.ENFORCE_APP_CHECK === 'true',
  maxInstances: 10,
  concurrency: 40,
  timeoutSeconds: 30,
  memory: '256MiB',
})

function validateSessionId(sessionId) {
  if (typeof sessionId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(sessionId)) {
    throw new HttpsError('invalid-argument', 'El identificador de la partida no es válido')
  }
  return sessionId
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

async function protectCallable(request, action) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Tenés que iniciar sesión')
  if (!request.app) logger.warn('callable_without_app_check', { action })

  const config = RATE_LIMITS[action]
  const rateRef = db.collection('rateLimits').doc(stableDocumentId(request.auth.uid, action))
  const now = Timestamp.now()
  const result = await db.runTransaction(async (transaction) => {
    const snap = await transaction.get(rateRef)
    const next = nextRateLimitState(snap.data(), now.toMillis(), config)
    if (next.allowed) {
      transaction.set(rateRef, {
        userId: request.auth.uid,
        action,
        count: next.count,
        windowStartedAt: Timestamp.fromMillis(next.windowStartedAtMs),
        updatedAt: now,
        expiresAt: Timestamp.fromMillis(now.toMillis() + config.windowMs * 2),
      })
    }
    return next
  })
  if (!result.allowed) {
    logger.warn('callable_rate_limited', { action })
    throw new HttpsError(
      'resource-exhausted',
      `Se alcanzó el límite de solicitudes. Reintentá en ${Math.ceil(result.retryAfterMs / 1000)} segundos.`
    )
  }
}

async function canonicalizePlayers(requestedPlayers, creatorUid) {
  let descriptors
  try {
    descriptors = parseRequestedPlayers(requestedPlayers)
  } catch (error) {
    throw new HttpsError('invalid-argument', error.message)
  }

  const registeredIds = [...new Set([
    creatorUid,
    ...descriptors.filter((player) => player.kind === 'registered').map((player) => player.userId),
  ])]
  const authResult = await firebaseAuth.getUsers(registeredIds.map((uid) => ({ uid })))
  if (authResult.notFound.length > 0) {
    throw new HttpsError('invalid-argument', 'Uno de los jugadores registrados ya no existe')
  }
  const authUsers = new Map(authResult.users.map((user) => [user.uid, user]))
  const profileSnaps = await db.getAll(...registeredIds.map((uid) => db.collection('publicProfiles').doc(uid)))
  const profiles = new Map(profileSnaps.filter((snap) => snap.exists).map((snap) => [snap.id, snap.data()]))
  const registeredPlayers = new Map(registeredIds.map((uid) => [uid, {
    userId: uid,
    displayName: canonicalDisplayName(profiles.get(uid), authUsers.get(uid)),
  }]))

  return uniquePlayers([
    registeredPlayers.get(creatorUid),
    ...descriptors
      .filter((player) => player.kind === 'registered' && player.userId !== creatorUid)
      .map((player) => registeredPlayers.get(player.userId)),
    ...descriptors.filter((player) => player.kind === 'guest').map((player) => player.player),
  ])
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
    transfers.push({ from: debts[debtor].playerId, to: credits[creditor].playerId, amount })
    debts[debtor].net -= amount
    credits[creditor].net -= amount
    if (debts[debtor].net === 0) debtor++
    if (credits[creditor].net === 0) creditor++
  }
  return transfers
}

async function notifyUser(userId, notification, data) {
  const userRef = db.collection('users').doc(userId)
  const [userSnap, devicesSnap] = await Promise.all([
    userRef.get(),
    userRef.collection('devices').limit(100).get(),
  ])
  const registrations = devicesSnap.docs
    .map((device) => ({ token: device.data().token, ref: device.ref }))
    .filter((device) => typeof device.token === 'string' && device.token)
  const legacyToken = userSnap.data()?.fcmToken
  if (typeof legacyToken === 'string' && legacyToken && !registrations.some((item) => item.token === legacyToken)) {
    registrations.push({ token: legacyToken, ref: null })
  }
  if (registrations.length === 0) return

  const response = await messaging.sendEachForMulticast({
    tokens: registrations.map((item) => item.token),
    data: { title: notification.title, body: notification.body, ...data },
  })
  const cleanup = []
  response.responses.forEach((result, index) => {
    const code = result.error?.code
    if (result.success || !['messaging/registration-token-not-registered', 'messaging/invalid-registration-token'].includes(code)) return
    const registration = registrations[index]
    cleanup.push(registration.ref
      ? registration.ref.delete()
      : userRef.update({ fcmToken: FieldValue.delete() }))
  })
  await Promise.all(cleanup)
}

export const notifySessionInvite = onDocumentCreated({
  document: 'sessions/{sessionId}',
  maxInstances: 5,
  memory: '256MiB',
}, async (event) => {
  const session = event.data.data()
  const recipients = (session.playerIds || []).filter((userId) => userId !== session.createdBy)
  await Promise.all(recipients.map((userId) => notifyUser(userId, {
    title: 'Te agregaron a una partida',
    body: session.location ? `${session.name} · ${session.location}` : session.name,
  }, { sessionId: event.params.sessionId, type: 'session-invite' })))
})

export const notifyPlayersAdded = onDocumentUpdated({
  document: 'sessions/{sessionId}',
  maxInstances: 5,
  memory: '256MiB',
}, async (event) => {
  const before = event.data.before.data()
  const after = event.data.after.data()
  const previousIds = new Set(before.playerIds || [])
  const recipients = (after.playerIds || []).filter((userId) => !previousIds.has(userId))
  await Promise.all(recipients.map((userId) => notifyUser(userId, {
    title: 'Te agregaron a una partida en curso',
    body: after.location ? `${after.name} · ${after.location}` : after.name,
  }, { sessionId: event.params.sessionId, type: 'session-invite' })))
})

export const createSession = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'createSession')
  const hostName = normalizeHostName(request.data?.hostName)
  const requestedPlayers = Array.isArray(request.data?.players) ? request.data.players : []
  if (hostName.length > MAX_HOST_NAME_LENGTH) {
    throw new HttpsError('invalid-argument', 'Los datos de la partida no son válidos')
  }
  if (requestedPlayers.length > 49) {
    throw new HttpsError('invalid-argument', 'La partida admite hasta 50 jugadores')
  }

  const players = await canonicalizePlayers(requestedPlayers, request.auth.uid)
  if (players.length < 2) {
    throw new HttpsError('invalid-argument', 'Seleccioná al menos otro jugador')
  }

  const startedAt = new Date()
  const seatedPlayers = assignRandomSeats(players)
  const playerIds = seatedPlayers.filter((player) => player.userId).map((player) => player.userId)
  const playerKeys = seatedPlayers.map(playerKey)
  const sessionRef = db.collection('sessions').doc()
  const batch = db.batch()
  batch.set(sessionRef, {
    name: formatSessionName(startedAt),
    location: hostName ? `Casa de ${hostName}` : '',
    createdAt: FieldValue.serverTimestamp(),
    closedAt: null,
    status: 'active',
    createdBy: request.auth.uid,
    adminDisplayName: players.find((player) => player.userId === request.auth.uid).displayName,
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
      isInitial: true,
    })
  }
  await batch.commit()
  return { sessionId: sessionRef.id }
})

export const addPlayersToSession = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'addPlayersToSession')
  const sessionId = validateSessionId(request.data?.sessionId)
  const requestedPlayers = request.data?.players
  if (!Array.isArray(requestedPlayers) || requestedPlayers.length === 0) {
    throw new HttpsError('invalid-argument', 'Faltan jugadores para agregar')
  }
  if (requestedPlayers.length > 20) {
    throw new HttpsError('invalid-argument', 'Solo se pueden agregar hasta 20 jugadores por vez')
  }
  const sessionRef = db.collection('sessions').doc(sessionId)
  const initialSessionSnap = await sessionRef.get()
  if (!initialSessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
  if (initialSessionSnap.data().createdBy !== request.auth.uid) {
    throw new HttpsError('permission-denied', 'Solo el admin puede agregar jugadores')
  }
  const canonicalPlayers = await canonicalizePlayers(requestedPlayers, request.auth.uid)
  const incomingPlayers = canonicalPlayers.filter((player) => player.userId !== request.auth.uid)
  return db.runTransaction(async (transaction) => {
    const sessionSnap = await transaction.get(sessionRef)
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    if (session.createdBy !== request.auth.uid) throw new HttpsError('permission-denied', 'Solo el admin puede agregar jugadores')
    if (!isActiveSessionStatus(session.status)) throw new HttpsError('failed-precondition', 'La partida ya fue cerrada')

    const existingKeys = new Set((session.players || []).map(playerKey))
    const playersToAdd = incomingPlayers.filter((player) => !existingKeys.has(playerKey(player)))
    if (playersToAdd.length === 0) throw new HttpsError('already-exists', 'Los jugadores seleccionados ya están en la partida')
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

export const createBuyin = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'createBuyin')
  const sessionId = validateSessionId(request.data?.sessionId)
  const amount = request.data?.amount
  if (!isValidAmount(amount)) {
    throw new HttpsError('invalid-argument', 'El monto debe ser un entero válido dentro del límite permitido')
  }
  const sessionRef = db.collection('sessions').doc(sessionId)
  const buyinRef = db.collection('buyins').doc()
  return db.runTransaction(async (transaction) => {
    const sessionSnap = await transaction.get(sessionRef)
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    if (!isActiveSessionStatus(session.status)) throw new HttpsError('failed-precondition', 'La partida ya fue cerrada')

    const requestedPlayerId = request.data?.playerId || request.auth.uid
    const player = (session.players || []).find((item) => playerKey(item) === requestedPlayerId)
    if (!player) throw new HttpsError('invalid-argument', 'El jugador no pertenece a la partida')
    const isAdmin = session.createdBy === request.auth.uid
    if (player.userId && player.userId !== request.auth.uid) {
      throw new HttpsError('permission-denied', 'Solo podés cargar tu propia compra')
    }
    if (!player.userId && !isAdmin) {
      throw new HttpsError('permission-denied', 'Solo el admin puede cargar compras de invitados')
    }

    const status = isAdmin || !player.userId ? 'confirmed' : 'pending'
    let requestRef = null
    if (status === 'pending') {
      requestRef = db.collection('buyinRequests').doc(buyinRequestId(sessionId, request.auth.uid))
      const requestSnap = await transaction.get(requestRef)
      const previous = requestSnap.data()
      const blockReason = buyinRequestBlockReason(previous)
      if (blockReason === 'pending') throw new HttpsError('already-exists', 'Ya tenés una compra pendiente de confirmación')
      if (blockReason === 'cooldown') {
        throw new HttpsError('resource-exhausted', 'Esperá unos segundos antes de volver a solicitar una compra')
      }
    }

    transaction.set(buyinRef, {
      sessionId,
      playerId: playerKey(player),
      playerDisplayName: player.displayName,
      amount,
      createdAt: FieldValue.serverTimestamp(),
      status,
      confirmedAt: status === 'confirmed' ? FieldValue.serverTimestamp() : null,
      addedBy: request.auth.uid,
      cancelReason: null,
      isInitial: false,
    })
    if (requestRef) {
      transaction.set(requestRef, {
        sessionId,
        playerId: request.auth.uid,
        buyinId: buyinRef.id,
        active: true,
        createdAt: Timestamp.now(),
        resolvedAt: null,
      })
    }
    return { buyinId: buyinRef.id, status }
  })
})

export const resolveBuyin = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'resolveBuyin')
  const buyinId = request.data?.buyinId
  const decision = request.data?.decision
  if (typeof buyinId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(buyinId)
      || !['confirmed', 'rejected'].includes(decision)) {
    throw new HttpsError('invalid-argument', 'La resolución de la compra no es válida')
  }
  const buyinRef = db.collection('buyins').doc(buyinId)
  return db.runTransaction(async (transaction) => {
    const buyinSnap = await transaction.get(buyinRef)
    if (!buyinSnap.exists) throw new HttpsError('not-found', 'La compra no existe')
    const buyin = buyinSnap.data()
    const sessionRef = db.collection('sessions').doc(validateSessionId(buyin.sessionId))
    const sessionSnap = await transaction.get(sessionRef)
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    if (session.createdBy !== request.auth.uid) throw new HttpsError('permission-denied', 'Solo el admin puede resolver compras')
    if (session.status !== 'active' || buyin.status !== 'pending') {
      throw new HttpsError('failed-precondition', 'La compra ya no está pendiente')
    }
    const requestRef = db.collection('buyinRequests').doc(buyinRequestId(buyin.sessionId, buyin.playerId))
    const requestSnap = await transaction.get(requestRef)
    transaction.update(buyinRef, {
      status: decision,
      confirmedAt: decision === 'confirmed' ? FieldValue.serverTimestamp() : null,
    })
    if (requestSnap.exists && requestSnap.data().buyinId === buyinId) {
      transaction.update(requestRef, { active: false, resolvedAt: FieldValue.serverTimestamp() })
    }
    return { status: decision }
  })
})

export const cancelBuyin = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'cancelBuyin')
  const buyinId = request.data?.buyinId
  const reason = typeof request.data?.reason === 'string' ? request.data.reason.trim() : ''
  if (typeof buyinId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(buyinId)
      || !reason || reason.length > MAX_CANCEL_REASON_LENGTH) {
    throw new HttpsError('invalid-argument', 'Ingresá un motivo válido para cancelar la compra')
  }
  const buyinRef = db.collection('buyins').doc(buyinId)
  return db.runTransaction(async (transaction) => {
    const buyinSnap = await transaction.get(buyinRef)
    if (!buyinSnap.exists) throw new HttpsError('not-found', 'La compra no existe')
    const buyin = buyinSnap.data()
    const sessionRef = db.collection('sessions').doc(validateSessionId(buyin.sessionId))
    const sessionSnap = await transaction.get(sessionRef)
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    if (session.createdBy !== request.auth.uid) throw new HttpsError('permission-denied', 'Solo el admin puede cancelar compras')
    if (session.status !== 'active' || buyin.status !== 'confirmed') {
      throw new HttpsError('failed-precondition', 'La compra ya no se puede cancelar')
    }
    transaction.update(buyinRef, { status: 'cancelled', cancelReason: reason })
    return { status: 'cancelled' }
  })
})

export const replaceCashouts = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'replaceCashouts')
  const sessionId = validateSessionId(request.data?.sessionId)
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
    if (session.createdBy !== request.auth.uid) throw new HttpsError('permission-denied', 'Solo el admin puede guardar cash-outs')
    if (session.status !== 'active') throw new HttpsError('failed-precondition', 'La partida ya fue cerrada')

    const normalized = normalizeCashoutAmounts(session.players || [], request.data?.amounts)
    if (!normalized) throw new HttpsError('invalid-argument', 'Los cash-outs contienen valores inválidos o jugadores desconocidos')
    const confirmedTotal = buyinsSnap.docs
      .map((item) => item.data())
      .reduce((sum, buyin) => sum + confirmedContribution(buyin), 0)
    const cashoutTotal = normalized.reduce((sum, cashout) => sum + cashout.amount, 0)
    if (confirmedTotal !== cashoutTotal) {
      throw new HttpsError('failed-precondition', 'El total de cash-outs debe coincidir con el pozo confirmado')
    }

    const targetIds = new Set(normalized
      .filter((cashout) => cashout.amount > 0)
      .map((cashout) => cashoutDocumentId(sessionId, cashout.playerId)))
    for (const cashout of cashoutsSnap.docs) {
      if (!targetIds.has(cashout.id)) transaction.delete(cashout.ref)
    }
    for (const cashout of normalized) {
      if (cashout.amount === 0) continue
      const cashoutRef = db.collection('cashouts').doc(cashoutDocumentId(sessionId, cashout.playerId))
      transaction.set(cashoutRef, {
        sessionId,
        playerId: cashout.playerId,
        amount: cashout.amount,
        createdAt: FieldValue.serverTimestamp(),
        addedBy: request.auth.uid,
      })
    }
    return { total: cashoutTotal }
  })
})

export const notifyBuyinRequest = onDocumentCreated({
  document: 'buyins/{buyinId}',
  maxInstances: 5,
  memory: '256MiB',
}, async (event) => {
  const buyin = event.data.data()
  if (buyin.status !== 'pending') return
  const session = (await db.collection('sessions').doc(buyin.sessionId).get()).data()
  if (!session) return
  await notifyUser(session.createdBy, {
    title: `Compra pendiente · ${session.name}`,
    body: `${buyin.playerDisplayName} solicitó $${buyin.amount.toLocaleString('es-AR')} ARS`,
  }, { sessionId: buyin.sessionId, buyinId: event.params.buyinId, type: 'buyin-request' })
})

export const notifyBuyinResolution = onDocumentUpdated({
  document: 'buyins/{buyinId}',
  maxInstances: 5,
  memory: '256MiB',
}, async (event) => {
  const before = event.data.before.data()
  const after = event.data.after.data()
  if (before.status !== 'pending' || !['confirmed', 'rejected'].includes(after.status)) return
  const session = (await db.collection('sessions').doc(after.sessionId).get()).data()
  if (!session || !session.playerIds?.includes(after.playerId)) return
  const accepted = after.status === 'confirmed'
  await notifyUser(after.playerId, {
    title: accepted ? 'Compra confirmada' : 'Compra rechazada',
    body: accepted
      ? `El admin confirmó tu compra de $${after.amount.toLocaleString('es-AR')} ARS`
      : `El admin rechazó tu compra de $${after.amount.toLocaleString('es-AR')} ARS`,
  }, { sessionId: after.sessionId, buyinId: event.params.buyinId, type: `buyin-${after.status}` })
})

export const syncTotalPot = onDocumentWritten({
  document: 'buyins/{buyinId}',
  maxInstances: 10,
  memory: '256MiB',
}, async (event) => {
  const after = event.data.after.exists ? event.data.after.data() : null
  const before = event.data.before.exists ? event.data.before.data() : null
  if (!before && after?.isInitial) return
  const delta = potContributionDelta(before, after, confirmedContribution)
  if (delta === 0) return
  const sessionId = after?.sessionId || before?.sessionId
  if (!sessionId) return

  const sessionRef = db.collection('sessions').doc(sessionId)
  const eventRef = db.collection('functionEvents').doc(stableDocumentId('syncTotalPot', event.id))
  await db.runTransaction(async (transaction) => {
    const [sessionSnap, eventSnap] = await Promise.all([
      transaction.get(sessionRef),
      transaction.get(eventRef),
    ])
    if (!sessionSnap.exists || eventSnap.exists) return
    const currentTotal = sessionSnap.data().totalPot
    const totalPot = currentTotal + delta
    if (!Number.isSafeInteger(currentTotal) || !Number.isSafeInteger(totalPot) || totalPot < 0) {
      logger.error('invalid_total_pot_delta', { sessionId, delta })
      return
    }
    transaction.update(sessionRef, { totalPot })
    transaction.create(eventRef, {
      type: 'syncTotalPot',
      sessionId,
      delta,
      processedAt: FieldValue.serverTimestamp(),
    })
  })
})

export const finalizeSession = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'finalizeSession')
  const sessionId = validateSessionId(request.data?.sessionId)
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
    if (session.createdBy !== request.auth.uid) throw new HttpsError('permission-denied', 'Solo el admin puede cerrar la partida')
    if (!isActiveSessionStatus(session.status)) throw new HttpsError('failed-precondition', 'La partida ya fue cerrada')

    const buyins = buyinsSnap.docs.map((item) => item.data())
    const cashouts = cashoutsSnap.docs.map((item) => item.data())
    if (buyins.some((buyin) => buyin.status === 'pending')) {
      throw new HttpsError('failed-precondition', 'Hay compras pendientes de confirmar')
    }
    const confirmedBuyins = buyins.reduce((sum, buyin) => sum + confirmedContribution(buyin), 0)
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
    })
    return { transfers }
  })
})
