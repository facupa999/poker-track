import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https'
import { onDocumentCreated, onDocumentUpdated, onDocumentWritten } from 'firebase-functions/v2/firestore'
import { getMessaging } from 'firebase-admin/messaging'
import { getAuth } from 'firebase-admin/auth'
import { initializeApp } from 'firebase-admin/app'
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore'
import { logger } from 'firebase-functions'
import { FINISHED_STATUSES, INITIAL_BUYIN_AMOUNT } from './constants.js'
import {
  MAX_CANCEL_REASON_LENGTH,
  MAX_HOST_NAME_LENGTH,
  MAX_TRANSACTION_AMOUNT,
  buildCashoutDraft,
  buyinRequestId,
  buyinRequestBlockReason,
  canCreateBuyinForPlayer,
  cashoutDocumentId,
  confirmedContribution,
  currentAdminId,
  formatSessionName,
  isCurrentExit,
  isValidAmount,
  closingMillis,
  isActiveSessionStatus,
  sessionStage,
  normalizeCashoutAmounts,
  normalizeHostName,
  playerState,
  shouldNotifyAdminAddedBuyin,
} from './finance.js'
import { assignRandomSeats, hasOnlyInitialEntry, insertAtRandomSeats, playerKey } from './sessionPlayers.js'
import {
  RATE_LIMITS,
  canonicalDisplayName,
  nextRateLimitState,
  parseRequestedPlayers,
  potContributionDelta,
  stableDocumentId,
} from './security.js'
import { calculateTransfers, settlementValidationError, transferBalances, transfersForBalances } from './settlement.js'
import { recordActivity, activityPlayer, actorName, canUpdateSettlement } from './activity.js'
import { indexClosedSession, removeClosedSession, prepareResultIndex } from './resultIndex.js'
import { summarizeSessionPlayers } from './playerResults.js'
import { createSessionInvite, redeemSessionInvite } from './sessionInvites.js'
import { readSettlementAlias, saveSettlementAlias } from './settlementAliases.js'
import { createMcpHandler } from './mcp.js'
import { manageAccess } from './mcpAccess.js'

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

function isValidDocumentId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value)
}

function requestReceipt(action, actorId, requestId, data) {
  if (requestId == null) return null
  if (!isValidDocumentId(requestId)) throw new HttpsError('invalid-argument', 'La clave de reintento no es válida')
  return {
    ref: db.collection('functionEvents').doc(stableDocumentId('request', action, actorId, requestId)),
    signature: stableDocumentId(action, JSON.stringify(data)),
  }
}

function receiptResult(snapshot, receipt) {
  if (!snapshot?.exists) return null
  const data = snapshot.data()
  if (data.signature !== receipt.signature) {
    throw new HttpsError('invalid-argument', 'Esa clave corresponde a otra operación')
  }
  return data.result
}

function saveRequestReceipt(transaction, receipt, result) {
  if (receipt) transaction.create(receipt.ref, {
    signature: receipt.signature, result, processedAt: FieldValue.serverTimestamp(),
  })
}

function sessionPlayer(session, playerId) {
  return (session.players || []).find((player) => playerKey(player) === playerId)
}

function updateSessionPlayer(players, playerId, updates) {
  return (players || []).map((player) => playerKey(player) === playerId ? { ...player, ...updates } : player)
}

function canManageSession(session, actor) {
  return actor.token?.globalAdmin === true || currentAdminId(session) === actor.uid
}

function assertCurrentAdmin(session, actor, message = 'Solo el admin puede realizar esta acción') {
  if (!canManageSession(session, actor)) throw new HttpsError('permission-denied', message)
}

function assertSessionActive(session) {
  if (session.status === 'cancelled') throw new HttpsError('failed-precondition', 'La partida fue anulada')
  if (!isActiveSessionStatus(session.status)) throw new HttpsError('failed-precondition', 'La partida ya fue cerrada')
}

function assertSessionOpenForPlay(session) {
  assertSessionActive(session)
  if (sessionStage(session) !== 'active') {
    throw new HttpsError('failed-precondition', 'La partida está en proceso de cierre')
  }
}

function activeExitCashoutTotal(exits, ignoredExitId = '') {
  return exits.reduce((total, exit) => total + (
    isCurrentExit(exit) && exit.id !== ignoredExitId ? exit.cashoutAmount : 0
  ), 0)
}

function exitOutcome(result) {
  return result > 0 ? 'won' : result < 0 ? 'lost' : 'even'
}

function correctionReason(value) {
  if (value == null) return ''
  if (typeof value !== 'string' || value.trim().length > MAX_CANCEL_REASON_LENGTH) {
    throw new HttpsError('invalid-argument', 'El motivo de la corrección no es válido')
  }
  return value.trim()
}

async function protectCallable(request, action) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Tenés que iniciar sesión')
  if (!request.app) logger.warn('callable_without_app_check', { action })
  await limitRequests(request.auth.uid, action)
}

async function limitRequests(userId, action) {
  const config = RATE_LIMITS[action]
  const rateRef = db.collection('rateLimits').doc(stableDocumentId(userId, action))
  const now = Timestamp.now()
  const result = await db.runTransaction(async (transaction) => {
    const snap = await transaction.get(rateRef)
    const next = nextRateLimitState(snap.data(), now.toMillis(), config)
    if (next.allowed) {
      transaction.set(rateRef, {
        userId,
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
    ...(creatorUid ? [creatorUid] : []),
    ...descriptors.filter((player) => player.kind === 'registered').map((player) => player.userId),
  ])]
  const authResult = registeredIds.length
    ? await firebaseAuth.getUsers(registeredIds.map((uid) => ({ uid })))
    : { users: [], notFound: [] }
  if (authResult.notFound.length > 0) {
    throw new HttpsError('invalid-argument', 'Uno de los jugadores registrados ya no existe')
  }
  const authUsers = new Map(authResult.users.map((user) => [user.uid, user]))
  const profileSnaps = registeredIds.length
    ? await db.getAll(...registeredIds.map((uid) => db.collection('publicProfiles').doc(uid)))
    : []
  const profiles = new Map(profileSnaps.filter((snap) => snap.exists).map((snap) => [snap.id, snap.data()]))
  const registeredPlayers = new Map(registeredIds.map((uid) => [uid, {
    userId: uid,
    displayName: canonicalDisplayName(profiles.get(uid), authUsers.get(uid)),
  }]))

  return uniquePlayers([
    ...(creatorUid ? [registeredPlayers.get(creatorUid)] : []),
    ...descriptors
      .filter((player) => player.kind === 'registered' && player.userId !== creatorUid)
      .map((player) => registeredPlayers.get(player.userId)),
    ...descriptors.filter((player) => player.kind === 'guest').map((player) => player.player),
  ])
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
  const groupName = typeof request.data?.groupName === 'string' ? request.data.groupName.trim().replace(/\s+/g, ' ') : ''
  if (groupName.length > 60) throw new HttpsError('invalid-argument', 'El nombre de la mesa admite hasta 60 caracteres')
  const groupId = groupName ? stableDocumentId('group', request.auth.uid, groupName.toLocaleLowerCase('es-AR')) : ''
  const groupRef = groupId ? db.collection('groups').doc(groupId) : null
  const receipt = requestReceipt('createSession', request.auth.uid, request.data?.requestId, { hostName, requestedPlayers, groupName })
  if (hostName.length > MAX_HOST_NAME_LENGTH) {
    throw new HttpsError('invalid-argument', 'Los datos de la partida no son válidos')
  }
  if (requestedPlayers.length > 49) {
    throw new HttpsError('invalid-argument', 'La partida admite hasta 50 jugadores')
  }

  const previous = receipt && receiptResult(await receipt.ref.get(), receipt)
  if (previous) return previous

  const players = await canonicalizePlayers(requestedPlayers, request.auth.uid)
  if (players.length < 2) {
    throw new HttpsError('invalid-argument', 'Seleccioná al menos otro jugador')
  }

  const startedAt = new Date()
  const seatedPlayers = assignRandomSeats(players)
  const playerIds = seatedPlayers.filter((player) => player.userId).map((player) => player.userId)
  const playerKeys = seatedPlayers.map(playerKey)
  const sessionRef = db.collection('sessions').doc()
  const result = { sessionId: sessionRef.id }
  let created = false
  const response = await db.runTransaction(async (transaction) => {
    const replay = receipt && receiptResult(await transaction.get(receipt.ref), receipt)
    if (replay) {
      created = false
      return replay
    }
    const group = groupRef ? (await transaction.get(groupRef)).data() : null
    if (groupRef && !group) transaction.create(groupRef, {
      ownerId: request.auth.uid, name: groupName, createdAt: FieldValue.serverTimestamp(),
    })
    transaction.create(sessionRef, {
      name: formatSessionName(startedAt),
      location: hostName ? `Casa de ${hostName}` : '',
      createdAt: FieldValue.serverTimestamp(),
      closedAt: null,
      status: 'active',
      stage: 'active',
      createdBy: request.auth.uid,
      adminId: request.auth.uid,
      adminDisplayName: players.find((player) => player.userId === request.auth.uid).displayName,
      players: seatedPlayers,
      playerIds,
      playerKeys,
      ...(groupRef ? { groupId, groupName: group?.name || groupName } : {}),
      totalPot: INITIAL_BUYIN_AMOUNT * seatedPlayers.length,
    })
    recordActivity(transaction, sessionRef, { players: seatedPlayers }, request.auth.uid, 'session_created', { players: seatedPlayers.length })
    for (const player of seatedPlayers) {
      const initialBuyinRef = db.collection('buyins').doc()
      transaction.create(initialBuyinRef, {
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
      recordActivity(transaction, sessionRef, { players: seatedPlayers }, request.auth.uid, 'buyin_created', {
        ...activityPlayer({ players: seatedPlayers }, playerKey(player)), amount: INITIAL_BUYIN_AMOUNT, status: 'confirmed', initial: true,
      }, initialBuyinRef.id)
    }
    saveRequestReceipt(transaction, receipt, result)
    created = true
    return result
  })
  const preparationMs = request.data?.preparationMs
  if (created && Number.isSafeInteger(preparationMs) && preparationMs >= 0 && preparationMs <= 60 * 60 * 1000) {
    logger.info('session_preparation_completed', { preparationMs })
  }
  return response
})

export const createInviteLink = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'createInviteLink')
  const sessionId = validateSessionId(request.data?.sessionId)
  const guestId = request.data?.guestId
  // The earliest guests have no ID: their key is their display name.
  if (guestId != null && (typeof guestId !== 'string' || !guestId.trim() || guestId.length > 200)) throw new HttpsError('invalid-argument', 'El asiento no es válido')
  return createSessionInvite(db, request.auth, sessionId, guestId)
})

