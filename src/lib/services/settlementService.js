import { db } from '../firebase.js'
import { collection, getDocs, doc, updateDoc, query, where, serverTimestamp, runTransaction } from 'firebase/firestore'
import { calculateSettlement } from '../utils/settlement.js'

const col = collection(db, 'settlements')

export function calculateTransfers(players, buyins, cashouts) {
  return calculateSettlement(players, buyins, cashouts)
}

export async function finalizeSession(sessionId) {
  const sessionRef = doc(db, 'sessions', sessionId)
  const buyinsQuery = query(collection(db, 'buyins'), where('sessionId', '==', sessionId))
  const cashoutsQuery = query(collection(db, 'cashouts'), where('sessionId', '==', sessionId))

  return runTransaction(db, async (transaction) => {
    const sessionSnap = await transaction.get(sessionRef)
    if (!sessionSnap.exists() || sessionSnap.data().status !== 'active') {
      throw new Error('La partida ya fue cerrada o no existe')
    }

    const [buyinsSnap, cashoutsSnap] = await Promise.all([
      transaction.get(buyinsQuery),
      transaction.get(cashoutsQuery),
    ])
    const buyins = buyinsSnap.docs.map((item) => item.data())
    const cashouts = cashoutsSnap.docs.map((item) => item.data())

    if (buyins.some((buyin) => buyin.status === 'pending')) {
      throw new Error('Hay compras pendientes de confirmar')
    }

    const confirmedBuyins = buyins
      .filter((buyin) => buyin.status === 'confirmed')
      .reduce((sum, buyin) => sum + buyin.amount, 0)
    const totalCashouts = cashouts.reduce((sum, cashout) => sum + cashout.amount, 0)
    if (Math.abs(confirmedBuyins - totalCashouts) > 0.001) {
      throw new Error('El total de cash-outs debe coincidir con el pozo confirmado')
    }

    const transfers = calculateSettlement(sessionSnap.data().players, buyins, cashouts)
    for (const transfer of transfers) {
      transaction.set(doc(col), {
        sessionId,
        fromPlayerId: transfer.from,
        toPlayerId: transfer.to,
        amount: transfer.amount,
        status: 'pending',
        createdAt: serverTimestamp(),
      })
    }
    transaction.update(sessionRef, {
      status: 'closed',
      closedAt: serverTimestamp(),
    })

    return transfers
  })
}

export async function getSettlements(sessionId) {
  const q = query(col, where('sessionId', '==', sessionId))
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

export async function markAsPaid(settlementId) {
  await updateDoc(doc(db, 'settlements', settlementId), { status: 'paid' })
}
