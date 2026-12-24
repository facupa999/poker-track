import { HttpsError } from 'firebase-functions/v2/https'

function assertMember(session, actorId) {
  if (!session?.players?.some((player) => player.userId === actorId)) {
    throw new HttpsError('permission-denied', 'El alias solo está disponible para los participantes autorizados')
  }
}

export async function saveSettlementAlias(db, actorId, sessionId, value) {
  const alias = typeof value === 'string' ? value.trim() : null
  if (alias === null || (alias !== '' && !/^[A-Za-z0-9][A-Za-z0-9.-]{0,63}$/.test(alias))) {
    throw new HttpsError('invalid-argument', 'Ingresá un alias de hasta 64 caracteres con letras, números, puntos o guiones')
  }

  const sessionRef = db.collection('sessions').doc(sessionId)
  const aliasRef = sessionRef.collection('settlementAliases').doc(actorId)
  return db.runTransaction(async (transaction) => {
    const session = (await transaction.get(sessionRef)).data()
    assertMember(session, actorId)
    if (alias) transaction.set(aliasRef, { alias })
    else transaction.delete(aliasRef)
    return { alias }
  })
}

export async function readSettlementAlias(db, actorId, sessionId, settlementId) {
  if (settlementId !== undefined && (typeof settlementId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(settlementId))) {
    throw new HttpsError('invalid-argument', 'El identificador del pago no es válido')
  }

  const sessionRef = db.collection('sessions').doc(sessionId)
  return db.runTransaction(async (transaction) => {
    const session = (await transaction.get(sessionRef)).data()
    assertMember(session, actorId)
    let recipientId = actorId
    if (settlementId) {
      const settlementRef = db.collection('settlements').doc(settlementId)
      const settlement = (await transaction.get(settlementRef)).data()
      if (session.status !== 'closed' || settlement?.sessionId !== sessionId
        || settlement.fromPlayerId !== actorId || settlement.status !== 'pending') {
        throw new HttpsError('permission-denied', 'El alias solo está disponible para el pagador mientras el pago esté pendiente')
      }
      const recipient = session.players.find((player) => player.userId === settlement.toPlayerId)
      if (!recipient) return { alias: '' }
      recipientId = recipient.userId
    }
    const aliasRef = sessionRef.collection('settlementAliases').doc(recipientId)
    return { alias: (await transaction.get(aliasRef)).data()?.alias ?? '' }
  }, { readOnly: true })
}
