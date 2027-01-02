import { FINISHED_STATUSES } from '../../../functions/constants.js'
import { totalPlayerResults } from '../../../functions/playerResults.js'
import { timestampMillis } from '../../../functions/resultStats.js'

export { filterMonthlyResults, sessionDateKey, summarizePlayerResults, timestampMillis } from '../../../functions/resultStats.js'

/** @param {ResultFilters} options */
export function resultDateBounds({ from = '', to = '' }) {
  // All recorded sessions use the Argentina calendar, UTC−03:00.
  const lower = from ? new Date(`${from}T00:00:00-03:00`) : null
  const upper = to ? new Date(`${to}T00:00:00-03:00`) : null
  if (upper) upper.setUTCDate(upper.getUTCDate() + 1)
  return { lower, upper }
}

/** @param {ResultSession} session @param {string} userId */
export function storedPlayerResult(session, userId) {
  const result = session.playerResults
  return result && Object.hasOwn(result, userId) ? result[userId] : null
}

/** @param {string} userId @param {ResultSession[]} sessions @param {Buyin[]} [buyins] @param {Cashout[]} [cashouts] @param {EarlyExit[]} [earlyExits] */
export function buildPlayerResults(userId, sessions, buyins = [], cashouts = [], earlyExits = []) {
  const movementsBySession = new Map()
  for (const [index, movements] of [buyins, cashouts, earlyExits].entries()) {
    for (const movement of movements) {
      if (movement.playerId !== userId) continue
      const lists = movementsBySession.get(movement.sessionId) || [[], [], []]
      lists[index].push(movement)
      movementsBySession.set(movement.sessionId, lists)
    }
  }

  return sessions.filter((session) => FINISHED_STATUSES.includes(session.status)).map((session) => {
    const unrecorded = session.status === 'unrecorded'
    const movements = unrecorded ? undefined : movementsBySession.get(session.id)
    const result = (!unrecorded && storedPlayerResult(session, userId))
      || (movements && totalPlayerResults(movements[0], movements[1], movements[2]).get(userId))
      || { buyins: 0, cashouts: 0 }
    return {
      ...(unrecorded ? { unrecorded } : {}),
      sessionId: session.id, sessionName: session.name || 'Partida sin nombre',
      sessionLocation: session.location || '', closedAt: session.closedAt,
      groupId: session.groupId || '', groupName: session.groupName || '',
      players: session.players?.length || 0, ...result, net: result.cashouts - result.buyins,
    }
  })
}

/** @param {{ groupId?: string, groupName?: string, location?: string, sessionLocation?: string }[]} sessions */
export function tableOptions(sessions) {
  const options = new Map()
  for (const session of sessions) {
    const { groupId, groupName, location = session.sessionLocation } = session
    if (groupId && groupName && !options.has(`group:${groupId}`)) options.set(`group:${groupId}`, groupName)
    if (location) options.set(`place:${location}`, location)
  }
  return [...options].map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es-AR'))
}

/** @template {{sessionId: string, closedAt: DateValue, net: number}} T @param {T[]} sessions */
export function cumulativeResults(sessions) {
  let cumulative = 0
  return sessions.filter((session) => timestampMillis(session.closedAt) !== null)
    .sort((a, b) => (timestampMillis(a.closedAt) ?? 0) - (timestampMillis(b.closedAt) ?? 0) || a.sessionId.localeCompare(b.sessionId))
    .map((session) => ({ ...session, cumulative: cumulative += session.net }))
}
