import { FieldValue } from 'firebase-admin/firestore'
import { playerKey } from './sessionPlayers.js'

// Called inside the same transaction/batch as the business operation.
export function recordActivity(writer, sessionRef, session, actorId, type, details = {}, entityId = sessionRef.id) {
  const actor = (session.players || []).find((player) => player.userId === actorId)
  writer.create(sessionRef.collection('activity').doc(), {
    type, entityId, actorId,
    actorName: actor?.displayName || (session.adminId === actorId ? session.adminDisplayName : '') || 'Jugador',
    occurredAt: FieldValue.serverTimestamp(), details,
  })
}

export function activityPlayer(session, id) {
  const player = (session.players || []).find((item) => playerKey(item) === id)
  return { playerId: id, playerName: player?.displayName || 'Jugador' }
}

export function canUpdateSettlement(session, settlement, userId) {
  if (!userId || session?.status !== 'closed') return false
  const member = (session.playerIds || []).includes(userId) || session.createdBy === userId
  return member && [session.adminId || session.createdBy, settlement.fromPlayerId, settlement.toPlayerId].includes(userId)
}