export const joinFromInvite = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'joinFromInvite')
  const [player] = await canonicalizePlayers([], request.auth.uid)
  return redeemSessionInvite(db, player, request.data?.token)
})

export const preparePlayerResults = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'preparePlayerResults')
  return prepareResultIndex(db, request.auth.uid)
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
  const receipt = requestReceipt('addPlayersToSession', request.auth.uid, request.data?.requestId, { sessionId, requestedPlayers })
  const initialSessionSnap = await sessionRef.get()
  if (!initialSessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
  assertCurrentAdmin(initialSessionSnap.data(), request.auth, 'Solo el admin puede agregar jugadores')
  const previous = receipt && receiptResult(await receipt.ref.get(), receipt)
  if (previous) return previous
  const incomingPlayers = await canonicalizePlayers(requestedPlayers)
  return db.runTransaction(async (transaction) => {
    const sessionSnap = await transaction.get(sessionRef)
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    assertCurrentAdmin(session, request.auth, 'Solo el admin puede agregar jugadores')
    const replay = receipt && receiptResult(await transaction.get(receipt.ref), receipt)
    if (replay) return replay
    assertSessionOpenForPlay(session)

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
    for (const player of playersToAdd) recordActivity(transaction, sessionRef, session, request.auth.uid, 'player_added', activityPlayer({ players }, playerKey(player)), playerKey(player))
    const result = {
      added: playersToAdd.map((player) => ({
        playerId: playerKey(player),
        seatNumber: players.find((seated) => playerKey(seated) === playerKey(player)).seatNumber,
      })),
    }
    saveRequestReceipt(transaction, receipt, result)
    return result
  })
})

export const removePlayer = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'removePlayer')
  const sessionId = validateSessionId(request.data?.sessionId)
  const playerId = request.data?.playerId
  if (typeof playerId !== 'string' || !playerId || playerId.length > 200) {
    throw new HttpsError('invalid-argument', 'El jugador no es válido')
  }
  const sessionRef = db.collection('sessions').doc(sessionId)
  const movementQueries = ['buyins', 'earlyExits', 'advancePayments']
    .map((name) => db.collection(name).where('sessionId', '==', sessionId))
  return db.runTransaction(async (transaction) => {
    const [sessionSnap, buyinsSnap, exitsSnap, paymentsSnap] = await Promise.all([
      transaction.get(sessionRef),
      ...movementQueries.map((query) => transaction.get(query)),
    ])
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    assertCurrentAdmin(session, request.auth, 'Solo el admin puede quitar jugadores')
    assertSessionOpenForPlay(session)
    const players = session.players.filter((player) => playerKey(player) !== playerId)
    if (players.length === session.players.length) throw new HttpsError('not-found', 'El jugador ya no está en la mesa')
    // Legacy guests with the same name share their movements.
    if (session.players.length - players.length > 1) {
      throw new HttpsError('failed-precondition', 'Hay más de un jugador con ese nombre y no se pueden separar sus movimientos')
    }
    if (playerId === currentAdminId(session)) {
      throw new HttpsError('failed-precondition', 'Transferí el rol de admin antes de salir de la mesa')
    }
    if (players.length < 2) throw new HttpsError('failed-precondition', 'La partida necesita al menos dos jugadores')
    const [buyins, exits, payments] = [buyinsSnap, exitsSnap, paymentsSnap].map((snapshot) => snapshot.docs.map((doc) => doc.data()))
    if (!hasOnlyInitialEntry(playerId, buyins, exits, payments)) {
      throw new HttpsError('failed-precondition', 'El jugador ya tiene movimientos. Registrá una salida anticipada')
    }

    const reason = 'No participó de la partida'
    for (const doc of buyinsSnap.docs) {
      const buyin = doc.data()
      if (buyin.playerId !== playerId || buyin.status !== 'confirmed') continue
      transaction.update(doc.ref, {
        status: 'cancelled', cancelReason: reason, cancellationRequest: FieldValue.delete(),
        cancelledAt: FieldValue.serverTimestamp(), cancelledBy: request.auth.uid,
      })
      recordActivity(transaction, sessionRef, session, request.auth.uid, 'buyin_cancelled',
        { ...activityPlayer(session, playerId), amount: buyin.amount, reason }, doc.id)
    }
    transaction.update(sessionRef, {
      players,
      playerIds: players.filter((player) => player.userId).map((player) => player.userId),
      playerKeys: players.map(playerKey),
      ...(session.cashoutDraft ? { cashoutDraft: session.cashoutDraft.filter((item) => item.playerId !== playerId) } : {}),
    })
    recordActivity(transaction, sessionRef, session, request.auth.uid, 'player_removed', activityPlayer(session, playerId), playerId)
    return { playerId }
  })
})

// The records stay in the database, but the game leaves the lists, the history and the results.
export const cancelSession = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'cancelSession')
  const sessionId = validateSessionId(request.data?.sessionId)
  const sessionRef = db.collection('sessions').doc(sessionId)
  const accountQueries = ['earlyExits', 'advancePayments']
    .map((name) => db.collection(name).where('sessionId', '==', sessionId))
  return db.runTransaction(async (transaction) => {
    const [sessionSnap, ...accountSnaps] = await Promise.all([
      transaction.get(sessionRef),
      ...accountQueries.map((query) => transaction.get(query)),
    ])
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    assertCurrentAdmin(session, request.auth, 'Solo el admin puede anular la partida')
    if (session.status === 'cancelled') return { status: 'cancelled' }
    assertSessionOpenForPlay(session)
    if (accountSnaps.some((snapshot) => snapshot.docs.some((doc) => ['pending', 'confirmed'].includes(doc.data().status)))) {
      throw new HttpsError('failed-precondition', 'La partida ya tiene salidas o pagos registrados. Cerrala para no perder esas cuentas')
    }
    transaction.update(sessionRef, {
      status: 'cancelled',
      cancelledAt: FieldValue.serverTimestamp(),
      cancelledBy: request.auth.uid,
    })
    recordActivity(transaction, sessionRef, session, request.auth.uid, 'session_cancelled')
    return { status: 'cancelled' }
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
  const requestedPlayerId = request.data?.playerId || request.auth.uid
  const receipt = requestReceipt('createBuyin', request.auth.uid, request.data?.requestId, { sessionId, requestedPlayerId, amount })
  return db.runTransaction(async (transaction) => {
    const replay = receipt && receiptResult(await transaction.get(receipt.ref), receipt)
    if (replay) return replay
    const sessionSnap = await transaction.get(sessionRef)
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    assertSessionOpenForPlay(session)

    const player = (session.players || []).find((item) => playerKey(item) === requestedPlayerId)
    if (!player) throw new HttpsError('invalid-argument', 'El jugador no pertenece a la partida')
    if (playerState(player) !== 'active') {
      throw new HttpsError('failed-precondition', 'El jugador no está activo en la partida')
    }
    const canCreateForPlayer = request.auth.token?.globalAdmin === true
      || canCreateBuyinForPlayer(player, request.auth.uid, currentAdminId(session))
    if (!canCreateForPlayer && player.userId) {
      throw new HttpsError('permission-denied', 'Solo podés cargar tu propia compra')
    }
    if (!canCreateForPlayer && !player.userId) {
      throw new HttpsError('permission-denied', 'Solo el admin puede cargar compras de invitados')
    }

    const status = 'confirmed'
    if (player.userId) {
      const previous = await transaction.get(db.collection('buyinRequests').doc(buyinRequestId(sessionId, player.userId)))
      if (buyinRequestBlockReason(previous.data()) === 'pending') {
        throw new HttpsError('already-exists', 'Este jugador ya tiene una compra pendiente de confirmación')
      }
    }

    transaction.set(buyinRef, {
      sessionId,
      playerId: playerKey(player),
      playerDisplayName: player.displayName,
      amount,
      createdAt: FieldValue.serverTimestamp(),
      status,
      confirmedAt: FieldValue.serverTimestamp(),
      addedBy: request.auth.uid,
      cancelReason: null,
      isInitial: false,
    })
    recordActivity(transaction, sessionRef, session, request.auth.uid, 'buyin_created', { ...activityPlayer(session, playerKey(player)), amount, status }, buyinRef.id)
    const result = { buyinId: buyinRef.id, status }
    saveRequestReceipt(transaction, receipt, result)
    return result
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
    assertCurrentAdmin(session, request.auth, 'Solo el admin puede resolver compras')
    if (!isActiveSessionStatus(session.status) || sessionStage(session) !== 'active' || buyin.status !== 'pending') {
      throw new HttpsError('failed-precondition', 'La compra ya no está pendiente')
    }
    const requestRef = db.collection('buyinRequests').doc(buyinRequestId(buyin.sessionId, buyin.playerId))
    const requestSnap = await transaction.get(requestRef)
    transaction.update(buyinRef, {
      status: decision,
      confirmedAt: decision === 'confirmed' ? FieldValue.serverTimestamp() : null,
      resolvedAt: FieldValue.serverTimestamp(),
      resolvedBy: request.auth.uid,
    })
    if (requestSnap.exists && requestSnap.data().buyinId === buyinId) {
      transaction.update(requestRef, { active: false, resolvedAt: FieldValue.serverTimestamp() })
    }
    recordActivity(transaction, sessionRef, session, request.auth.uid, `buyin_${decision}`, { ...activityPlayer(session, buyin.playerId), amount: buyin.amount }, buyinId)
    return { status: decision }
  })
})

