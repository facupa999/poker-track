import { db } from '../firebase.js'
import {
  collection,
  addDoc,
  doc,
  updateDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
} from 'firebase/firestore'

const col = collection(db, 'buyins')

export async function addBuyin({ sessionId, playerId, playerDisplayName, amount, addedBy }) {
  const isGuest = !playerId
  await addDoc(col, {
    sessionId,
    playerId,
    playerDisplayName,
    amount,
    createdAt: serverTimestamp(),
    status: isGuest ? 'confirmed' : 'pending',
    confirmedAt: isGuest ? serverTimestamp() : null,
    addedBy,
    cancelReason: null,
  })
}

export async function confirmBuyin(id) {
  await updateDoc(doc(db, 'buyins', id), {
    status: 'confirmed',
    confirmedAt: serverTimestamp(),
  })
}

export async function rejectBuyin(id) {
  await updateDoc(doc(db, 'buyins', id), {
    status: 'rejected',
    confirmedAt: serverTimestamp(),
  })
}

export async function cancelBuyin(id, reason) {
  await updateDoc(doc(db, 'buyins', id), {
    status: 'cancelled',
    cancelReason: reason,
  })
}

export function listenBuyins(sessionId, callback) {
  const q = query(col, where('sessionId', '==', sessionId), orderBy('createdAt', 'asc'))
  return onSnapshot(q, (snap) => {
    const buyins = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
    callback(buyins)
  })
}
