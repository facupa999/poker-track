import { formatDay } from './format.js'

/** @type {Record<string, string>} */
const movementStatus = {
  confirmed: 'Confirmado', pending: 'Pendiente', rejected: 'Rechazado', cancelled: 'Cancelado', superseded: 'Corregido',
}

/** @type {Record<string, string>} */
const sessionStatus = { closed: 'Cerrada', unrecorded: 'Cerrada sin fichas finales' }

/** @param {unknown} value */
function quoted(value) {
  const text = String(value ?? '')
  // Prevent untrusted session, table, place and player names from becoming formulas.
  const safe = typeof value === 'string' && /^\s*[=+\-@]/.test(text) ? "'" + text : text
  return `"${safe.replaceAll('"', '""')}"`
}

/**
 * Spreadsheets set up for Argentina split columns by semicolon.
 * @param {unknown[]} values
 */
export const csvRow = (values) => values.map(quoted).join(';')

/** @param {{session: Omit<PokerSession, 'id'|'createdBy'>, buyins: Buyin[], cashouts: Cashout[], earlyExits?: EarlyExit[], advancePayments?: Omit<Payment, 'fromPlayerId'|'toPlayerId'>[], transfers: NamedTransfer[]}} options */
export function sessionToCSV({ session, buyins, cashouts, earlyExits = [], advancePayments = [], transfers }) {
  /** @type {string[]} */
  const rows = []
  /** @param {unknown[]} values */
  const add = (...values) => rows.push(csvRow(values))

  add('Partida', session.name || 'Partida sin nombre')
  add('Estado', sessionStatus[session.status] || 'Activa')
  add('Fecha', formatDay(session.createdAt))
  rows.push('')

  add('Lugar', 'Jugador', 'Tipo', 'Compras (ARS)', 'Total de compras (ARS)', 'Fichas al salir (ARS)', 'Resultado (ARS)')

  for (const p of session.players) {
    const id = p.userId || p.playerId || p.displayName
    const playerBuyins = buyins.filter((b) => b.playerId === id && b.status === 'confirmed')
    const playerCashouts = cashouts.filter((c) => c.playerId === id)
    const buyinList = playerBuyins.map((b) => b.amount).join(' + ')
    const totalBuyin = playerBuyins.reduce((s, b) => s + b.amount, 0)
    const earlyCashout = earlyExits
      .filter((exit) => exit.playerId === id && exit.status === 'confirmed')
      .reduce((sum, exit) => sum + exit.cashoutAmount, 0)
    const totalCashout = playerCashouts.reduce((s, c) => s + c.amount, 0) + earlyCashout
    const net = totalCashout - totalBuyin
    const type = p.userId ? 'Registrado' : 'Invitado'

    // Without final chips the result is unknown, not a loss of every purchase.
    const result = session.status === 'unrecorded' ? ['', ''] : [totalCashout, net]
    add(p.seatNumber || '', p.displayName, type, buyinList, totalBuyin, ...result)
  }

  rows.push('')

  const exitHistory = earlyExits.filter((exit) => ['confirmed', 'superseded', 'rejected'].includes(exit.status))
  if (exitHistory.length > 0) {
    add('Salidas anticipadas')
    add('Jugador', 'Fichas', 'Compras del tramo', 'Resultado', 'Estado', 'Reingresó')
    for (const exit of exitHistory) {
      add(exit.playerDisplayName, exit.cashoutAmount, exit.buyinAmount, exit.result, movementStatus[exit.status] || exit.status, exit.reenteredAt ? 'Sí' : 'No')
    }
    rows.push('')
  }

  if (advancePayments.length > 0) {
    add('Pagos anticipados')
    add('De', 'Para', 'Monto (ARS)', 'Estado')
    for (const payment of advancePayments) {
      const status = payment.method === 'cash' && payment.status === 'confirmed' ? 'Pagado en efectivo' : movementStatus[payment.status] || payment.status
      add(payment.fromPlayerDisplayName, payment.toPlayerDisplayName, payment.amount, status)
    }
    rows.push('')
  }

  if (transfers && transfers.length > 0) {
    add('Transferencias')
    add('De', 'Para', 'Monto (ARS)', 'Estado')
    for (const t of transfers) {
      const status = t.status === 'paid' ? (t.method === 'cash' ? 'Pagada en efectivo' : 'Pagada') : 'Pendiente'
      add(t.fromName, t.toName, t.amount, status)
    }
  }

  return rows.join('\r\n')
}

/** @param {string} csv @param {string} filename */
export function downloadCSV(csv, filename) {
  // The mark tells spreadsheets that accents are UTF-8.
  const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