export const cancelBuyin = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'cancelBuyin')
  const buyinId = request.data?.buyinId
  const { decision } = request.data || {}
  const reason = typeof request.data?.reason === 'string' ? request.data.reason.trim() : ''
  if (!isValidDocumentId(buyinId) || (decision === undefined
    ? !reason || reason.length > MAX_CANCEL_REASON_LENGTH
    : !['approve', 'reject'].includes(decision))) {
    throw new HttpsError('invalid-argument', 'La solicitud de cancelación no es válida')
  }
  const buyinRef = db.collection('buyins').doc(buyinId)
  return db.runTransaction(async (transaction) => {
    const buyinSnap = await transaction.get(buyinRef)
    if (!buyinSnap.exists) throw new HttpsError('not-found', 'La compra no existe')
    const buyin = buyinSnap.data()
    const sessionRef = db.collection('sessions').doc(validateSessionId(buyin.sessionId))
    const exitsQuery = db.collection('earlyExits').where('sessionId', '==', buyin.sessionId)
    const [sessionSnap, exitsSnap] = await Promise.all([
      transaction.get(sessionRef),
      transaction.get(exitsQuery),
    ])
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    const isAdmin = canManageSession(session, request.auth)
    const owner = sessionPlayer(session, buyin.playerId)
    if (!isAdmin && (decision !== undefined || owner?.userId !== request.auth.uid)) {
      throw new HttpsError('permission-denied', 'Solo podés solicitar la cancelación de tu propia compra')
    }
    if (!isActiveSessionStatus(session.status) || sessionStage(session) !== 'active' || buyin.status !== 'confirmed') {
      throw new HttpsError('failed-precondition', 'La compra ya no se puede cancelar')
    }
    if (!owner || playerState(owner) !== 'active') {
      throw new HttpsError('failed-precondition', 'No se puede cancelar una compra durante o después de una salida')
    }
    const includedInExit = exitsSnap.docs.some((doc) => {
      const exit = doc.data()
      return ['confirmed', 'superseded'].includes(exit.status) && (exit.includedBuyinIds || []).includes(buyinId)
    })
    if (includedInExit) {
      throw new HttpsError('failed-precondition', 'No se puede cancelar una compra incluida en una salida')
    }
    if (decision && !buyin.cancellationRequest) {
      throw new HttpsError('failed-precondition', 'La solicitud ya fue resuelta')
    }
    if (!isAdmin) {
      if (buyin.cancellationRequest) {
        throw new HttpsError('already-exists', 'Ya solicitaste cancelar esta compra')
      }
      transaction.update(buyinRef, { cancellationRequest: { reason, requestedBy: request.auth.uid } })
      return { status: 'pending' }
    }
    if (decision === 'reject') {
      transaction.update(buyinRef, { cancellationRequest: FieldValue.delete() })
      return { status: 'confirmed' }
    }
    const cancelReason = decision === 'approve' ? buyin.cancellationRequest.reason : reason
    transaction.update(buyinRef, {
      status: 'cancelled', cancelReason, cancellationRequest: FieldValue.delete(),
      cancelledAt: FieldValue.serverTimestamp(), cancelledBy: request.auth.uid,
    })
    recordActivity(transaction, sessionRef, session, request.auth.uid, 'buyin_cancelled', { ...activityPlayer(session, buyin.playerId), amount: buyin.amount, reason: cancelReason }, buyinId)
    return { status: 'cancelled' }
  })
})

export const transferSessionAdmin = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'transferSessionAdmin')
  const sessionId = validateSessionId(request.data?.sessionId)
  const newAdminId = request.data?.newAdminId
  if (typeof newAdminId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(newAdminId)) {
    throw new HttpsError('invalid-argument', 'El nuevo admin no es válido')
  }
  const sessionRef = db.collection('sessions').doc(sessionId)
  const result = await db.runTransaction(async (transaction) => {
    const sessionSnap = await transaction.get(sessionRef)
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    assertCurrentAdmin(session, request.auth, 'Solo el admin actual puede transferir el rol')
    assertSessionOpenForPlay(session)
    if (newAdminId === currentAdminId(session)) throw new HttpsError('already-exists', 'Ese jugador ya es admin')
    const player = sessionPlayer(session, newAdminId)
    if (!player?.userId || playerState(player) !== 'active') {
      throw new HttpsError('invalid-argument', 'El nuevo admin debe ser un jugador registrado y activo')
    }
    transaction.update(sessionRef, {
      adminId: newAdminId,
      adminDisplayName: player.displayName,
      adminChangedAt: FieldValue.serverTimestamp(),
      adminChangedBy: request.auth.uid,
    })
    recordActivity(transaction, sessionRef, session, request.auth.uid, 'admin_changed', activityPlayer(session, newAdminId))
    return { adminId: newAdminId, adminDisplayName: player.displayName, sessionName: session.name }
  })
  try {
    await notifyUser(newAdminId, {
      title: 'Ahora sos admin de la partida',
      body: result.sessionName || 'Se te transfirió la administración de una partida',
    }, { sessionId, type: 'admin-transferred' })
  } catch (error) {
    logger.error('admin_transfer_notification_failed', { sessionId, error })
  }
  return { adminId: result.adminId, adminDisplayName: result.adminDisplayName }
})

