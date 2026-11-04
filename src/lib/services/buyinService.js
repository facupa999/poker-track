import { db, functions } from '../firebase.js'
import { collection, query, where, orderBy, onSnapshot } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'

const col = collection(db, 'buyins')

function callCreateBuyin(data) {
  return httpsCallable(functions, 'createBuyin')(data)
}

export function createPlayerBuyin({ sessionId, amount }) {
  return callCreateBuyin({ sessionId, amount })
}

export function createAdminBuyin({ sessionId, playerId, amount }) {
  return callCreateBuyin({ sessionId, playerId, amount })
}

export function confirmBuyin(id) {
  return httpsCallable(functions, 'resolveBuyin')({ buyinId: id, decision: 'confirmed' })
}

export function rejectBuyin(id) {
  return httpsCallable(functions, 'resolveBuyin')({ buyinId: id, decision: 'rejected' })
}

export function cancelBuyin(id, reason) {
  return httpsCallable(functions, 'cancelBuyin')({ buyinId: id, reason })
}

export function resolveBuyinCancellation(buyinId, accept) {
  return httpsCallable(functions, 'cancelBuyin')({ buyinId, decision: accept ? 'approve' : 'reject' })
}

export function listenBuyins(sessionId, callback, onError) {
  const q = query(col, where('sessionId', '==', sessionId), orderBy('createdAt', 'asc'))
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((item) => ({ id: item.id, ...item.data() }))),
    onError
  )
}
