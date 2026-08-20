import { db, functions } from '../firebase.js'
import { collection, getDocs, query, where, orderBy, onSnapshot } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'

const col = collection(db, 'cashouts')

export async function replaceCashouts({ sessionId, amounts }) {
  const replace = httpsCallable(functions, 'replaceCashouts')
  const result = await replace({ sessionId, amounts })
  return result.data
}

export async function getCashouts(sessionId) {
  const q = query(col, where('sessionId', '==', sessionId), orderBy('createdAt', 'asc'))
  const snap = await getDocs(q)
  return snap.docs.map((item) => ({ id: item.id, ...item.data() }))
}

export function listenCashouts(sessionId, callback, onError) {
  const q = query(col, where('sessionId', '==', sessionId), orderBy('createdAt', 'asc'))
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((item) => ({ id: item.id, ...item.data() }))),
    onError
  )
}
