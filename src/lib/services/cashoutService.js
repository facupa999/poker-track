import { db } from '../firebase.js'
import {
  collection,
  doc,
  getDocs,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore'

const col = collection(db, 'cashouts')

export async function replaceCashouts({ sessionId, players, amounts, addedBy }) {
  const existing = await getCashouts(sessionId)
  const batch = writeBatch(db)

  for (const cashout of existing) {
    batch.delete(doc(db, 'cashouts', cashout.id))
  }

  for (const player of players) {
    const playerId = player.userId || player.playerId || player.displayName
    const amount = Number(amounts[playerId])
    if (amount > 0) {
      const ref = doc(col)
      batch.set(ref, {
        sessionId,
        playerId,
        amount,
        createdAt: serverTimestamp(),
        addedBy,
      })
    }
  }

  await batch.commit()
}

export async function getCashouts(sessionId) {
  const q = query(col, where('sessionId', '==', sessionId), orderBy('createdAt', 'asc'))
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

export function listenCashouts(sessionId, callback) {
  const q = query(col, where('sessionId', '==', sessionId), orderBy('createdAt', 'asc'))
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  })
}
