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

function validAmount(amount) {
  return Number.isSafeInteger(amount) && amount > 0
}

async function createBuyin({ sessionId, playerId, playerDisplayName, amount, addedBy, status }) {
  if (!validAmount(amount)) throw new Error('El monto debe ser un número entero mayor a cero')
  await addDoc(col, {
    sessionId,
    playerId,
    playerDisplayName,
    amount,
    createdAt: serverTimestamp(),
    status,
    confirmedAt: status === 'confirmed' ? serverTimestamp() : null,
    addedBy,
    cancelReason: null,
  })
}

export function createPlayerBuyin({ sessionId, playerId, playerDisplayName, amount, isAdmin }) {
  return createBuyin({
    sessionId,
    playerId,
    playerDisplayName,
    amount,
    addedBy: playerId,
    status: isAdmin ? 'confirmed' : 'pending',
  })
}

export function createGuestBuyin({ sessionId, playerId, playerDisplayName, amount, adminId }) {
  return createBuyin({
    sessionId,
    playerId,
    playerDisplayName,
    amount,
    addedBy: adminId,
    status: 'confirmed',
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
