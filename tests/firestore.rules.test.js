import { readFileSync } from 'node:fs'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing'
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore'

let testEnv
const now = Timestamp.fromMillis(1_700_000_000_000)
const session = {
  name: 'Prueba', createdAt: now, closedAt: null, status: 'active', stage: 'active', createdBy: 'admin',
  adminDisplayName: 'Admin', totalPot: 0,
  players: [
    { userId: 'admin', displayName: 'Admin' },
    { userId: 'player', displayName: 'Jugador' },
    { userId: null, playerId: 'guest-1', displayName: 'Invitado' },
  ],
  playerIds: ['admin', 'player'],
  playerKeys: ['admin', 'player', 'guest-1'],
}

function buyin(overrides = {}) {
  return {
    sessionId: 'session-1', playerId: 'player', playerDisplayName: 'Jugador', amount: 1000,
    createdAt: now, status: 'pending', confirmedAt: null, addedBy: 'player', cancelReason: null,
    ...overrides,
  }
}

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'poker-track-rules-test',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  })
})

afterEach(async () => testEnv.clearFirestore())
afterAll(async () => testEnv.cleanup())

async function seedSession(overrides = {}) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'sessions/session-1'), { ...session, ...overrides })
  })
}

async function seed(path, data) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), path), data)
  })
}

