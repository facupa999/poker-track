export function personalTransfers(transfers, userId) {
  return transfers.filter((transfer) => transfer.from === userId || transfer.to === userId)
}

export function transferSummaryText({ transfers, sessionName, preliminary = false }) {
  const heading = `Poker Track · ${sessionName || 'Partida'}`
  const stage = preliminary ? 'Liquidación preliminar. Esperá el cierre antes de pagar.' : 'Liquidación final'
  const lines = transfers.map((transfer) =>
    `${transfer.fromName} → ${transfer.toName}: $${Number(transfer.amount).toLocaleString('es-AR')} · ${transfer.status === 'paid' ? 'Pagado' : preliminary ? 'Por liquidar' : 'Pendiente'}`)
  return [heading, stage, ...lines, ...(lines.length ? [] : ['No hay transferencias en este resumen.'])].join('\n')
}
