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
