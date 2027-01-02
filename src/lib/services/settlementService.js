import { discardRequest, pendingRequest, sendRecoverableRequest } from '../utils/recoverableRequest.js'
import { auth, db, functions } from '../firebase.js'
import { collection, getDocs, query, where, onSnapshot } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { calculateSettlement } from '../utils/settlement.js'

const col = collection(db, 'settlements')

/** @param {Player[]} players @param {Buyin[]} buyins @param {Cashout[]} cashouts @param {EarlyExit[]} earlyExits @param {Payment[]} advancePayments */
export function calculateTransfers(players, buyins, cashouts, earlyExits = [], advancePayments = []) {
  return calculateSettlement(players, buyins, cashouts, earlyExits, advancePayments)
}

/** @param {string} sessionId */
export async function finalizeSession(sessionId) {
  const finalize = httpsCallable(functions, 'finalizeSession')
  const result = await finalize({ sessionId })
  return /** @type {{ transfers: Transfer[] }} */ (result.data).transfers
}

/** @param {string} sessionId */
export async function getSettlements(sessionId) {
  const q = query(col, where('sessionId', '==', sessionId))
  const snap = await getDocs(q)
  return snap.docs.map((d) => /** @type {PaymentRecord} */ ({ ...d.data(), id: d.id }))
}

/** @param {string} sessionId @param {Listener<PaymentRecord[]>} callback @param {ErrorHandler} onError */
export function listenSettlements(sessionId, callback, onError) {
  const q = query(col, where('sessionId', '==', sessionId))
  return onSnapshot(
    q, { includeMetadataChanges: true },
    (snap) => callback(snap.docs.map((d) => /** @type {PaymentRecord} */ ({ ...d.data(), id: d.id })), snap.metadata),
    onError
  )
}

/** @param {string} settlementId */
export async function markAsPaid(settlementId) {
  await httpsCallable(functions, 'setSettlementStatus')({ settlementId, status: 'paid' })
}

/** @param {string} settlementId */
export async function markAsUnpaid(settlementId) {
  await httpsCallable(functions, 'setSettlementStatus')({ settlementId, status: 'pending' })
}

/** @param {string} sessionId */
export async function markAllAsPaid(sessionId) {
  await httpsCallable(functions, 'settleAllPayments')({ sessionId })
}

/** @param {string} sessionId */
const cashKey = (sessionId) => `pokertrack:cash-payment:${auth.currentUser?.uid}:${sessionId}`

/** @param {string} sessionId @returns {CashPayment | null} */
export function pendingCashPayment(sessionId) {
  return pendingRequest(cashKey(sessionId))
}

/** @param {string} sessionId */
export function discardPendingCashPayment(sessionId) {
  discardRequest(cashKey(sessionId))
}

/** @param {CashPayment} payment */
export async function recordSettlementCashPayment(payment) {
  await sendRecoverableRequest(cashKey(payment.sessionId), payment, httpsCallable(functions, 'recordSettlementCashPayment'))
}