export const requestEarlyExit = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'requestEarlyExit')
  const sessionId = validateSessionId(request.data?.sessionId)
  const requestedPlayerId = request.data?.playerId || request.auth.uid
  const cashoutAmount = request.data?.cashoutAmount
  if (typeof requestedPlayerId !== 'string' || !isValidAmount(cashoutAmount, { allowZero: true })) {
    throw new HttpsError('invalid-argument', 'Los datos de la salida no son válidos')
  }
  const sessionRef = db.collection('sessions').doc(sessionId)
  const exitRef = db.collection('earlyExits').doc()
  const buyinsQuery = db.collection('buyins').where('sessionId', '==', sessionId)
  const exitsQuery = db.collection('earlyExits').where('sessionId', '==', sessionId)
  return db.runTransaction(async (transaction) => {
    const [sessionSnap, buyinsSnap, exitsSnap] = await Promise.all([
      transaction.get(sessionRef),
      transaction.get(buyinsQuery),
      transaction.get(exitsQuery),
    ])
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    assertSessionOpenForPlay(session)
    const player = sessionPlayer(session, requestedPlayerId)
    if (!player || playerState(player) !== 'active') throw new HttpsError('failed-precondition', 'El jugador no está activo')
    const isAdmin = canManageSession(session, request.auth)
    if (player.userId ? player.userId !== request.auth.uid : !isAdmin) {
      throw new HttpsError('permission-denied', 'Solo el jugador puede solicitar su salida; el admin gestiona invitados')
    }
    if (requestedPlayerId === currentAdminId(session)) {
      throw new HttpsError('failed-precondition', 'Transferí el rol de admin antes de retirarte')
    }
    const buyins = buyinsSnap.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
    if (buyins.some((buyin) => buyin.playerId === requestedPlayerId && (buyin.status === 'pending' || buyin.cancellationRequest))) {
      throw new HttpsError('failed-precondition', 'Resolvé las compras o cancelaciones pendientes antes de solicitar la salida')
    }
    const usedBuyinIds = new Set(exitsSnap.docs
      .map((doc) => doc.data())
      .filter((exit) => ['confirmed', 'superseded'].includes(exit.status))
      .flatMap((exit) => exit.includedBuyinIds || []))
    const includedBuyins = buyins.filter((buyin) =>
      buyin.playerId === requestedPlayerId && buyin.status === 'confirmed' && !usedBuyinIds.has(buyin.id))
    const buyinAmount = includedBuyins.reduce((sum, buyin) => sum + buyin.amount, 0)
    const allConfirmedBuyins = buyins.reduce((sum, buyin) => sum + confirmedContribution(buyin), 0)
    const exits = exitsSnap.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
    if (activeExitCashoutTotal(exits) + cashoutAmount > allConfirmedBuyins) {
      throw new HttpsError('failed-precondition', 'Las fichas retiradas superan el pozo confirmado')
    }
    const result = cashoutAmount - buyinAmount
    transaction.create(exitRef, {
      sessionId,
      rootExitId: exitRef.id,
      playerId: requestedPlayerId,
      playerDisplayName: player.displayName,
      cashoutAmount,
      buyinAmount,
      includedBuyinIds: includedBuyins.map((buyin) => buyin.id),
      result,
      outcome: exitOutcome(result),
      status: 'pending',
      createdAt: FieldValue.serverTimestamp(),
      createdBy: request.auth.uid,
      confirmedAt: null,
      confirmedBy: null,
    })
    transaction.update(sessionRef, {
      players: updateSessionPlayer(session.players, requestedPlayerId, {
        state: 'exit_pending',
        pendingExitId: exitRef.id,
      }),
    })
    recordActivity(transaction, sessionRef, session, request.auth.uid, 'exit_created', { ...activityPlayer(session, requestedPlayerId), amount: cashoutAmount, result }, exitRef.id)
    return { exitId: exitRef.id, result, outcome: exitOutcome(result) }
  })
})

export const resolveEarlyExit = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'resolveEarlyExit')
  const exitId = request.data?.exitId
  const decision = request.data?.decision
  if (!isValidDocumentId(exitId) || !['confirmed', 'rejected'].includes(decision)) {
    throw new HttpsError('invalid-argument', 'La resolución de la salida no es válida')
  }
  const exitRef = db.collection('earlyExits').doc(exitId)
  return db.runTransaction(async (transaction) => {
    const exitSnap = await transaction.get(exitRef)
    if (!exitSnap.exists) throw new HttpsError('not-found', 'La salida no existe')
    const exit = exitSnap.data()
    const sessionRef = db.collection('sessions').doc(validateSessionId(exit.sessionId))
    const exitsQuery = db.collection('earlyExits').where('sessionId', '==', exit.sessionId)
    const buyinsQuery = db.collection('buyins').where('sessionId', '==', exit.sessionId)
    const cashoutsQuery = db.collection('cashouts').where('sessionId', '==', exit.sessionId)
    const [sessionSnap, exitsSnap, buyinsSnap, cashoutsSnap] = await Promise.all([
      transaction.get(sessionRef),
      transaction.get(exitsQuery),
      transaction.get(buyinsQuery),
      transaction.get(cashoutsQuery),
    ])
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    assertCurrentAdmin(session, request.auth, 'Solo el admin puede confirmar una salida')
    if (!isActiveSessionStatus(session.status) || sessionStage(session) !== 'active' || exit.status !== 'pending') {
      throw new HttpsError('failed-precondition', 'La salida ya no está pendiente')
    }
    const player = sessionPlayer(session, exit.playerId)
    if (!player || player.pendingExitId !== exitId) throw new HttpsError('failed-precondition', 'La salida ya no está vigente')
    if (decision === 'confirmed') {
      if (exit.playerId === currentAdminId(session)) throw new HttpsError('failed-precondition', 'El admin debe transferir su rol antes de retirarse')
      const confirmedBuyins = buyinsSnap.docs
        .map((doc) => doc.data())
        .reduce((sum, buyin) => sum + confirmedContribution(buyin), 0)
      const exits = exitsSnap.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
      if (activeExitCashoutTotal(exits) + exit.cashoutAmount > confirmedBuyins) {
        throw new HttpsError('failed-precondition', 'Las fichas retiradas superan el pozo confirmado')
      }
      transaction.update(exitRef, {
        status: 'confirmed',
        confirmedAt: FieldValue.serverTimestamp(),
        confirmedBy: request.auth.uid,
      })
      transaction.update(sessionRef, {
        players: updateSessionPlayer(session.players, exit.playerId, {
          state: 'departed',
          pendingExitId: null,
          latestExitId: exitId,
        }),
      })
      for (const cashout of cashoutsSnap.docs) transaction.delete(cashout.ref)
    } else {
      transaction.update(exitRef, {
        status: 'rejected',
        confirmedAt: FieldValue.serverTimestamp(),
        confirmedBy: request.auth.uid,
      })
      transaction.update(sessionRef, {
        players: updateSessionPlayer(session.players, exit.playerId, {
          state: 'active',
          pendingExitId: null,
        }),
      })
    }
    recordActivity(transaction, sessionRef, session, request.auth.uid, `exit_${decision}`, { ...activityPlayer(session, exit.playerId), amount: exit.cashoutAmount }, exitId)
    return { status: decision }
  })
})

export const correctEarlyExit = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'correctEarlyExit')
  const reason = correctionReason(request.data?.reason)
  const exitId = request.data?.exitId
  const cashoutAmount = request.data?.cashoutAmount
  if (!isValidDocumentId(exitId) || !isValidAmount(cashoutAmount, { allowZero: true })) {
    throw new HttpsError('invalid-argument', 'La corrección no es válida')
  }
  const oldRef = db.collection('earlyExits').doc(exitId)
  const newRef = db.collection('earlyExits').doc()
  return db.runTransaction(async (transaction) => {
    const oldSnap = await transaction.get(oldRef)
    if (!oldSnap.exists) throw new HttpsError('not-found', 'La salida no existe')
    const oldExit = oldSnap.data()
    const sessionRef = db.collection('sessions').doc(validateSessionId(oldExit.sessionId))
    const exitsQuery = db.collection('earlyExits').where('sessionId', '==', oldExit.sessionId)
    const buyinsQuery = db.collection('buyins').where('sessionId', '==', oldExit.sessionId)
    const cashoutsQuery = db.collection('cashouts').where('sessionId', '==', oldExit.sessionId)
    const [sessionSnap, exitsSnap, buyinsSnap, cashoutsSnap] = await Promise.all([
      transaction.get(sessionRef),
      transaction.get(exitsQuery),
      transaction.get(buyinsQuery),
      transaction.get(cashoutsQuery),
    ])
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    assertCurrentAdmin(session, request.auth, 'Solo el admin puede corregir una salida')
    if (!isActiveSessionStatus(session.status) || sessionStage(session) !== 'active' || oldExit.status !== 'confirmed') {
      throw new HttpsError('failed-precondition', 'La salida ya no se puede corregir')
    }
    const exits = exitsSnap.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
    const confirmedBuyins = buyinsSnap.docs.map((doc) => doc.data())
      .reduce((sum, buyin) => sum + confirmedContribution(buyin), 0)
    if (activeExitCashoutTotal(exits, exitId) + cashoutAmount > confirmedBuyins) {
      throw new HttpsError('failed-precondition', 'Las fichas retiradas superan el pozo confirmado')
    }
    const result = cashoutAmount - oldExit.buyinAmount
    transaction.update(oldRef, {
      status: 'superseded',
      supersededAt: FieldValue.serverTimestamp(),
      supersededBy: newRef.id,
    })
    transaction.create(newRef, {
      ...oldExit,
      cashoutAmount,
      result,
      outcome: exitOutcome(result),
      status: 'confirmed',
      rootExitId: oldExit.rootExitId || exitId,
      correctionOf: exitId,
      createdAt: FieldValue.serverTimestamp(),
      createdBy: request.auth.uid,
      confirmedAt: FieldValue.serverTimestamp(),
      confirmedBy: request.auth.uid,
      supersededAt: null,
      supersededBy: null,
    })
    const player = sessionPlayer(session, oldExit.playerId)
    if (player?.latestExitId === exitId) {
      transaction.update(sessionRef, {
        players: updateSessionPlayer(session.players, oldExit.playerId, { latestExitId: newRef.id }),
      })
    }
    for (const cashout of cashoutsSnap.docs) transaction.delete(cashout.ref)
    recordActivity(transaction, sessionRef, session, request.auth.uid, 'exit_corrected', { ...activityPlayer(session, oldExit.playerId), previousAmount: oldExit.cashoutAmount, amount: cashoutAmount, reason }, newRef.id)
    return { exitId: newRef.id, result, outcome: exitOutcome(result) }
  })
})

