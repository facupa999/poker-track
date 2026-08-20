export function sessionToCSV({ session, buyins, cashouts, transfers }) {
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
    const totalCashout = playerCashouts.reduce((s, c) => s + c.amount, 0)
    const net = totalCashout - totalBuyin
    const type = p.userId ? 'Registrado' : 'Invitado'

    rows.push(`${p.seatNumber || ''},"${p.displayName}",${type},"${buyinList}",${totalBuyin},${totalCashout},${net}`)
  }

  rows.push('')

  if (transfers && transfers.length > 0) {
    rows.push('Transferencias')
    rows.push('De,Para,Monto (ARS),Estado')
    for (const t of transfers) {
      const status = t.status === 'paid' ? 'Pagada' : 'Pendiente'
      rows.push(`"${t.fromName}","${t.toName}",${t.amount},${status}`)
    }
  }

  return rows.join('\n')
}

export function downloadCSV(csv, filename) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
