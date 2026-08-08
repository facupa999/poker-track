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
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore'

let testEnv
const now = Timestamp.fromMillis(1_700_000_000_000)
const session = {
  name: 'Prueba', createdAt: now, closedAt: null, status: 'active', createdBy: 'admin',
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
    await assertFails(setDoc(doc(playerDb, 'publicProfiles/other'), { displayName: 'Otro' }))
    await assertFails(setDoc(doc(playerDb, 'publicProfiles/player'), { displayName: '' }))
    await assertFails(setDoc(doc(playerDb, 'publicProfiles/player'), { displayName: 'Jugador', email: 'private@example.com' }))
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

  it('valida estrictamente la creaci\u00f3n de una partida', async () => {
    const adminDb = testEnv.authenticatedContext('admin').firestore()
    await assertSucceeds(setDoc(doc(adminDb, 'sessions/valid'), session))
    await assertFails(setDoc(doc(adminDb, 'sessions/spoofed'), { ...session, createdBy: 'player' }))
    await assertFails(setDoc(doc(adminDb, 'sessions/pot'), { ...session, totalPot: 100 }))
    await assertFails(setDoc(doc(adminDb, 'sessions/extra'), { ...session, privateToken: 'secret' }))
  })

  it('permite al jugador crear únicamente su propia solicitud', async () => {
    await seedSession()
    const playerDb = testEnv.authenticatedContext('player').firestore()
    await assertSucceeds(setDoc(doc(playerDb, 'buyins/own'), buyin()))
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

  it('permite al admin registrar una compra confirmada de invitado', async () => {
    await seedSession()
    const adminDb = testEnv.authenticatedContext('admin').firestore()
    await assertSucceeds(setDoc(doc(adminDb, 'buyins/guest'), buyin({
      playerId: 'guest-1', playerDisplayName: 'Invitado', addedBy: 'admin', status: 'confirmed', confirmedAt: now,
    })))
  })

  it('permite al admin confirmar una solicitud y no al jugador', async () => {
    await seedSession()
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'buyins/pending'), buyin())
    })
    const playerDb = testEnv.authenticatedContext('player').firestore()
    const adminDb = testEnv.authenticatedContext('admin').firestore()
    await assertFails(updateDoc(doc(playerDb, 'buyins/pending'), { status: 'confirmed', confirmedAt: now }))
    await assertSucceeds(updateDoc(doc(adminDb, 'buyins/pending'), { status: 'confirmed', confirmedAt: now }))
  })

  it('impide alterar el monto al resolver o cancelar una compra', async () => {
    await seedSession()
    await seed('buyins/pending', buyin())
    await seed('buyins/confirmed', buyin({ status: 'confirmed', confirmedAt: now }))
    const adminDb = testEnv.authenticatedContext('admin').firestore()
    await assertFails(updateDoc(doc(adminDb, 'buyins/pending'), { status: 'confirmed', confirmedAt: now, amount: 9999 }))
    await assertFails(updateDoc(doc(adminDb, 'buyins/confirmed'), { status: 'cancelled', cancelReason: '', amount: 9999 }))
    await assertSucceeds(updateDoc(doc(adminDb, 'buyins/confirmed'), { status: 'cancelled', cancelReason: 'Carga duplicada' }))
  })

  it('reserva los cash-outs al admin y a jugadores conocidos', async () => {
    await seedSession()
    const adminDb = testEnv.authenticatedContext('admin').firestore()
    const playerDb = testEnv.authenticatedContext('player').firestore()
    const cashout = { sessionId: 'session-1', playerId: 'player', amount: 500, createdAt: now, addedBy: 'admin' }
    await assertSucceeds(setDoc(doc(adminDb, 'cashouts/valid'), cashout))
    await assertFails(setDoc(doc(playerDb, 'cashouts/player'), { ...cashout, addedBy: 'player' }))
    await assertFails(setDoc(doc(adminDb, 'cashouts/unknown'), { ...cashout, playerId: 'outsider' }))
    await assertFails(setDoc(doc(adminDb, 'cashouts/decimal'), { ...cashout, amount: 10.5 }))
    await assertFails(updateDoc(doc(adminDb, 'cashouts/valid'), { amount: 9999 }))
  })

  it('impide borrar cash-outs una vez cerrada la partida', async () => {
    await seedSession({ status: 'closed', closedAt: now })
    await seed('cashouts/closed', { sessionId: 'session-1', playerId: 'player', amount: 500, createdAt: now, addedBy: 'admin' })
    const adminDb = testEnv.authenticatedContext('admin').firestore()
    await assertFails(deleteDoc(doc(adminDb, 'cashouts/closed')))
  })

  it('s\u00f3lo permite a participantes marcar una liquidaci\u00f3n como pagada', async () => {
    await seedSession({ status: 'closed', closedAt: now })
    await seed('settlements/pending', {
      sessionId: 'session-1', fromPlayerId: 'player', toPlayerId: 'admin', amount: 100, status: 'pending', createdAt: now,
    })
    const playerDb = testEnv.authenticatedContext('player').firestore()
    const outsiderDb = testEnv.authenticatedContext('outsider').firestore()
    await assertSucceeds(updateDoc(doc(playerDb, 'settlements/pending'), { status: 'paid' }))

    await seed('settlements/second', {
      sessionId: 'session-1', fromPlayerId: 'player', toPlayerId: 'admin', amount: 100, status: 'pending', createdAt: now,
    })
    await assertFails(updateDoc(doc(outsiderDb, 'settlements/second'), { status: 'paid' }))
    await assertFails(updateDoc(doc(playerDb, 'settlements/second'), { status: 'paid', amount: 1 }))
  })

  it('bloquea cerrar una sesión y crear settlements desde el cliente', async () => {
    await seedSession()
    const adminDb = testEnv.authenticatedContext('admin').firestore()
    await assertFails(updateDoc(doc(adminDb, 'sessions/session-1'), { status: 'closed', closedAt: now }))
    await assertFails(setDoc(doc(adminDb, 'settlements/direct'), {
      sessionId: 'session-1', fromPlayerId: 'player', toPlayerId: 'admin', amount: 100, status: 'pending', createdAt: now,
    }))
  })
})
