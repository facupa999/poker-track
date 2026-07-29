import { getDocs, collection, query, where } from 'firebase/firestore'
import { db } from '../firebase.js'

const sessionsCol = collection(db, 'sessions')
const buyinsCol = collection(db, 'buyins')
const cashoutsCol = collection(db, 'cashouts')

export async function getPlayerStats(userId) {
  const q = query(
    sessionsCol,
    where('playerIds', 'array-contains', userId),
    where('status', '==', 'closed'),
  )
  const snap = await getDocs(q)
  const sessions = snap.docs.map((d) => ({ id: d.id, ...d.data() }))

  const results = []
  let totalBuyins = 0
  let totalCashouts = 0
  let profitableSessions = 0

  for (const s of sessions) {
    const [buyins, cashouts] = await Promise.all([
      getDocs(query(buyinsCol, where('sessionId', '==', s.id))),
      getDocs(query(cashoutsCol, where('sessionId', '==', s.id))),
    ])

    const buyinList = buyins.docs.map((d) => ({ id: d.id, ...d.data() }))
    const cashoutList = cashouts.docs.map((d) => ({ id: d.id, ...d.data() }))

    const playerBuyins = buyinList
      .filter((b) => (b.playerId === userId || b.playerId === s.players.find((p) => p.userId === userId)?.displayName) && b.status !== 'cancelled')
      .reduce((s, b) => s + b.amount, 0)

    const playerCashouts = cashoutList
      .filter((c) => c.playerId === userId || c.playerId === s.players.find((p) => p.userId === userId)?.displayName)
      .reduce((s, c) => s + c.amount, 0)

    const net = playerCashouts - playerBuyins

    if (net > 0) profitableSessions++

    totalBuyins += playerBuyins
    totalCashouts += playerCashouts

    results.push({
      sessionId: s.id,
      sessionName: s.name || 'Partida sin nombre',
      closedAt: s.closedAt,
      players: s.players.length,
      buyins: playerBuyins,
      cashouts: playerCashouts,
      net,
    })
  }

  const totalNet = totalCashouts - totalBuyins

  return {
    sessions: results,
    totalBuyins,
    totalCashouts,
    totalNet,
    sessionsPlayed: sessions.length,
    profitableSessions,
  }
}
