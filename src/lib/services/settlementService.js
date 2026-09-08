import { db, functions } from '../firebase.js'
import { collection, getDocs, query, where, onSnapshot } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { calculateSettlement } from '../utils/settlement.js'

const col = collection(db, 'settlements')

export function calculateTransfers(players, buyins, cashouts, earlyExits = [], advancePayments = []) {
  return calculateSettlement(players, buyins, cashouts, earlyExits, advancePayments)
}

export async function finalizeSession(sessionId) {
  const finalize = httpsCallable(functions, 'finalizeSession')
  const result = await finalize({ sessionId })
  return result.data.transfers
}

export async function getSettlements(sessionId) {
  const q = query(col, where('sessionId', '==', sessionId))
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

export function listenSettlements(sessionId, callback, onError) {
  const q = query(col, where('sessionId', '==', sessionId))
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onError
  )
}

export async function markAsPaid(settlementId) {
  await httpsCallable(functions, 'setSettlementStatus')({ settlementId, status: 'paid' })
}

export async function markAsUnpaid(settlementId) {
  await httpsCallable(functions, 'setSettlementStatus')({ settlementId, status: 'pending' })
}