export const recordAdvancePayment = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'recordAdvancePayment')
  const exitId = request.data?.exitId
  const toPlayerId = request.data?.toPlayerId
  if (!isValidDocumentId(exitId) || typeof toPlayerId !== 'string') {
    throw new HttpsError('invalid-argument', 'El pago anticipado no es válido')
  }
  const exitRef = db.collection('earlyExits').doc(exitId)
  const paymentRef = db.collection('advancePayments').doc()
  return db.runTransaction(async (transaction) => {
    const exitSnap = await transaction.get(exitRef)
    if (!exitSnap.exists) throw new HttpsError('not-found', 'La salida no existe')
    const exit = exitSnap.data()
    const sessionRef = db.collection('sessions').doc(validateSessionId(exit.sessionId))
    const paymentsQuery = db.collection('advancePayments').where('sessionId', '==', exit.sessionId)
    const [sessionSnap, paymentsSnap] = await Promise.all([
      transaction.get(sessionRef),
      transaction.get(paymentsQuery),
    ])
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    if (!isActiveSessionStatus(session.status) || sessionStage(session) !== 'active' || exit.status !== 'confirmed' || exit.result >= 0) {
      throw new HttpsError('failed-precondition', 'Esta salida no admite un pago anticipado')
    }
    const payer = sessionPlayer(session, exit.playerId)
    const isAdmin = canManageSession(session, request.auth)
    if (payer?.userId ? payer.userId !== request.auth.uid : !isAdmin) {
      throw new HttpsError('permission-denied', 'Solo el jugador puede registrar su pago; el admin gestiona invitados')
    }
    const receiver = sessionPlayer(session, toPlayerId)
    if (!receiver || playerState(receiver) !== 'active' || toPlayerId === exit.playerId) {
      throw new HttpsError('invalid-argument', 'El receptor debe ser otro jugador activo')
    }
    const exitRootId = exit.rootExitId || exitId
    const hasCurrentPayment = paymentsSnap.docs.some((doc) => {
      const payment = doc.data()
      return (payment.exitRootId || payment.exitId) === exitRootId
        && ['pending', 'confirmed'].includes(payment.status)
    })
    if (hasCurrentPayment) throw new HttpsError('already-exists', 'Esta salida ya tiene un pago registrado')
    const amount = Math.abs(exit.result)
    transaction.create(paymentRef, {
      sessionId: exit.sessionId,
      exitId,
      exitRootId,
      fromPlayerId: exit.playerId,
      fromPlayerDisplayName: exit.playerDisplayName,
      toPlayerId,
      toPlayerDisplayName: receiver.displayName,
      amount,
      status: 'pending',
      createdAt: FieldValue.serverTimestamp(),
      createdBy: request.auth.uid,
      resolvedAt: null,
      resolvedBy: null,
    })
    recordActivity(transaction, sessionRef, session, request.auth.uid, 'advance_created', { ...activityPlayer(session, exit.playerId), toName: receiver.displayName, amount }, paymentRef.id)
    return { paymentId: paymentRef.id, amount }
  })
})

export const resolveAdvancePayment = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'resolveAdvancePayment')
  const paymentId = request.data?.paymentId
  const decision = request.data?.decision
  if (!isValidDocumentId(paymentId) || !['confirmed', 'cancelled'].includes(decision)) {
    throw new HttpsError('invalid-argument', 'La resolución del pago no es válida')
  }
  const paymentRef = db.collection('advancePayments').doc(paymentId)
  return db.runTransaction(async (transaction) => {
    const paymentSnap = await transaction.get(paymentRef)
    if (!paymentSnap.exists) throw new HttpsError('not-found', 'El pago no existe')
    const payment = paymentSnap.data()
    const sessionRef = db.collection('sessions').doc(validateSessionId(payment.sessionId))
    const sessionSnap = await transaction.get(sessionRef)
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    const receiver = sessionPlayer(session, payment.toPlayerId)
    const mayResolve = canManageSession(session, request.auth) || receiver?.userId === request.auth.uid
    if (!mayResolve) throw new HttpsError('permission-denied', 'Solo el receptor o el admin pueden resolver el pago')
    if (!isActiveSessionStatus(session.status) || sessionStage(session) !== 'active' || payment.status !== 'pending') {
      throw new HttpsError('failed-precondition', 'El pago ya no está pendiente')
    }
    transaction.update(paymentRef, {
      status: decision,
      resolvedAt: FieldValue.serverTimestamp(),
      resolvedBy: request.auth.uid,
    })
    recordActivity(transaction, sessionRef, session, request.auth.uid, `advance_${decision}`, { ...activityPlayer(session, payment.fromPlayerId), toName: payment.toPlayerDisplayName, amount: payment.amount }, paymentId)
    return { status: decision }
  })
})

export const correctAdvancePayment = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'correctAdvancePayment')
  const reason = correctionReason(request.data?.reason)
  const paymentId = request.data?.paymentId
  const toPlayerId = request.data?.toPlayerId
  if (!isValidDocumentId(paymentId) || typeof toPlayerId !== 'string') {
    throw new HttpsError('invalid-argument', 'La corrección del pago no es válida')
  }
  const oldRef = db.collection('advancePayments').doc(paymentId)
  const newRef = db.collection('advancePayments').doc()
  return db.runTransaction(async (transaction) => {
    const oldSnap = await transaction.get(oldRef)
    if (!oldSnap.exists) throw new HttpsError('not-found', 'El pago no existe')
    const oldPayment = oldSnap.data()
    const sessionRef = db.collection('sessions').doc(validateSessionId(oldPayment.sessionId))
    const sessionSnap = await transaction.get(sessionRef)
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    assertCurrentAdmin(session, request.auth, 'Solo el admin puede corregir un pago')
    if (!isActiveSessionStatus(session.status) || sessionStage(session) !== 'active' || !['pending', 'confirmed'].includes(oldPayment.status)) {
      throw new HttpsError('failed-precondition', 'El pago ya no se puede corregir')
    }
    const receiver = sessionPlayer(session, toPlayerId)
    if (!receiver || playerState(receiver) !== 'active' || toPlayerId === oldPayment.fromPlayerId) {
      throw new HttpsError('invalid-argument', 'El receptor debe ser otro jugador activo')
    }
    transaction.update(oldRef, {
      status: 'superseded',
      supersededAt: FieldValue.serverTimestamp(),
      supersededBy: newRef.id,
    })
    transaction.create(newRef, {
      ...oldPayment,
      toPlayerId,
      toPlayerDisplayName: receiver.displayName,
      status: 'pending',
      correctionOf: paymentId,
      createdAt: FieldValue.serverTimestamp(),
      createdBy: request.auth.uid,
      resolvedAt: null,
      resolvedBy: null,
      supersededAt: null,
      supersededBy: null,
    })
    recordActivity(transaction, sessionRef, session, request.auth.uid, 'advance_corrected', { ...activityPlayer(session, oldPayment.fromPlayerId), fromName: oldPayment.toPlayerDisplayName, toName: receiver.displayName, amount: oldPayment.amount, reason }, newRef.id)
    return { paymentId: newRef.id }
  })
})

export const reactivatePlayer = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'reactivatePlayer')
  const sessionId = validateSessionId(request.data?.sessionId)
  const playerId = request.data?.playerId
  if (typeof playerId !== 'string') throw new HttpsError('invalid-argument', 'El jugador no es válido')
  const sessionRef = db.collection('sessions').doc(sessionId)
  const cashoutsQuery = db.collection('cashouts').where('sessionId', '==', sessionId)
  return db.runTransaction(async (transaction) => {
    const [sessionSnap, cashoutsSnap] = await Promise.all([
      transaction.get(sessionRef),
      transaction.get(cashoutsQuery),
    ])
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    assertCurrentAdmin(session, request.auth, 'Solo el admin puede reactivar jugadores')
    assertSessionOpenForPlay(session)
    const player = sessionPlayer(session, playerId)
    if (!player || playerState(player) !== 'departed') throw new HttpsError('failed-precondition', 'El jugador no está retirado')
    const latestExitRef = player.latestExitId ? db.collection('earlyExits').doc(player.latestExitId) : null
    if (latestExitRef) {
      const latestExitSnap = await transaction.get(latestExitRef)
      if (latestExitSnap.exists) transaction.update(latestExitRef, {
        reenteredAt: FieldValue.serverTimestamp(),
        reenteredBy: request.auth.uid,
      })
    }
    transaction.update(sessionRef, {
      players: updateSessionPlayer(session.players, playerId, {
        state: 'active',
        pendingExitId: null,
        latestExitId: null,
      }),
    })
    for (const cashout of cashoutsSnap.docs) transaction.delete(cashout.ref)
    recordActivity(transaction, sessionRef, session, request.auth.uid, 'player_reactivated', activityPlayer(session, playerId), playerId)
    return { playerId }
  })
})

