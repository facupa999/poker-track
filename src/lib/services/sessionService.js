import { db } from '../firebase.js'
import {
  collection,
  addDoc,
  getDoc,
  getDocs,
  doc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
} from 'firebase/firestore'

const col = collection(db, 'sessions')

export async function createSession({ name, createdBy, adminDisplayName, players }) {
  const creator = { userId: createdBy, displayName: adminDisplayName || 'Jugador' }
  const sessionPlayers = [creator, ...players.filter((player) => player.userId !== createdBy)]
  const playerIds = [...new Set(sessionPlayers.filter((p) => p.userId).map((p) => p.userId))]
  const playerKeys = sessionPlayers.map((p) => p.userId || p.playerId || p.displayName)
  const ref = await addDoc(col, {
    name: name || '',
    createdAt: serverTimestamp(),
    closedAt: null,
    status: 'active',
    createdBy,
    adminDisplayName: adminDisplayName || 'Jugador',
    players: sessionPlayers,
    playerIds,
    playerKeys,
    totalPot: 0,
  })
  return ref.id
}

export async function getSession(id) {
  const snap = await getDoc(doc(db, 'sessions', id))
  return snap.exists() ? { id: snap.id, ...snap.data() } : null
}

export async function getActiveSessions(userId) {
  const q = activeSessionsQuery(userId)
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

function activeSessionsQuery(userId) {
  return query(
    col,
    where('playerIds', 'array-contains', userId),
    where('status', '==', 'active'),
    orderBy('createdAt', 'desc')
  )
}

export async function getHistory(userId) {
  const q = historyQuery(userId)
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

function historyQuery(userId) {
  return query(
    col,
    where('playerIds', 'array-contains', userId),
    where('status', '==', 'closed'),
    orderBy('createdAt', 'desc')
  )
}

export function listenSession(id, callback) {
  return onSnapshot(doc(db, 'sessions', id), (snap) => {
    callback(snap.exists() ? { id: snap.id, ...snap.data() } : null)
  })
}

export function listenActiveSessions(userId, callback, onError) {
  return onSnapshot(
    activeSessionsQuery(userId),
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onError
  )
}

export function listenHistory(userId, callback, onError) {
  return onSnapshot(
    historyQuery(userId),
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onError
  )
}
