import { db, functions } from '../firebase.js'
import { collection, getDocs, query, where, orderBy, onSnapshot } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'

const col = collection(db, 'cashouts')

/** @param {{sessionId: string, amounts: Record<string, number>}} options */
export async function replaceCashouts({ sessionId, amounts }) {
  const replace = httpsCallable(functions, 'replaceCashouts')
  const result = await replace({ sessionId, amounts })
  return result.data
}

/** @param {string} sessionId */
export async function getCashouts(sessionId) {
  const q = query(col, where('sessionId', '==', sessionId), orderBy('createdAt', 'asc'))
  const snap = await getDocs(q)
  return snap.docs.map((item) => /** @type {Cashout & {id: string}} */ ({ ...item.data(), id: item.id }))
}

/** @param {string} sessionId @param {Listener<Cashout[]>} callback @param {ErrorHandler} onError */
export function listenCashouts(sessionId, callback, onError) {
  const q = query(col, where('sessionId', '==', sessionId), orderBy('createdAt', 'asc'))
  return onSnapshot(
    q, { includeMetadataChanges: true },
    (snap) => callback(snap.docs.map((item) => /** @type {Cashout & {id: string}} */ ({ ...item.data(), id: item.id })), snap.metadata),
    onError
  )
}