export const setSessionStage = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'setSessionStage')
  const sessionId = validateSessionId(request.data?.sessionId)
  const requestedStage = request.data?.stage
  if (!['active', 'cashout'].includes(requestedStage)) {
    throw new HttpsError('invalid-argument', 'La etapa de la partida no es válida')
  }

  const sessionRef = db.collection('sessions').doc(sessionId)
  const buyinsQuery = db.collection('buyins').where('sessionId', '==', sessionId)
  const exitsQuery = db.collection('earlyExits').where('sessionId', '==', sessionId)
  const paymentsQuery = db.collection('advancePayments').where('sessionId', '==', sessionId)
  const cashoutsQuery = db.collection('cashouts').where('sessionId', '==', sessionId)

  return db.runTransaction(async (transaction) => {
    const [sessionSnap, buyinsSnap, exitsSnap, paymentsSnap, cashoutsSnap] = await Promise.all([
      transaction.get(sessionRef),
      transaction.get(buyinsQuery),
      transaction.get(exitsQuery),
      transaction.get(paymentsQuery),
      transaction.get(cashoutsQuery),
    ])
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    assertCurrentAdmin(session, request.auth, 'Solo el admin puede cambiar la etapa de cierre')
    const reopening = FINISHED_STATUSES.includes(session.status) && requestedStage === 'active'
    if (!reopening && !isActiveSessionStatus(session.status)) throw new HttpsError('failed-precondition', 'La partida ya fue cerrada')

    if (requestedStage === 'cashout') {
      if (buyinsSnap.docs.some((item) => item.data().status === 'pending' || item.data().cancellationRequest)) {
        throw new HttpsError('failed-precondition', 'Hay compras o cancelaciones pendientes de resolver')
      }
      if (exitsSnap.docs.some((item) => item.data().status === 'pending')) {
        throw new HttpsError('failed-precondition', 'Hay salidas pendientes de confirmar')
      }
      if (paymentsSnap.docs.some((item) => item.data().status === 'pending')) {
        throw new HttpsError('failed-precondition', 'Hay pagos anticipados pendientes de resolver')
      }
      transaction.update(sessionRef, {
        stage: 'cashout',
        stageChangedAt: FieldValue.serverTimestamp(),
        stageChangedBy: request.auth.uid,
      })
      if (sessionStage(session) !== 'cashout') recordActivity(transaction, sessionRef, session, request.auth.uid, 'closing_started')
      return { stage: 'cashout' }
    }

    if (!reopening && sessionStage(session) === 'active') return { stage: 'active', discardedCashouts: 0 }

    const previousCashouts = cashoutsSnap.empty
      ? (session.cashoutDraft || [])
      : cashoutsSnap.docs.map((cashout) => cashout.data())
    const draftEdits = request.data.draftEdits === undefined ? {} : request.data.draftEdits
    const cashoutDraft = buildCashoutDraft(session.players || [], previousCashouts, draftEdits)
    if (!cashoutDraft) throw new HttpsError('invalid-argument', 'El borrador contiene montos inválidos o jugadores desconocidos')

    if (session.status === 'closed') {
      const settlements = await transaction.get(db.collection('settlements').where('sessionId', '==', sessionId))
      removeClosedSession(db, transaction, sessionId, session)
      for (const settlement of settlements.docs) {
        const { fromPlayerId, toPlayerId, amount, status, method, updatedAt, updatedBy } = settlement.data()
        if (status === 'paid') {
          transaction.set(db.collection('advancePayments').doc(), {
            sessionId, fromPlayerId, toPlayerId, amount, status: 'confirmed',
            fromPlayerDisplayName: activityPlayer(session, fromPlayerId).playerName,
            toPlayerDisplayName: activityPlayer(session, toPlayerId).playerName,
            createdAt: method === 'cash' && updatedAt ? updatedAt : FieldValue.serverTimestamp(),
            sourceSettlementId: settlement.id,
            ...(method === 'cash' ? { method, createdBy: updatedBy || null } : {}),
          })
        }
        transaction.delete(settlement.ref)
      }
    }
    for (const cashout of cashoutsSnap.docs) transaction.delete(cashout.ref)
    transaction.update(sessionRef, {
      stage: 'active',
      cashoutDraft: cashoutDraft.length > 0 ? cashoutDraft : FieldValue.delete(),
      ...(reopening ? {
        status: 'active', closedAt: null, closedBy: FieldValue.delete(),
        settlementAlgorithmVersion: FieldValue.delete(), settlementCount: FieldValue.delete(), playerResults: FieldValue.delete(),
      } : {}),
      stageChangedAt: FieldValue.serverTimestamp(),
      stageChangedBy: request.auth.uid,
    })
    recordActivity(transaction, sessionRef, session, request.auth.uid, 'closing_cancelled', { preservedCashouts: cashoutDraft.length })
    return { stage: 'active', discardedCashouts: cashoutsSnap.size }
  })
})

export const replaceCashouts = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'replaceCashouts')
  const sessionId = validateSessionId(request.data?.sessionId)
  const sessionRef = db.collection('sessions').doc(sessionId)
  const buyinsQuery = db.collection('buyins').where('sessionId', '==', sessionId)
  const cashoutsQuery = db.collection('cashouts').where('sessionId', '==', sessionId)
  const exitsQuery = db.collection('earlyExits').where('sessionId', '==', sessionId)
  return db.runTransaction(async (transaction) => {
    const [sessionSnap, buyinsSnap, cashoutsSnap, exitsSnap] = await Promise.all([
      transaction.get(sessionRef),
      transaction.get(buyinsQuery),
      transaction.get(cashoutsQuery),
      transaction.get(exitsQuery),
    ])
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    assertCurrentAdmin(session, request.auth, 'Solo el admin puede guardar las fichas finales')
    if (session.status !== 'active') throw new HttpsError('failed-precondition', 'La partida ya fue cerrada')
    if (sessionStage(session) !== 'cashout') {
      throw new HttpsError('failed-precondition', 'Iniciá el cierre antes de guardar las fichas finales')
    }

    const activePlayers = (session.players || []).filter((player) => playerState(player) === 'active')
    const normalized = normalizeCashoutAmounts(activePlayers, request.data?.amounts)
    if (!normalized) throw new HttpsError('invalid-argument', 'Las fichas finales contienen valores inválidos o jugadores desconocidos')
    const confirmedTotal = buyinsSnap.docs
      .map((item) => item.data())
      .reduce((sum, buyin) => sum + confirmedContribution(buyin), 0)
    const cashoutTotal = normalized.reduce((sum, cashout) => sum + cashout.amount, 0)
    const earlyCashoutTotal = exitsSnap.docs
      .map((item) => item.data())
      .reduce((sum, exit) => sum + (isCurrentExit(exit) ? exit.cashoutAmount : 0), 0)
    if (confirmedTotal !== cashoutTotal + earlyCashoutTotal) {
      throw new HttpsError('failed-precondition', 'El total de fichas debe coincidir con el pozo confirmado')
    }

    const targetIds = new Set(normalized.map((cashout) => cashoutDocumentId(sessionId, cashout.playerId)))
    for (const cashout of cashoutsSnap.docs) {
      if (!targetIds.has(cashout.id)) transaction.delete(cashout.ref)
    }
    for (const cashout of normalized) {
      const cashoutRef = db.collection('cashouts').doc(cashoutDocumentId(sessionId, cashout.playerId))
      transaction.set(cashoutRef, {
        sessionId,
        playerId: cashout.playerId,
        amount: cashout.amount,
        createdAt: FieldValue.serverTimestamp(),
        addedBy: request.auth.uid,
      })
    }
    transaction.update(sessionRef, {
      stage: 'settlement',
      cashoutDraft: FieldValue.delete(),
      stageChangedAt: FieldValue.serverTimestamp(),
      stageChangedBy: request.auth.uid,
    })
    recordActivity(transaction, sessionRef, session, request.auth.uid, 'cashouts_saved', {
      amount: cashoutTotal,
      amounts: normalized.map((cashout) => ({ ...activityPlayer(session, cashout.playerId), amount: cashout.amount })),
    })
    return { total: cashoutTotal, earlyTotal: earlyCashoutTotal }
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
  await notifyUser(currentAdminId(session), {
    title: `Compra pendiente · ${session.name}`,
    body: `${buyin.playerDisplayName} solicitó $${buyin.amount.toLocaleString('es-AR')} ARS`,
  }, { sessionId: buyin.sessionId, buyinId: event.params.buyinId, type: 'buyin-request' })
})

