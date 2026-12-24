/** @template {Transfer} T @param {T[]} transfers @param {string} userId */
export function personalTransfers(transfers, userId) {
  return transfers.filter((transfer) => transfer.from === userId || transfer.to === userId)
}

/** @param {Transfer[]} transfers */
export function summarizeTransfers(transfers) {
  const paid = transfers.filter((transfer) => transfer.status === 'paid')
  const totalAmount = transfers.reduce((sum, transfer) => sum + transfer.amount, 0)
  const paidAmount = paid.reduce((sum, transfer) => sum + transfer.amount, 0)
  return {
    totalCount: transfers.length,
    paidCount: paid.length,
    pendingCount: transfers.length - paid.length,
    totalAmount,
    paidAmount,
    pendingAmount: totalAmount - paidAmount,
  }
}

/** @param {{transfers: NamedTransfer[], sessionName?: string, preliminary?: boolean}} options */
export function transferSummaryText({ transfers, sessionName, preliminary = false }) {
  const heading = `Poker Track · ${sessionName || 'Partida'}`
  const stage = preliminary ? 'Liquidación preliminar. Esperá el cierre antes de pagar.' : 'Liquidación final'
  const lines = transfers.map((transfer) => {
    const status = transfer.status === 'paid'
      ? (transfer.method === 'cash' ? 'Pagado en efectivo' : 'Pagado')
      : preliminary ? 'Por liquidar' : 'Pendiente'
    return `${transfer.fromName} → ${transfer.toName}: $${Number(transfer.amount).toLocaleString('es-AR')} · ${status}`
  })
  const totals = summarizeTransfers(transfers)
  const progress = preliminary
    ? `Por liquidar: $${totals.totalAmount.toLocaleString('es-AR')}`
    : `Pagado: $${totals.paidAmount.toLocaleString('es-AR')} · Pendiente: $${totals.pendingAmount.toLocaleString('es-AR')}`
  return [heading, stage, progress, ...lines, ...(lines.length ? [] : ['No hay transferencias en este resumen.'])].join('\n')
}
