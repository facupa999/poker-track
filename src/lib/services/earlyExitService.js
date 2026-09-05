import { db, functions } from '../firebase.js'
import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'

const exitsCol = collection(db, 'earlyExits')
const paymentsCol = collection(db, 'advancePayments')

function listenBySession(col, sessionId, callback, onError) {
  const q = query(col, where('sessionId', '==', sessionId), orderBy('createdAt', 'asc'))
  return onSnapshot(q, (snap) => callback(snap.docs.map((item) => ({ id: item.id, ...item.data() }))), onError)
}

async function call(name, data) {
  const result = await httpsCallable(functions, name)(data)
  return result.data
}

export const listenEarlyExits = (sessionId, callback, onError) =>
  listenBySession(exitsCol, sessionId, callback, onError)

export const listenAdvancePayments = (sessionId, callback, onError) =>
  listenBySession(paymentsCol, sessionId, callback, onError)

export const requestEarlyExit = (data) => call('requestEarlyExit', data)
export const resolveEarlyExit = (data) => call('resolveEarlyExit', data)
export const correctEarlyExit = (data) => call('correctEarlyExit', data)
export const recordAdvancePayment = (data) => call('recordAdvancePayment', data)
export const resolveAdvancePayment = (data) => call('resolveAdvancePayment', data)
export const correctAdvancePayment = (data) => call('correctAdvancePayment', data)
export const reactivatePlayer = (data) => call('reactivatePlayer', data)
