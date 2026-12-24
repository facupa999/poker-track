import { db, functions } from '../firebase.js'
import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'

const exitsCol = collection(db, 'earlyExits')
const paymentsCol = collection(db, 'advancePayments')

/** @template T @param {import('firebase/firestore').CollectionReference} col @param {string} sessionId @param {Listener<T[]>} callback @param {ErrorHandler} onError */
function listenBySession(col, sessionId, callback, onError) {
  const q = query(col, where('sessionId', '==', sessionId), orderBy('createdAt', 'asc'))
  return onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
    callback(snap.docs.map((item) => /** @type {T} */ ({ ...item.data(), id: item.id })), snap.metadata)
  }, onError)
}

/** @param {string} name @param {object} data */
async function call(name, data) {
  const result = await httpsCallable(functions, name)(data)
  return result.data
}

/** @param {string} sessionId @param {Listener<ExitRecord[]>} callback @param {ErrorHandler} onError */
export const listenEarlyExits = (sessionId, callback, onError) =>
  listenBySession(exitsCol, sessionId, callback, onError)

/** @param {string} sessionId @param {Listener<PaymentRecord[]>} callback @param {ErrorHandler} onError */
export const listenAdvancePayments = (sessionId, callback, onError) =>
  listenBySession(paymentsCol, sessionId, callback, onError)

/** @param {{sessionId: string, playerId: string, cashoutAmount: number}} data */
export const requestEarlyExit = (data) => call('requestEarlyExit', data)
/** @param {{exitId: string, decision: string}} data */
export const resolveEarlyExit = (data) => call('resolveEarlyExit', data)
/** @param {{exitId: string, cashoutAmount: number, reason: string}} data */
export const correctEarlyExit = (data) => call('correctEarlyExit', data)
/** @param {{exitId: string, toPlayerId: string}} data */
export const recordAdvancePayment = (data) => call('recordAdvancePayment', data)
/** @param {{paymentId: string, decision: string}} data */
export const resolveAdvancePayment = (data) => call('resolveAdvancePayment', data)
/** @param {{paymentId: string, toPlayerId: string, reason: string}} data */
export const correctAdvancePayment = (data) => call('correctAdvancePayment', data)
/** @param {{sessionId: string, playerId: string}} data */
export const reactivatePlayer = (data) => call('reactivatePlayer', data)