export const notifyAdminAddedBuyin = onDocumentCreated({
  document: 'buyins/{buyinId}',
  maxInstances: 5,
  memory: '256MiB',
}, async (event) => {
  const buyin = event.data.data()
  if (buyin.status !== 'confirmed' || buyin.isInitial || buyin.addedBy === buyin.playerId) return
  const session = (await db.collection('sessions').doc(buyin.sessionId).get()).data()
  if (!shouldNotifyAdminAddedBuyin(buyin, session)) return
  await notifyUser(buyin.playerId, {
    title: 'Compra agregada',
    body: `${actorName(session, buyin.addedBy)} agregó una compra de $${buyin.amount.toLocaleString('es-AR')} ARS en ${session.name}`,
  }, { sessionId: buyin.sessionId, buyinId: event.params.buyinId, type: 'buyin-admin-added' })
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

function transferFromSettlement({ fromPlayerId, toPlayerId, amount }) {
  return { from: fromPlayerId, to: toPlayerId, amount }
}

function writePendingSettlement(transaction, sessionId, transfer) {
  transaction.create(db.collection('settlements').doc(), {
    sessionId,
    fromPlayerId: transfer.from,
    toPlayerId: transfer.to,
    amount: transfer.amount,
    status: 'pending',
    createdAt: FieldValue.serverTimestamp(),
  })
}

function settlementCashReceipt(paymentId) {
  return db.collection('functionEvents').doc(stableDocumentId('settlement-cash-receipt', paymentId))
}

function pendingSettlements(snapshot) {
  return snapshot.docs.filter((doc) => doc.data().status === 'pending')
    .map((doc) => ({ ref: doc.ref, transfer: transferFromSettlement(doc.data()) }))
}

function replacePendingSettlements(transaction, sessionId, pending, balances) {
  if (![...balances.values()].every(Number.isSafeInteger)) {
    throw new HttpsError('failed-precondition', 'Los saldos de la partida superan el máximo permitido')
  }
  const transfers = transfersForBalances(balances)
  const keyOf = ({ from, to, amount }) => JSON.stringify([from, to, amount])
  const toCreate = new Map(transfers.map((transfer) => [keyOf(transfer), transfer]))
  // Keep unchanged instructions valid and retire IDs whose amount or recipient changed.
  for (const row of pending) {
    if (!toCreate.delete(keyOf(row.transfer))) transaction.delete(row.ref)
  }
  for (const transfer of toCreate.values()) writePendingSettlement(transaction, sessionId, transfer)
  return transfers.length
}

function recordSettlementActivity(transaction, sessionRef, session, userId, type, settlement, settlementId, pendingAmountDelta) {
  recordActivity(transaction, sessionRef, session, userId, type, {
    ...activityPlayer(session, settlement.fromPlayerId),
    toName: activityPlayer(session, settlement.toPlayerId).playerName,
    amount: settlement.amount,
    pendingAmountDelta,
  }, settlementId)
}

export const finalizeSession = onCall(CALLABLE_OPTIONS, async (request) => {
  const startedAt = Date.now()
  try {
    const result = await finalizeSessionRequest(request)
    logger.info('session_close', { outcome: result.alreadyClosed ? 'already_closed' : 'closed', durationMs: Date.now() - startedAt })
    return result
  } catch (error) {
    logger.warn('session_close', { outcome: 'failed', code: error instanceof HttpsError ? error.code : 'internal', durationMs: Date.now() - startedAt })
    throw error
  }
})

async function finalizeSessionRequest(request) {
  await protectCallable(request, 'finalizeSession')
  const sessionId = validateSessionId(request.data?.sessionId)
  const sessionRef = db.collection('sessions').doc(sessionId)
  const buyinsQuery = db.collection('buyins').where('sessionId', '==', sessionId)
  const cashoutsQuery = db.collection('cashouts').where('sessionId', '==', sessionId)
  const exitsQuery = db.collection('earlyExits').where('sessionId', '==', sessionId)
  const paymentsQuery = db.collection('advancePayments').where('sessionId', '==', sessionId)
  const settlementsQuery = db.collection('settlements').where('sessionId', '==', sessionId)
  return db.runTransaction(async (transaction) => {
    const sessionSnap = await transaction.get(sessionRef)
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    assertCurrentAdmin(session, request.auth, 'Solo el admin puede cerrar la partida')
    if (session.status === 'closed') {
      const settlementsSnap = await transaction.get(settlementsQuery)
      const transfers = settlementsSnap.docs.map((item) => transferFromSettlement(item.data()))
        .sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to))
      return { transfers, alreadyClosed: true }
    }
    if (!isActiveSessionStatus(session.status)) throw new HttpsError('failed-precondition', 'La partida ya fue cerrada')
    if (sessionStage(session) !== 'settlement') {
      throw new HttpsError('failed-precondition', 'Completá las fichas finales antes de cerrar la partida')
    }

    const [buyinsSnap, cashoutsSnap, exitsSnap, paymentsSnap] = await Promise.all([
      transaction.get(buyinsQuery),
      transaction.get(cashoutsQuery),
      transaction.get(exitsQuery),
      transaction.get(paymentsQuery),
    ])
    const buyins = buyinsSnap.docs.map((item) => item.data())
    const cashouts = cashoutsSnap.docs.map((item) => item.data())
    const earlyExits = exitsSnap.docs.map((item) => item.data())
    const advancePayments = paymentsSnap.docs.map((item) => item.data())
    if (buyins.some((buyin) => buyin.status === 'pending')) {
      throw new HttpsError('failed-precondition', 'Hay compras pendientes de confirmar')
    }
    if (earlyExits.some((exit) => exit.status === 'pending')) {
      throw new HttpsError('failed-precondition', 'Hay salidas pendientes de confirmar')
    }
    if (advancePayments.some((payment) => payment.status === 'pending')) {
      throw new HttpsError('failed-precondition', 'Hay pagos anticipados pendientes de resolver')
    }
    const validationError = settlementValidationError(session.players, buyins, cashouts, earlyExits, advancePayments, { maxAmount: MAX_TRANSACTION_AMOUNT })
    if (validationError) throw new HttpsError('failed-precondition', validationError)
    const confirmedBuyins = buyins.reduce((sum, buyin) => sum + confirmedContribution(buyin), 0)

    const transfers = calculateTransfers(session.players, buyins, cashouts, earlyExits, advancePayments)
    for (const transfer of transfers) writePendingSettlement(transaction, sessionId, transfer)
    const closedAt = Timestamp.fromMillis(closingMillis(session.createdAt?.toMillis()))
    const playerResults = summarizeSessionPlayers(session.players, buyins, cashouts, earlyExits)
    indexClosedSession(db, transaction, sessionId, { ...session, closedAt, playerResults })
    transaction.update(sessionRef, {
      status: 'closed',
      closedAt,
      closedBy: request.auth.uid,
      settlementAlgorithmVersion: 3,
      settlementCount: transfers.length,
      playerResults,
    })
    recordActivity(transaction, sessionRef, session, request.auth.uid, 'session_closed', {
      amount: confirmedBuyins, transfers: transfers.length,
      pendingAmount: transfers.reduce((total, transfer) => total + transfer.amount, 0),
    })
    return { transfers }
  })
}

// For games that were played but nobody wrote down the final chips. Pending requests don't block it because
// nothing is settled, and reopening the game recovers everything.
export const closeWithoutResults = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'closeWithoutResults')
  const sessionId = validateSessionId(request.data?.sessionId)
  const sessionRef = db.collection('sessions').doc(sessionId)
  const cashoutsQuery = db.collection('cashouts').where('sessionId', '==', sessionId)
  return db.runTransaction(async (transaction) => {
    const [sessionSnap, cashoutsSnap] = await Promise.all([
      transaction.get(sessionRef),
      transaction.get(cashoutsQuery),
    ])
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    assertCurrentAdmin(session, request.auth, 'Solo el admin puede cerrar la partida')
    if (session.status === 'unrecorded') return { status: 'unrecorded' }
    assertSessionActive(session)
    if (!cashoutsSnap.empty) {
      throw new HttpsError('failed-precondition', 'Las fichas finales ya están guardadas. Cerrá la partida con ellas para no perder los resultados')
    }
    const cashoutDraft = buildCashoutDraft(session.players || [], session.cashoutDraft || [], request.data.draftEdits ?? {})
    if (!cashoutDraft) throw new HttpsError('invalid-argument', 'El borrador contiene montos inválidos o jugadores desconocidos')
    transaction.update(sessionRef, {
      status: 'unrecorded',
      closedAt: Timestamp.fromMillis(closingMillis(session.createdAt?.toMillis())),
      closedBy: request.auth.uid,
      cashoutDraft: cashoutDraft.length > 0 ? cashoutDraft : FieldValue.delete(),
    })
    recordActivity(transaction, sessionRef, session, request.auth.uid, 'session_unrecorded', { preservedCashouts: cashoutDraft.length })
    return { status: 'unrecorded' }
  })
})

