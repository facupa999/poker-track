/** @param {{session: Omit<PokerSession, 'id'|'createdBy'>, buyins: Buyin[], cashouts: Cashout[], earlyExits?: EarlyExit[], advancePayments?: Omit<Payment, 'fromPlayerId'|'toPlayerId'>[], transfers: NamedTransfer[]}} options */
export function sessionToCSV({ session, buyins, cashouts, earlyExits = [], advancePayments = [], transfers }) {
  const rows = []

  rows.push(`Sesión,${session.name || 'Partida sin nombre'}`)
  rows.push(`Estado,${session.status === 'closed' ? 'Cerrada' : 'Activa'}`)
  rows.push(`Fecha,${session.createdAt?.toDate ? new Intl.DateTimeFormat('es-AR').format(session.createdAt.toDate()) : ''}`)
  rows.push('')

  rows.push('Lugar,Jugador,Tipo,Compras (ARS),Total Compra,Cashout (ARS),Neto')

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

    rows.push(`${p.seatNumber || ''},"${p.displayName}",${type},"${buyinList}",${totalBuyin},${totalCashout},${net}`)
  }

  rows.push('')

  const exitHistory = earlyExits.filter((exit) => ['confirmed', 'superseded', 'rejected'].includes(exit.status))
  if (exitHistory.length > 0) {
    rows.push('Salidas anticipadas')
    rows.push('Jugador,Fichas,Compras del tramo,Resultado,Estado,Reingresó')
    for (const exit of exitHistory) {
      rows.push(`"${exit.playerDisplayName}",${exit.cashoutAmount},${exit.buyinAmount},${exit.result},${exit.status},${exit.reenteredAt ? 'Sí' : 'No'}`)
    }
    rows.push('')
  }

  if (advancePayments.length > 0) {
    rows.push('Pagos anticipados')
    rows.push('De,Para,Monto (ARS),Estado')
    for (const payment of advancePayments) {
      const status = payment.method === 'cash' && payment.status === 'confirmed' ? 'Pagado en efectivo' : payment.status
      rows.push(`"${payment.fromPlayerDisplayName}","${payment.toPlayerDisplayName}",${payment.amount},${status}`)
    }
    rows.push('')
  }

  if (transfers && transfers.length > 0) {
    rows.push('Transferencias')
    rows.push('De,Para,Monto (ARS),Estado')
    for (const t of transfers) {
      const status = t.status === 'paid' ? (t.method === 'cash' ? 'Pagada en efectivo' : 'Pagada') : 'Pendiente'
      rows.push(`"${t.fromName}","${t.toName}",${t.amount},${status}`)
    }
  }

  return rows.join('\n')
}

/** @param {string} csv @param {string} filename */
export function downloadCSV(csv, filename) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
