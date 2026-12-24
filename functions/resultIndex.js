import { FieldPath, FieldValue } from 'firebase-admin/firestore'
import { totalPlayerResults } from './playerResults.js'

const monthFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit',
})

function monthRef(db, uid, closedAt) {
  const month = closedAt ? monthFormat.format(closedAt.toDate()) : 'undated'
  return db.collection('users').doc(uid).collection('resultMonths').doc(month)
}

function writeRow(db, transaction, uid, id, session, totals) {
  const row = {
    sessionName: session.name || 'Partida sin nombre', sessionLocation: session.location || '',
    groupId: session.groupId || '', groupName: session.groupName || '',
    players: session.players?.length || 0, closedAt: session.closedAt ?? null,
    buyins: totals?.buyins ?? 0, cashouts: totals?.cashouts ?? 0,
  }
  transaction.set(monthRef(db, uid, row.closedAt), { rows: { [id]: row } }, { merge: true })
}

export function indexClosedSession(db, transaction, id, session) {
  for (const uid of session.playerIds || []) {
    writeRow(db, transaction, uid, id, session, session.playerResults[uid])
  }
}

export function removeClosedSession(db, transaction, id, session) {
  for (const uid of session.playerIds || []) {
    transaction.set(monthRef(db, uid, session.closedAt), { rows: { [id]: FieldValue.delete() } }, { merge: true })
  }
}

// Every new close/reopen maintains the index atomically. Only pre-existing
// results need a scan, resumed from a server-owned cursor after interruption.
export async function prepareResultIndex(db, uid) {
  const state = db.collection('users').doc(uid).collection('resultIndex').doc('state')
  const pageSize = 25
  return db.runTransaction(async (transaction) => {
    const progress = (await transaction.get(state)).data()
    if (progress?.ready) return { ready: true }
    let query = db.collection('sessions').where('playerIds', 'array-contains', uid)
      .where('status', '==', 'closed').orderBy('closedAt', 'desc').orderBy(FieldPath.documentId(), 'desc')
    if (progress) query = query.startAfter(progress.closedAt, progress.id)
    const page = await transaction.get(query.limit(pageSize))
    const legacy = page.docs.filter((doc) => !doc.data().playerResults?.[uid]).map((doc) => doc.id)
    const movements = legacy.length ? await Promise.all(['buyins', 'cashouts', 'earlyExits'].map(async (name) => {
      const result = await transaction.get(db.collection(name).where('playerId', '==', uid).where('sessionId', 'in', legacy))
      return result.docs.map((doc) => doc.data())
    })) : []
    for (const doc of page.docs) {
      const session = doc.data()
      const totals = session.playerResults?.[uid] || totalPlayerResults(
        ...movements.map((items) => items.filter((item) => item.sessionId === doc.id))
      ).get(uid)
      writeRow(db, transaction, uid, doc.id, session, totals)
    }
    const last = page.docs.at(-1)
    const ready = page.size < pageSize
    transaction.set(state, ready ? { ready } : { ready, closedAt: last.data().closedAt, id: last.id })
    return { ready }
  })
}
