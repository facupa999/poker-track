import { FieldValue } from 'firebase-admin/firestore'
import { currentAdminId } from './finance.js'
import { playerKey } from './sessionPlayers.js'

// Outside the table, only the global admin role can act on a session.
export function actorName(session, actorId) {
  const actor = (session.players || []).find((player) => player.userId === actorId)
  if (actor) return actor.displayName || 'Jugador'
  if (currentAdminId(session) === actorId) return session.adminDisplayName || 'Jugador'
  return 'Administrador global'
}

// Called inside the same transaction/batch as the business operation.
export function recordActivity(writer, sessionRef, session, actorId, type, details = {}, entityId = sessionRef.id) {
  writer.create(sessionRef.collection('activity').doc(), {
    type, entityId, actorId,
    actorName: actorName(session, actorId),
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
