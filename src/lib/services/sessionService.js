import { db, functions } from '../firebase.js'
import {
  collection,
  getDoc,
  getDocs,
  doc,
  query,
  where,
  orderBy,
  onSnapshot,
  limit,
} from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'

const col = collection(db, 'sessions')

export async function createSession({ hostName, players }) {
  const create = httpsCallable(functions, 'createSession')
  const result = await create({ hostName, players })
  return result.data.sessionId
}

export async function addPlayersToSession({ sessionId, players }) {
  const addPlayers = httpsCallable(functions, 'addPlayersToSession')
  const result = await addPlayers({ sessionId, players })
  return result.data.added
}

export async function transferSessionAdmin({ sessionId, newAdminId }) {
  const transfer = httpsCallable(functions, 'transferSessionAdmin')
  const result = await transfer({ sessionId, newAdminId })
  return result.data
}

export async function setSessionStage({ sessionId, stage, draftEdits }) {
  const updateStage = httpsCallable(functions, 'setSessionStage')
  const result = await updateStage({ sessionId, stage, ...(draftEdits === undefined ? {} : { draftEdits }) })
  return result.data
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
    orderBy('closedAt', 'desc')
  )
}

export function listenSession(id, callback, onError) {
  return onSnapshot(
    doc(db, 'sessions', id),
    (snap) => callback(snap.exists() ? { id: snap.id, ...snap.data() } : null),
    onError
  )
}

export function listenActiveSessions(userId, callback, onError) {
  return onSnapshot(
    activeSessionsQuery(userId),
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onError
  )
}

export function listenHistory(userId, callback, onError, resultLimit = 25) {
  return onSnapshot(
    query(historyQuery(userId), limit(resultLimit + 1)),
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onError
  )
}
