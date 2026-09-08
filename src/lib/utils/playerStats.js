export function timestampMillis(value) {
  if (typeof value?.toMillis === 'function') return value.toMillis()
  if (typeof value?.seconds === 'number') return value.seconds * 1000
  if (value instanceof Date) return value.getTime()
  return null
}

export function sessionDateKey(value) {
  const millis = timestampMillis(value)
  if (millis === null || !Number.isFinite(millis)) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(millis))
  const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${fields.year}-${fields.month}-${fields.day}`
}

export function buildPlayerResults(userId, sessions, buyins, cashouts, earlyExits) {
  const totals = new Map()
  const add = (sessionId, field, amount) => {
    const value = totals.get(sessionId) || { buyins: 0, cashouts: 0 }
    value[field] += amount
    totals.set(sessionId, value)
  }
  for (const item of buyins) {
    if (item.playerId === userId && item.status === 'confirmed') add(item.sessionId, 'buyins', item.amount)
  }
  for (const item of cashouts) {
    if (item.playerId === userId) add(item.sessionId, 'cashouts', item.amount)
  }
  for (const item of earlyExits) {
    if (item.playerId === userId && item.status === 'confirmed') add(item.sessionId, 'cashouts', item.cashoutAmount)
  }
  return sessions.filter((session) => session.status === 'closed').map((session) => {
    const result = totals.get(session.id) || { buyins: 0, cashouts: 0 }
    return {
      sessionId: session.id, sessionName: session.name || 'Partida sin nombre',
      sessionLocation: session.location || '', closedAt: session.closedAt,
      players: session.players?.length || 0, ...result, net: result.cashouts - result.buyins,
    }
  }).sort((a, b) => (timestampMillis(b.closedAt) || 0) - (timestampMillis(a.closedAt) || 0)
    || a.sessionId.localeCompare(b.sessionId))
}

export function filterPlayerResults(sessions, { from = '', to = '', location = '' } = {}) {
  return sessions.filter((session) => {
    const day = sessionDateKey(session.closedAt)
    return (!from || (day && day >= from)) && (!to || (day && day <= to))
      && (!location || (location === 'none' ? !session.sessionLocation : session.sessionLocation === location.slice(6)))
  })
}

export function summarizePlayerResults(sessions) {
  const totalBuyins = sessions.reduce((sum, session) => sum + session.buyins, 0)
  const totalCashouts = sessions.reduce((sum, session) => sum + session.cashouts, 0)
  return {
    sessions, sessionsPlayed: sessions.length,
    profitableSessions: sessions.filter((session) => session.net > 0).length,
    totalBuyins, totalCashouts, totalNet: totalCashouts - totalBuyins,
  }
}

export function cumulativeResults(sessions) {
  let cumulative = 0
  return sessions.filter((session) => timestampMillis(session.closedAt) !== null)
    .sort((a, b) => timestampMillis(a.closedAt) - timestampMillis(b.closedAt) || a.sessionId.localeCompare(b.sessionId))
    .map((session) => ({ ...session, cumulative: cumulative += session.net }))
}
