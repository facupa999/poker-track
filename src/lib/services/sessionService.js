import { db } from '../firebase.js'
import {
  collection,
  addDoc,
  getDoc,
  getDocs,
  doc,
  updateDoc,
  query,
  where,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore'

const col = collection(db, 'sessions')

export async function createSession({ name, createdBy, players }) {
  const playerIds = [...new Set([...players.filter((p) => p.userId).map((p) => p.userId), createdBy])]
  const playerKeys = players.map((p) => p.userId || p.playerId || p.displayName)
  const ref = await addDoc(col, {
    name: name || '',
    createdAt: serverTimestamp(),
    closedAt: null,
    status: 'active',
    createdBy,
    players,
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
  const q = query(
    col,
    where('playerIds', 'array-contains', userId),
    where('status', '==', 'active'),
    orderBy('createdAt', 'desc')
  )
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

export async function getHistory(userId) {
  const q = query(
    col,
    where('playerIds', 'array-contains', userId),
    where('status', '==', 'closed'),
    orderBy('createdAt', 'desc')
  )
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

export async function closeSession(id) {
  await updateDoc(doc(db, 'sessions', id), {
    status: 'closed',
    closedAt: serverTimestamp(),
  })
}
