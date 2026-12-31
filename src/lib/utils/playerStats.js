import { FINISHED_STATUSES } from '../../../functions/constants.js'
import { totalPlayerResults } from '../../../functions/playerResults.js'

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit',
})

/** @param {DateValue} value */
export function timestampMillis(value) {
  if (value instanceof Date) return value.getTime()
  if (typeof value?.toMillis === 'function') return value.toMillis()
  if (typeof value?.seconds === 'number') return value.seconds * 1000
  return null
}

/** @param {DateValue} value */
export function sessionDateKey(value) {
  const millis = timestampMillis(value)
  if (millis === null || !Number.isFinite(millis)) return ''
  const parts = dateFormatter.formatToParts(new Date(millis))
  const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${fields.year}-${fields.month}-${fields.day}`
}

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

/** @template {PlayerTotals & {net: number}} T @param {T[]} sessions */
export function summarizePlayerResults(sessions) {
  const totalBuyins = sessions.reduce((sum, session) => sum + session.buyins, 0)
  const totalCashouts = sessions.reduce((sum, session) => sum + session.cashouts, 0)
  const outcomes = sessions.map((session) => session.net).sort((a, b) => a - b)
  const middle = Math.floor(outcomes.length / 2)
  const medianNet = outcomes.length === 0 ? null
    : outcomes.length % 2 ? outcomes[middle] : (outcomes[middle - 1] + outcomes[middle]) / 2
  return {
    sessions, sessionsPlayed: sessions.length,
    profitableSessions: sessions.filter((session) => session.net > 0).length,
    totalBuyins, totalCashouts, totalNet: totalCashouts - totalBuyins, medianNet,
  }
}

/** @template {{sessionId: string, closedAt: DateValue, net: number}} T @param {T[]} sessions */
export function cumulativeResults(sessions) {
  let cumulative = 0
  return sessions.filter((session) => timestampMillis(session.closedAt) !== null)
    .sort((a, b) => (timestampMillis(a.closedAt) ?? 0) - (timestampMillis(b.closedAt) ?? 0) || a.sessionId.localeCompare(b.sessionId))
    .map((session) => ({ ...session, cumulative: cumulative += session.net }))
}

/**
 * @param {{ rows?: Record<string, Omit<ResultRow, 'sessionId' | 'net'>> }[]} months
 * @param {ResultFilters} filters
 * @returns {ResultRow[]}
 */
export function filterMonthlyResults(months, { from, to, table }) {
  const results = []
  for (const month of months) {
    for (const [sessionId, row] of Object.entries(month.rows || {})) {
      const day = sessionDateKey(row.closedAt)
      if ((from && day < from) || (to && (!day || day > to))) continue
      if (table && table !== (row.sessionLocation ? 'place:' + row.sessionLocation : 'none')
        && !(row.groupId && table === 'group:' + row.groupId)) continue
      results.push({ ...row, sessionId, net: row.cashouts - row.buyins })
    }
  }
  return results.sort((a, b) => (timestampMillis(b.closedAt) ?? -Infinity)
    - (timestampMillis(a.closedAt) ?? -Infinity) || b.sessionId.localeCompare(a.sessionId))
}
