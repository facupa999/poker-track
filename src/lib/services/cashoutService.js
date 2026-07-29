import { db } from '../firebase.js'
import {
  collection,
  addDoc,
  getDocs,
  query,
  where,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore'

const col = collection(db, 'cashouts')

export async function addCashout({ sessionId, playerId, amount, addedBy }) {
  await addDoc(col, {
    sessionId,
    playerId,
    amount,
    createdAt: serverTimestamp(),
    addedBy,
  })
}

export async function getCashouts(sessionId) {
  const q = query(col, where('sessionId', '==', sessionId), orderBy('createdAt', 'asc'))
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}
