import { auth, db, functions } from '../firebase.js'
import { collection, query, where, orderBy, onSnapshot } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { discardRequest, pendingRequest, sendRecoverableRequest } from '../utils/recoverableRequest.js'

const col = collection(db, 'buyins')

/** @param {string} sessionId */
const requestKey = (sessionId) => `pokertrack:buyin:${auth.currentUser?.uid}:${sessionId}`

/** @param {{sessionId: string, playerId?: string, amount: number}} data */
function callCreateBuyin(data) {
  return sendRecoverableRequest(requestKey(data.sessionId), data, httpsCallable(functions, 'createBuyin'))
}

/** @param {string} sessionId */
export function getPendingBuyin(sessionId) {
  return pendingRequest(requestKey(sessionId))
}

/** @param {string} sessionId */
export function discardPendingBuyin(sessionId) {
  discardRequest(requestKey(sessionId))
}

/** @param {string} sessionId */
export async function retryPendingBuyin(sessionId) {
  const data = getPendingBuyin(sessionId)
  if (!data) throw new Error('Ya no hay una compra pendiente para verificar.')
  return callCreateBuyin(data)
}

/** @param {{sessionId: string, amount: number}} options */
export function createPlayerBuyin({ sessionId, amount }) {
  return callCreateBuyin({ sessionId, amount })
}

/** @param {{sessionId: string, playerId: string, amount: number}} options */
export function createAdminBuyin({ sessionId, playerId, amount }) {
  return callCreateBuyin({ sessionId, playerId, amount })
}

/** @param {string} id */
export function confirmBuyin(id) {
  return httpsCallable(functions, 'resolveBuyin')({ buyinId: id, decision: 'confirmed' })
}

/** @param {string} id */
export function rejectBuyin(id) {
  return httpsCallable(functions, 'resolveBuyin')({ buyinId: id, decision: 'rejected' })
}

/** @param {string} id @param {string} reason */
export function cancelBuyin(id, reason) {
  return httpsCallable(functions, 'cancelBuyin')({ buyinId: id, reason })
}

/** @param {string} buyinId @param {boolean} accept */
export function resolveBuyinCancellation(buyinId, accept) {
  return httpsCallable(functions, 'cancelBuyin')({ buyinId, decision: accept ? 'approve' : 'reject' })
}

/** @param {string} sessionId @param {Listener<(Buyin & {id: string})[]>} callback @param {ErrorHandler} onError */
export function listenBuyins(sessionId, callback, onError) {
  const q = query(col, where('sessionId', '==', sessionId), orderBy('createdAt', 'asc'))
  return onSnapshot(
    q, { includeMetadataChanges: true },
    (snap) => callback(snap.docs.map((item) => /** @type {Buyin & { id: string }} */ ({ ...item.data(), id: item.id })), snap.metadata),
    onError
  )
}
