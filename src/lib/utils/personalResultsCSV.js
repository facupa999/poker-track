import { csvRow } from './csv.js'
import { sessionDateKey } from './playerStats.js'

/** @param {Omit<ResultRow, 'players'|'sessionId'|'groupId'>[]} sessions */
export function personalResultsCSV(sessions) {
  const headers = ['Fecha de cierre', 'Partida', 'Mesa', 'Lugar', 'Compras (ARS)', 'Fichas al salir (ARS)', 'Resultado (ARS)']
  const data = sessions.map((session) => [
    sessionDateKey(session.closedAt), session.sessionName, session.groupName, session.sessionLocation,
    session.buyins, session.cashouts, session.net,
  ])
  return [headers, ...data].map(csvRow).join('\r\n')
}
