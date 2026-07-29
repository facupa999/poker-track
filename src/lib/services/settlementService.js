import { db } from '../firebase.js'
import { collection, getDocs, addDoc, doc, updateDoc, query, where, serverTimestamp } from 'firebase/firestore'
import { calculateSettlement } from '../utils/settlement.js'
import { getCashouts } from './cashoutService.js'

const col = collection(db, 'settlements')

export function calculateTransfers(players, buyins, cashouts) {
  return calculateSettlement(players, buyins, cashouts)
}

export async function saveSettlements(sessionId, transfers) {
  const promises = transfers.map((t) =>
    addDoc(col, {
      sessionId,
      fromPlayerId: t.from,
      toPlayerId: t.to,
      amount: t.amount,
      status: 'pending',
      createdAt: serverTimestamp(),
    })
  )
  await Promise.all(promises)
}

export async function getSettlements(sessionId) {
  const q = query(col, where('sessionId', '==', sessionId))
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

export async function markAsPaid(settlementId) {
  await updateDoc(doc(db, 'settlements', settlementId), { status: 'paid' })
}