export const recordSettlementCashPayment = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'recordSettlementCashPayment')
  const sessionId = validateSessionId(request.data?.sessionId)
  const { fromPlayerId, toPlayerId, amount, requestId } = request.data
  const validPlayerId = (id) => typeof id === 'string' && id.length > 0 && id.length <= 128
  if (!validPlayerId(fromPlayerId) || !validPlayerId(toPlayerId) || fromPlayerId === toPlayerId
    || !isValidAmount(amount) || !isValidDocumentId(requestId)) {
    throw new HttpsError('invalid-argument', 'Los datos del pago en efectivo no son válidos')
  }
  const actor = request.auth
  const sessionRef = db.collection('sessions').doc(sessionId)
  const paymentId = stableDocumentId('settlement-cash', sessionId, actor.uid, requestId)
  const paymentRef = db.collection('settlements').doc(paymentId)
  const receiptRef = settlementCashReceipt(paymentId)
  return db.runTransaction(async (transaction) => {
    const sessionSnap = await transaction.get(sessionRef)
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    const payer = sessionPlayer(session, fromPlayerId)
    if (payer?.userId !== actor.uid && !canManageSession(session, actor)) {
      throw new HttpsError('permission-denied', 'Solo quien paga o un admin puede registrar este pago')
    }
    if (!payer || !sessionPlayer(session, toPlayerId)) {
      throw new HttpsError('invalid-argument', 'Elegí dos jugadores de esta partida')
    }
    if (session.status !== 'closed') throw new HttpsError('failed-precondition', 'Cerrá la partida antes de registrar efectivo')

    const receipt = (await transaction.get(receiptRef)).data()
    if (receipt) {
      if (receipt.fromPlayerId !== fromPlayerId || receipt.toPlayerId !== toPlayerId || receipt.amount !== amount) {
        throw new HttpsError('already-exists', 'Esta solicitud ya se usó para otro pago')
      }
      return { paymentId }
    }

    if (request.data.closedAtMs != null && Math.trunc(request.data.closedAtMs) !== Math.trunc(session.closedAt?.toMillis())) {
      throw new HttpsError('failed-precondition', 'La liquidación cambió. Revisá los saldos antes de registrar el pago.')
    }
    const snapshot = await transaction.get(db.collection('settlements').where('sessionId', '==', sessionId))
    const pending = pendingSettlements(snapshot)
    const balances = transferBalances(pending.map((row) => row.transfer))
    const owed = balances.get(fromPlayerId) || 0
    const receivable = -(balances.get(toPlayerId) || 0)
    if (amount > Math.min(owed, receivable)) {
      throw new HttpsError('failed-precondition', 'El monto supera lo que queda por pagar o cobrar. Revisá los saldos actuales.')
    }
    balances.set(fromPlayerId, owed - amount)
    balances.set(toPlayerId, amount - receivable)
    const remaining = replacePendingSettlements(transaction, sessionId, pending, balances)
    const payment = { sessionId, fromPlayerId, toPlayerId, amount, status: 'paid', method: 'cash' }
    transaction.create(paymentRef, {
      ...payment,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actor.uid,
    })
    transaction.create(receiptRef, { ...payment, type: 'settlement_cash_payment', processedAt: FieldValue.serverTimestamp() })
    transaction.update(sessionRef, { settlementCount: snapshot.size - pending.length + remaining + 1 })
    recordSettlementActivity(transaction, sessionRef, session, actor.uid, 'settlement_cash_recorded', payment, paymentId, -amount)
    return { paymentId }
  })
})

export const setSettlementStatus = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'setSettlementStatus')
  const { settlementId, status } = request.data || {}
  if (!isValidDocumentId(settlementId) || !['paid', 'pending'].includes(status)) {
    throw new HttpsError('invalid-argument', 'El estado de la transferencia no es válido')
  }
  const settlementRef = db.collection('settlements').doc(settlementId)
  return db.runTransaction(async (transaction) => {
    const settlementSnap = await transaction.get(settlementRef)
    const receiptRef = settlementCashReceipt(settlementId)
    const settlement = settlementSnap.exists ? settlementSnap.data() : (await transaction.get(receiptRef)).data()
    if (!settlement || (!settlementSnap.exists && settlement.status !== 'cancelled')) {
      throw new HttpsError('not-found', 'La transferencia no existe')
    }
    const sessionRef = db.collection('sessions').doc(validateSessionId(settlement.sessionId))
    const sessionSnap = await transaction.get(sessionRef)
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    const canManagePayment = session.status === 'closed' && request.auth.token?.globalAdmin === true
    if (!canManagePayment && !canUpdateSettlement(session, settlement, request.auth.uid)) {
      throw new HttpsError('permission-denied', 'Solo el admin, el pagador o el receptor pueden actualizar un pago de una partida cerrada')
    }
    if (settlement.status === status) return { status }
    if (settlement.method === 'cash') {
      if (status !== 'pending') throw new HttpsError('failed-precondition', 'Registrá un nuevo pago en efectivo')
      if (settlement.status === 'cancelled') return { status: 'cancelled' }
      const snapshot = await transaction.get(db.collection('settlements').where('sessionId', '==', sessionRef.id))
      const pending = pendingSettlements(snapshot)
      const balances = transferBalances([...pending.map((row) => row.transfer), transferFromSettlement(settlement)])
      const before = pending.reduce((total, row) => total + row.transfer.amount, 0)
      const after = [...balances.values()].reduce((total, balance) => total + Math.max(balance, 0), 0)
      const remaining = replacePendingSettlements(transaction, sessionRef.id, pending, balances)
      transaction.delete(settlementRef)
      transaction.update(receiptRef, { status: 'cancelled' })
      transaction.update(sessionRef, { settlementCount: snapshot.size - pending.length + remaining - 1 })
      recordSettlementActivity(transaction, sessionRef, session, request.auth.uid, 'settlement_cash_cancelled', settlement, settlementId, after - before)
      return { status: 'cancelled' }
    }
    transaction.update(settlementRef, { status, updatedAt: FieldValue.serverTimestamp(), updatedBy: request.auth.uid })
    recordSettlementActivity(transaction, sessionRef, session, request.auth.uid, status === 'paid' ? 'settlement_paid' : 'settlement_reopened',
      settlement, settlementId, status === 'paid' ? -settlement.amount : settlement.amount)
    return { status }
  })
})

// Friends usually settle everything at once. Each payment keeps its own mark, so any of them can still be undone.
export const settleAllPayments = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'settleAllPayments')
  const sessionId = validateSessionId(request.data?.sessionId)
  const sessionRef = db.collection('sessions').doc(sessionId)
  const settlementsQuery = db.collection('settlements').where('sessionId', '==', sessionId)
  return db.runTransaction(async (transaction) => {
    const [sessionSnap, settlementsSnap] = await Promise.all([
      transaction.get(sessionRef),
      transaction.get(settlementsQuery),
    ])
    if (!sessionSnap.exists) throw new HttpsError('not-found', 'La partida no existe')
    const session = sessionSnap.data()
    assertCurrentAdmin(session, request.auth, 'Solo el admin puede marcar todos los pagos')
    if (session.status !== 'closed') throw new HttpsError('failed-precondition', 'Cerrá la partida antes de marcar los pagos')
    const pending = settlementsSnap.docs.filter((doc) => doc.data().status === 'pending')
    for (const doc of pending) {
      const settlement = doc.data()
      transaction.update(doc.ref, { status: 'paid', updatedAt: FieldValue.serverTimestamp(), updatedBy: request.auth.uid })
      recordSettlementActivity(transaction, sessionRef, session, request.auth.uid, 'settlement_paid', settlement, doc.id, -settlement.amount)
    }
    return { paid: pending.length }
  })
})

export const submitSuggestion = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'submitSuggestion')
  const title = typeof request.data?.title === 'string' ? request.data.title.trim() : ''
  const description = typeof request.data?.description === 'string' ? request.data.description.trim() : ''
  if (!title || title.length > 100 || !description || description.length > 2000) {
    throw new HttpsError('invalid-argument', 'Ingresá un título de hasta 100 caracteres y una descripción de hasta 2000')
  }
  await db.collection('suggestions').add({
    authorId: request.auth.uid,
    title,
    description,
    status: 'pending',
    createdAt: FieldValue.serverTimestamp(),
  })
  return { submitted: true }
})

export const setSettlementAlias = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'setSettlementAlias')
  return saveSettlementAlias(db, request.auth.uid, validateSessionId(request.data?.sessionId), request.data?.alias)
})

export const getSettlementAlias = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'getSettlementAlias')
  return readSettlementAlias(db, request.auth.uid, validateSessionId(request.data?.sessionId), request.data?.settlementId)
})

export const mcpAccess = onCall(CALLABLE_OPTIONS, async (request) => {
  await protectCallable(request, 'mcpAccess')
  return manageAccess(db, request.auth.uid, request.data?.action)
})

// Read-only access for AI assistants. Hosting publishes it at /mcp.
export const mcp = onRequest({
  invoker: 'public', maxInstances: 5, concurrency: 20, timeoutSeconds: 30, memory: '256MiB',
}, createMcpHandler({ db, auth: firebaseAuth, limitRequests: (uid) => limitRequests(uid, 'mcp') }))
