import { FieldPath } from 'firebase-admin/firestore'
import { confirmedContribution, currentAdminId, playerState, sessionStage } from './finance.js'
import { totalPlayerResults } from './playerResults.js'
import { prepareResultIndex } from './resultIndex.js'
import { filterMonthlyResults, sessionDateKey, summarizePlayerResults } from './resultStats.js'
import { playerKey } from './sessionPlayers.js'

// The Admin SDK skips Firestore Rules, so every query here has to start from the
// account and check its membership. The global admin role grants nothing extra.

const stages = { active: 'en juego', cashout: 'contando fichas', settlement: 'por cerrar' }
const statuses = { active: 'abierta', closed: 'cerrada', unrecorded: 'cerrada sin fichas finales', cancelled: 'anulada' }
const paymentStatuses = { pending: 'pendiente', paid: 'pagado' }
// The group settles in person and forgets to mark it, so a day later it is an oversight.
const overADayAgo = (time) => Boolean(time) && Date.now() - time.toMillis() > 24 * 60 * 60 * 1000
const plain = (text) => String(text || '').normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-AR').trim()
const isMember = (session, uid) => (session.playerIds || []).includes(uid) || session.createdBy === uid
const playerName = (session, id) => (session.players || []).find((player) => playerKey(player) === id)?.displayName || 'Jugador'

function resultRow(row) {
  return {
    id: row.sessionId, fecha: sessionDateKey(row.closedAt) || null, partida: row.sessionName,
    lugar: row.sessionLocation || null, mesa: row.groupName || null, jugadores: row.players,
    compras: row.buyins, fichas_finales: row.cashouts, resultado: row.net,
  }
}

export async function playerResults(db, uid, { desde: from, hasta: to, mesa, limite }) {
  while (!(await prepareResultIndex(db, uid)).ready);
  let months = db.collection('users').doc(uid).collection('resultMonths')
  if (from || to) {
    months = months.where(FieldPath.documentId(), '>=', from?.slice(0, 7) || '0001-01')
      .where(FieldPath.documentId(), '<=', to?.slice(0, 7) || '9999-12')
  }
  const all = filterMonthlyResults((await months.get()).docs.map((doc) => doc.data()), { from, to })
  const search = plain(mesa)
  const rows = search
    ? all.filter((row) => [row.groupName, row.sessionLocation, row.sessionName].some((name) => plain(name).includes(search)))
    : all
  const summary = summarizePlayerResults(rows)
  const byNet = [...rows].sort((a, b) => b.net - a.net)
  return {
    resumen: {
      partidas: summary.sessionsPlayed, partidas_ganadas: summary.profitableSessions,
      total_compras: summary.totalBuyins, total_fichas_finales: summary.totalCashouts,
      resultado_total: summary.totalNet, resultado_mediano: summary.medianNet,
      mejor_partida: byNet.length ? resultRow(byNet[0]) : null,
      peor_partida: byNet.length ? resultRow(byNet.at(-1)) : null,
    },
    partidas: rows.slice(0, limite).map(resultRow),
    partidas_sin_mostrar: Math.max(0, rows.length - limite),
  }
}

export async function pendingPayments(db, uid) {
  const pending = (field) => db.collection('settlements').where(field, '==', uid).where('status', '==', 'pending').get()
  const [owed, receivable] = await Promise.all([pending('fromPlayerId'), pending('toPlayerId')])
  const payments = [...owed.docs, ...receivable.docs].map((doc) => doc.data())
  const ids = [...new Set(payments.map((payment) => payment.sessionId))]
  const snapshots = ids.length ? await db.getAll(...ids.map((id) => db.collection('sessions').doc(id))) : []
  const sessions = new Map(snapshots.map((snapshot) => [snapshot.id, snapshot.data()]))
  const rows = (docs, otherField) => docs.map((doc) => doc.data()).flatMap((payment) => {
    const session = sessions.get(payment.sessionId)
    if (!session || !isMember(session, uid)) return []
    return [{
      jugador: playerName(session, payment[otherField]), monto: payment.amount,
      partida: session.name || 'Partida sin nombre', fecha: sessionDateKey(session.closedAt) || null,
      partida_id: payment.sessionId, probablemente_ya_saldado: overADayAgo(session.closedAt),
    }]
  })
  const debo = rows(owed.docs, 'toPlayerId')
  const deben = rows(receivable.docs, 'fromPlayerId')
  const total = (items) => items.reduce((sum, item) => sum + item.monto, 0)
  return { debo, total_que_debo: total(debo), me_deben: deben, total_que_me_deben: total(deben) }
}

async function describeSession(db, uid, id, session) {
  const [buyins, cashouts, exits, settlements] = await Promise.all(
    ['buyins', 'cashouts', 'earlyExits', 'settlements'].map(async (name) =>
      (await db.collection(name).where('sessionId', '==', id).get()).docs.map((doc) => doc.data()))
  )
  const closed = session.status === 'closed'
  const totals = totalPlayerResults(buyins, cashouts, exits)
  return {
    id, partida: session.name || 'Partida sin nombre', lugar: session.location || null, mesa: session.groupName || null,
    estado: statuses[session.status] || session.status,
    etapa: session.status === 'active' ? stages[sessionStage(session)] || sessionStage(session) : null,
    fecha: sessionDateKey(session.closedAt || session.createdAt) || null,
    probablemente_ya_termino: session.status === 'active' && overADayAgo(session.createdAt),
    admin: session.adminDisplayName || playerName(session, currentAdminId(session)),
    pozo: buyins.reduce((sum, buyin) => sum + confirmedContribution(buyin), 0),
    jugadores: (session.players || []).map((player) => {
      const key = playerKey(player)
      const total = totals.get(key) || { buyins: 0, cashouts: 0 }
      // Until the table closes only someone who already left has a result.
      // A game closed without final chips has none.
      const departed = playerState(player) === 'departed'
      const known = closed || (departed && session.status === 'active')
      return {
        nombre: player.displayName, soy_yo: player.userId === uid, asiento: player.seatNumber ?? null,
        se_retiro: departed, compras: total.buyins,
        fichas_finales: known ? total.cashouts : null,
        resultado: known ? total.cashouts - total.buyins : null,
      }
    }),
    compras_pendientes: buyins.filter((buyin) => buyin.status === 'pending')
      .map((buyin) => ({ jugador: playerName(session, buyin.playerId), monto: buyin.amount })),
    pagos: closed ? settlements.map((payment) => ({
      de: playerName(session, payment.fromPlayerId), a: playerName(session, payment.toPlayerId), monto: payment.amount,
      estado: paymentStatuses[payment.status] || payment.status,
    })) : [],
  }
}

export async function activeSessions(db, uid) {
  const snapshot = await db.collection('sessions').where('playerIds', 'array-contains', uid)
    .where('status', '==', 'active').orderBy('createdAt', 'desc').limit(5).get()
  return { partidas: await Promise.all(snapshot.docs.map((doc) => describeSession(db, uid, doc.id, doc.data()))) }
}

/** Unknown and foreign sessions look the same, so an id reveals nothing. */
export async function sessionDetail(db, uid, id) {
  const session = (await db.collection('sessions').doc(id).get()).data()
  return session && isMember(session, uid) ? describeSession(db, uid, id, session) : null
}
