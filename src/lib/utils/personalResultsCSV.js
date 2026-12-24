import { sessionDateKey } from './playerStats.js'

/** @param {unknown} value */
function quoted(value) {
  const text = String(value ?? '')
  // Prevent untrusted session, table and place names from becoming formulas.
  const safe = typeof value === 'string' && /^\s*[=+\-@]/.test(text) ? "'" + text : text
  return `"${safe.replaceAll('"', '""')}"`
}

/** @param {Omit<ResultRow, 'players'|'sessionId'|'groupId'>[]} sessions */
export function personalResultsCSV(sessions) {
  const headers = ['Fecha de cierre', 'Partida', 'Mesa', 'Lugar', 'Compras (ARS)', 'Fichas al salir (ARS)', 'Resultado (ARS)']
  const data = sessions.map((session) => [
    sessionDateKey(session.closedAt), session.sessionName, session.groupName, session.sessionLocation,
    session.buyins, session.cashouts, session.net,
  ])
  return '\uFEFF' + [headers, ...data].map((row) => row.map(quoted).join(',')).join('\r\n')
}