describe('Firestore rules', () => {
  it('permite al administrador global consultar mesas ajenas y sus movimientos', async () => {
    await seedSession()
    await seed('sessions/session-1/activity/event-1', { type: 'session_created' })
    await seed('buyins/buyin-1', buyin())
    const globalDb = testEnv.authenticatedContext('outsider', { globalAdmin: true }).firestore()
    const regularDb = testEnv.authenticatedContext('outsider', { email: 'facundo.pazabella@99gmail.com' }).firestore()
    const sessions = (db) => query(collection(db, 'sessions'), where('status', '==', 'active'), orderBy('createdAt', 'desc'))
    await assertSucceeds(getDocs(sessions(globalDb)))
    await assertSucceeds(getDocs(query(collection(globalDb, 'buyins'), where('sessionId', '==', 'session-1'))))
    await assertSucceeds(getDocs(collection(globalDb, 'sessions/session-1/activity')))
    await assertFails(getDocs(sessions(regularDb)))
    await assertFails(updateDoc(doc(globalDb, 'sessions/session-1'), { status: 'closed' }))
  })

  it('reserva el panel y los cambios de estado de las propuestas al administrador global', async () => {
    const proposal = { title: 'Idea', description: 'Detalle', authorId: 'player', status: 'pending', createdAt: now }
    await seed('suggestions/suggestion-1', proposal)
    const globalDb = testEnv.authenticatedContext('outsider', { globalAdmin: true }).firestore()
    const playerDb = testEnv.authenticatedContext('player').firestore()
    const sessionAdminDb = testEnv.authenticatedContext('admin').firestore()
    const anonymousDb = testEnv.unauthenticatedContext().firestore()
    const globalSuggestion = doc(globalDb, 'suggestions/suggestion-1')
    await assertSucceeds(getDocs(collection(globalDb, 'suggestions')))
    await assertFails(getDocs(collection(anonymousDb, 'suggestions')))
    await assertSucceeds(getDoc(doc(playerDb, 'suggestions/suggestion-1')))
    await assertSucceeds(getDocs(query(collection(playerDb, 'suggestions'), where('authorId', '==', 'player'), orderBy('createdAt', 'desc'))))
    await assertFails(getDocs(collection(playerDb, 'suggestions')))
    await assertFails(getDoc(doc(sessionAdminDb, 'suggestions/suggestion-1')))
    await assertFails(getDocs(collection(sessionAdminDb, 'suggestions')))
    await assertFails(setDoc(doc(playerDb, 'suggestions/suggestion-2'), proposal))
    await assertFails(updateDoc(doc(playerDb, 'suggestions/suggestion-1'), { status: 'implemented' }))
    await assertFails(updateDoc(globalSuggestion, { status: 'invalid' }))
    await assertFails(updateDoc(globalSuggestion, { authorId: 'outsider' }))
    await assertSucceeds(updateDoc(globalSuggestion, { status: 'planned' }))
  })
  it('permite al dueño listar sus mesas privadas y reserva los enlaces a Functions', async () => {
    await seed('groups/group-1', { ownerId: 'admin', name: 'Martes', createdAt: now })
    await seed('sessionInvites/invite-1', { sessionId: 'session-1', guestId: null, expiresAt: now })
    const owner = testEnv.authenticatedContext('admin').firestore()
    const other = testEnv.authenticatedContext('player').firestore()
    await assertSucceeds(getDocs(query(collection(owner, 'groups'), where('ownerId', '==', 'admin'))))
    await assertFails(getDoc(doc(other, 'groups/group-1')))
    await assertFails(setDoc(doc(other, 'groups/group-2'), { ownerId: 'player', name: 'Otra' }))
    await assertFails(getDoc(doc(owner, 'sessionInvites/invite-1')))
    await assertFails(setDoc(doc(owner, 'sessionInvites/invite-2'), { sessionId: 'session-1' }))
  })
  it('impide todo acceso privado sin autenticaci\u00f3n', async () => {
    await seedSession()
    const anonymousDb = testEnv.unauthenticatedContext().firestore()
    await assertFails(getDoc(doc(anonymousDb, 'sessions/session-1')))
    await assertFails(setDoc(doc(anonymousDb, 'users/anonymous'), { displayName: 'Intruso' }))
  })

  it('a\u00edsla los perfiles privados por usuario', async () => {
    await seed('users/player', { displayName: 'Jugador', fcmToken: 'privado' })
    const playerDb = testEnv.authenticatedContext('player').firestore()
    const outsiderDb = testEnv.authenticatedContext('outsider').firestore()
    await assertSucceeds(getDoc(doc(playerDb, 'users/player')))
    await assertFails(getDoc(doc(outsiderDb, 'users/player')))
    await assertFails(setDoc(doc(outsiderDb, 'users/player'), { displayName: 'Hack' }))
  })

  it('restringe el perfil p\u00fablico a un nombre v\u00e1lido y sin datos privados', async () => {
    const playerDb = testEnv.authenticatedContext('player').firestore()
    await assertSucceeds(setDoc(doc(playerDb, 'publicProfiles/player'), { displayName: 'Jugador' }))
    await assertSucceeds(deleteDoc(doc(playerDb, 'publicProfiles/player')))
    await assertSucceeds(setDoc(doc(playerDb, 'publicProfiles/player'), { displayName: 'Jugador' }))
    await assertFails(setDoc(doc(playerDb, 'publicProfiles/other'), { displayName: 'Otro' }))
    await assertFails(setDoc(doc(playerDb, 'publicProfiles/player'), { displayName: '' }))
    await assertFails(setDoc(doc(playerDb, 'publicProfiles/player'), { displayName: 'Jugador', email: 'private@example.com' }))
  })

  it('mantiene cada registro de notificaciones dentro del usuario propietario', async () => {
    await seed('users/player', { displayName: 'Jugador' })
    const playerDb = testEnv.authenticatedContext('player').firestore()
    const outsiderDb = testEnv.authenticatedContext('outsider').firestore()
    const device = { token: 'token-de-prueba-con-longitud-suficiente', updatedAt: serverTimestamp() }
    await assertSucceeds(setDoc(doc(playerDb, 'users/player/devices/browser-1'), device))
    await assertFails(setDoc(doc(outsiderDb, 'users/player/devices/browser-2'), device))
    await assertFails(setDoc(doc(playerDb, 'users/player/devices/browser-3'), { ...device, role: 'admin' }))
    await assertSucceeds(deleteDoc(doc(playerDb, 'users/player/devices/browser-1')))
  })

  it('permite al jugador listar sus partidas activas', async () => {
    await seedSession()
    const playerDb = testEnv.authenticatedContext('player').firestore()
    const activeSessions = query(
      collection(playerDb, 'sessions'),
      where('playerIds', 'array-contains', 'player'),
      where('status', '==', 'active'),
      orderBy('createdAt', 'desc')
    )
    await assertSucceeds(getDocs(activeSessions))
  })

  it('impide listar partidas sin filtrar por el jugador', async () => {
    await seedSession()
    const playerDb = testEnv.authenticatedContext('player').firestore()
    await assertFails(getDocs(collection(playerDb, 'sessions')))
  })

  it('impide que un tercero lea una partida ajena', async () => {
    await seedSession()
    const outsiderDb = testEnv.authenticatedContext('outsider').firestore()
    await assertFails(getDoc(doc(outsiderDb, 'sessions/session-1')))
  })

  it('reserva la creación de partidas a Cloud Functions', async () => {
    const adminDb = testEnv.authenticatedContext('admin').firestore()
    await assertFails(setDoc(doc(adminDb, 'sessions/valid'), session))
    await assertFails(setDoc(doc(adminDb, 'sessions/spoofed'), { ...session, createdBy: 'player' }))
    await assertFails(setDoc(doc(adminDb, 'sessions/pot'), { ...session, totalPot: 100 }))
    await assertFails(setDoc(doc(adminDb, 'sessions/extra'), { ...session, privateToken: 'secret' }))
  })

  it('reserva la creación de compras a Cloud Functions', async () => {
    await seedSession()
    const playerDb = testEnv.authenticatedContext('player').firestore()
    const adminDb = testEnv.authenticatedContext('admin').firestore()
    await assertFails(setDoc(doc(playerDb, 'buyins/own'), buyin()))
    const { createdAt: omittedCreatedAt, ...withoutCreatedAt } = buyin()
    await assertFails(setDoc(doc(playerDb, 'buyins/missing-time'), withoutCreatedAt))
    await assertFails(setDoc(doc(adminDb, 'buyins/guest'), buyin({
      playerId: 'guest-1', playerDisplayName: 'Invitado', addedBy: 'admin', status: 'confirmed', confirmedAt: now,
    })))
  })

  it('mantiene privados los locks, cuotas y marcadores internos', async () => {
    const playerDb = testEnv.authenticatedContext('player').firestore()
    for (const path of ['buyinRequests/lock', 'rateLimits/quota', 'functionEvents/event']) {
      await assertFails(getDoc(doc(playerDb, path)))
      await assertFails(setDoc(doc(playerDb, path), { count: 1 }))
    }
  })

  it('impide que un jugador cree una compra de otro registrado', async () => {
    await seedSession()
    const playerDb = testEnv.authenticatedContext('player').firestore()
    await assertFails(setDoc(doc(playerDb, 'buyins/other'), buyin({ playerId: 'admin', addedBy: 'player' })))
  })

  it('rechaza montos inv\u00e1lidos y campos inesperados en compras', async () => {
    await seedSession()
    const playerDb = testEnv.authenticatedContext('player').firestore()
    await assertFails(setDoc(doc(playerDb, 'buyins/zero'), buyin({ amount: 0 })))
    await assertFails(setDoc(doc(playerDb, 'buyins/decimal'), buyin({ amount: 10.5 })))
    await assertFails(setDoc(doc(playerDb, 'buyins/extra'), buyin({ role: 'admin' })))
  })

  it('permite a un participante leer las compras creadas por Functions', async () => {
    await seedSession()
    await seed('buyins/confirmed', buyin({ status: 'confirmed', confirmedAt: now }))
    const playerDb = testEnv.authenticatedContext('player').firestore()
    const playerBuyins = query(
      collection(playerDb, 'buyins'),
      where('sessionId', '==', 'session-1'),
      orderBy('createdAt', 'asc')
    )
    await assertSucceeds(getDocs(playerBuyins))
  })

  it('permite consultar únicamente los movimientos propios para estadísticas', async () => {
    await seedSession()
    await seed('buyins/own-stat', buyin({ status: 'confirmed', confirmedAt: now }))
    await seed('buyins/other-stat', buyin({ playerId: 'admin', addedBy: 'admin', status: 'confirmed', confirmedAt: now }))
    await seed('cashouts/own-stat', { sessionId: 'session-1', playerId: 'player', amount: 500, createdAt: now, addedBy: 'admin' })
    await seed('earlyExits/own-stat', { sessionId: 'session-1', playerId: 'player', cashoutAmount: 500, status: 'confirmed', createdAt: now })
    const playerDb = testEnv.authenticatedContext('player').firestore()
    const outsiderDb = testEnv.authenticatedContext('outsider').firestore()

    for (const collectionName of ['buyins', 'cashouts', 'earlyExits']) {
      await assertSucceeds(getDocs(query(collection(playerDb, collectionName), where('playerId', '==', 'player'))))
      await assertFails(getDocs(query(collection(outsiderDb, collectionName), where('playerId', '==', 'player'))))
    }
  })

  it('reserva la resolución de solicitudes a Cloud Functions', async () => {
    await seedSession()
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'buyins/pending'), buyin())
    })
    const playerDb = testEnv.authenticatedContext('player').firestore()
    const adminDb = testEnv.authenticatedContext('admin').firestore()
    await assertFails(updateDoc(doc(playerDb, 'buyins/pending'), { status: 'confirmed', confirmedAt: now }))
    await assertFails(updateDoc(doc(adminDb, 'buyins/pending'), { status: 'confirmed', confirmedAt: now }))
  })

  it('impide alterar el monto al resolver o cancelar una compra', async () => {
    await seedSession()
    await seed('buyins/pending', buyin())
    await seed('buyins/confirmed', buyin({ status: 'confirmed', confirmedAt: now }))
    const adminDb = testEnv.authenticatedContext('admin').firestore()
    await assertFails(updateDoc(doc(adminDb, 'buyins/pending'), { status: 'confirmed', confirmedAt: now, amount: 9999 }))
    await assertFails(updateDoc(doc(adminDb, 'buyins/confirmed'), { status: 'cancelled', cancelReason: '', amount: 9999 }))
    await assertFails(updateDoc(doc(adminDb, 'buyins/confirmed'), { status: 'cancelled', cancelReason: 'Carga duplicada' }))
  })

  it('reserva todos los cambios de cash-outs a Cloud Functions', async () => {
    await seedSession()
    const adminDb = testEnv.authenticatedContext('admin').firestore()
    const playerDb = testEnv.authenticatedContext('player').firestore()
    const cashout = { sessionId: 'session-1', playerId: 'player', amount: 500, createdAt: now, addedBy: 'admin' }
    await assertFails(setDoc(doc(adminDb, 'cashouts/valid'), cashout))
    await assertFails(setDoc(doc(playerDb, 'cashouts/player'), { ...cashout, addedBy: 'player' }))
    await assertFails(setDoc(doc(adminDb, 'cashouts/unknown'), { ...cashout, playerId: 'outsider' }))
    await assertFails(setDoc(doc(adminDb, 'cashouts/decimal'), { ...cashout, amount: 10.5 }))
    await seed('cashouts/valid', cashout)
    await assertFails(updateDoc(doc(adminDb, 'cashouts/valid'), { amount: 9999 }))
    await assertFails(deleteDoc(doc(adminDb, 'cashouts/valid')))
  })

  it('impide borrar cash-outs una vez cerrada la partida', async () => {
    await seedSession({ status: 'closed', closedAt: now })
    await seed('cashouts/closed', { sessionId: 'session-1', playerId: 'player', amount: 500, createdAt: now, addedBy: 'admin' })
    const adminDb = testEnv.authenticatedContext('admin').firestore()
    await assertFails(deleteDoc(doc(adminDb, 'cashouts/closed')))
  })

  it('permite leer salidas y pagos a participantes pero reserva sus cambios a Functions', async () => {
    await seedSession()
    await seed('earlyExits/exit-1', {
      sessionId: 'session-1', playerId: 'player', cashoutAmount: 500, status: 'confirmed', createdAt: now,
    })
    await seed('advancePayments/payment-1', {
      sessionId: 'session-1', fromPlayerId: 'player', toPlayerId: 'admin', amount: 500, status: 'pending', createdAt: now,
    })
    const playerDb = testEnv.authenticatedContext('player').firestore()
    const outsiderDb = testEnv.authenticatedContext('outsider').firestore()
    await assertSucceeds(getDocs(query(
      collection(playerDb, 'earlyExits'),
      where('sessionId', '==', 'session-1'),
      orderBy('createdAt', 'asc')
    )))
    await assertSucceeds(getDoc(doc(playerDb, 'advancePayments/payment-1')))
    await assertFails(getDoc(doc(outsiderDb, 'earlyExits/exit-1')))
    await assertFails(getDoc(doc(outsiderDb, 'advancePayments/payment-1')))
    await assertFails(updateDoc(doc(playerDb, 'earlyExits/exit-1'), { cashoutAmount: 1 }))
    await assertFails(updateDoc(doc(playerDb, 'advancePayments/payment-1'), { status: 'confirmed' }))
  })

  it('exige Functions para registrar y deshacer pagos, incluso a participantes', async () => {
    await seedSession({ status: 'closed', closedAt: now })
    await seed('settlements/pending', {
      sessionId: 'session-1', fromPlayerId: 'player', toPlayerId: 'admin', amount: 100, status: 'pending', createdAt: now,
    })
    const playerDb = testEnv.authenticatedContext('player').firestore()
    const outsiderDb = testEnv.authenticatedContext('outsider').firestore()
    await assertFails(updateDoc(doc(playerDb, 'settlements/pending'), { status: 'paid' }))
    await assertFails(updateDoc(doc(playerDb, 'settlements/pending'), { status: 'pending' }))

    await seed('settlements/second', {
      sessionId: 'session-1', fromPlayerId: 'player', toPlayerId: 'admin', amount: 100, status: 'pending', createdAt: now,
    })
    await assertFails(updateDoc(doc(outsiderDb, 'settlements/second'), { status: 'paid' }))
    await assertFails(updateDoc(doc(playerDb, 'settlements/second'), { status: 'paid', amount: 1 }))
  })

  it('impide que ambos admins eviten el registro de movimientos con una escritura directa', async () => {
    await seedSession({ status: 'closed', closedAt: now, adminId: 'player' })
    await seed('settlements/admin-only', {
      sessionId: 'session-1', fromPlayerId: 'guest-1', toPlayerId: 'guest-2', amount: 100, status: 'pending', createdAt: now,
    })
    const newAdminDb = testEnv.authenticatedContext('player').firestore()
    const oldAdminDb = testEnv.authenticatedContext('admin').firestore()
    await assertFails(updateDoc(doc(newAdminDb, 'settlements/admin-only'), { status: 'paid' }))

    await seed('settlements/old-admin', {
      sessionId: 'session-1', fromPlayerId: 'guest-1', toPlayerId: 'guest-2', amount: 100, status: 'pending', createdAt: now,
    })
    await assertFails(updateDoc(doc(oldAdminDb, 'settlements/old-admin'), { status: 'paid' }))
  })

  it('bloquea cerrar una sesión y crear settlements desde el cliente', async () => {
    await seedSession()
    const adminDb = testEnv.authenticatedContext('admin').firestore()
    await assertFails(updateDoc(doc(adminDb, 'sessions/session-1'), { status: 'closed', closedAt: now }))
    await assertFails(setDoc(doc(adminDb, 'settlements/direct'), {
      sessionId: 'session-1', fromPlayerId: 'player', toPlayerId: 'admin', amount: 100, status: 'pending', createdAt: now,
    }))
  })

  it('permite consultar la cronología solo a miembros y no permite alterarla', async () => {
    await seedSession()
    await seed('sessions/session-1/activity/event-1', { type: 'buyin_created', occurredAt: now, actorId: 'admin', actorName: 'Admin' })
    const memberDb = testEnv.authenticatedContext('player').firestore()
    const adminDb = testEnv.authenticatedContext('admin').firestore()
    const outsiderDb = testEnv.authenticatedContext('outsider').firestore()
    const anonymousDb = testEnv.unauthenticatedContext().firestore()
    await assertSucceeds(getDocs(query(collection(memberDb, 'sessions/session-1/activity'), orderBy('occurredAt', 'desc'))))
    await assertFails(getDoc(doc(outsiderDb, 'sessions/session-1/activity/event-1')))
    await assertFails(getDoc(doc(anonymousDb, 'sessions/session-1/activity/event-1')))
    await assertFails(setDoc(doc(adminDb, 'sessions/session-1/activity/fake'), { actorId: 'player', type: 'settlement_paid', occurredAt: now }))
    await assertFails(updateDoc(doc(adminDb, 'sessions/session-1/activity/event-1'), { actorName: 'Otro' }))
    await assertFails(deleteDoc(doc(memberDb, 'sessions/session-1/activity/event-1')))
  })
})
