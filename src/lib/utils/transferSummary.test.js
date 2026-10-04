import { describe, expect, it } from 'vitest'
import { personalTransfers, summarizeTransfers, transferSummaryText } from './transferSummary.js'

const transfers = [
  { from: 'a', fromName: 'Ana', to: 'b', toName: 'Bruno', amount: 8000, status: 'pending' },
  { from: 'c', fromName: 'Carla', to: 'a', toName: 'Ana', amount: 4000, status: 'paid' },
  { from: 'c', fromName: 'Carla', to: 'b', toName: 'Bruno', amount: 6000, status: 'pending' },
]

describe('resumen de transferencias', () => {
  it('incluye pagos y cobros propios sin incluir operaciones de terceros', () => {
    expect(personalTransfers(transfers, 'a')).toEqual(transfers.slice(0, 2))
    expect(personalTransfers(transfers, 'guest')).toEqual([])
  })

  it('distingue pagos confirmados y pendientes al compartir', () => {
    const text = transferSummaryText({ transfers, sessionName: 'Casa de Juan' })
    expect(text).toContain('Casa de Juan')
    expect(text).toContain('Ana → Bruno: $8.000 · Pendiente')
    expect(text).toContain('Carla → Ana: $4.000 · Pagado')
    expect(text).toContain('Pagado: $4.000 · Pendiente: $14.000')
  })

  it('actualiza el saldo pendiente al pagar y deshacer desde cualquier dispositivo', () => {
    expect(summarizeTransfers(transfers)).toEqual({ totalCount: 3, paidCount: 1, pendingCount: 2, totalAmount: 18000, paidAmount: 4000, pendingAmount: 14000 })
    const paid = transfers.map((transfer) => ({ ...transfer, status: 'paid' }))
    expect(summarizeTransfers(paid).pendingAmount).toBe(0)
    expect(summarizeTransfers(paid.map((transfer, index) => index === 0 ? { ...transfer, status: 'pending' } : transfer)).pendingAmount).toBe(8000)
    expect(summarizeTransfers([])).toMatchObject({ pendingAmount: 0, paidCount: 0, totalCount: 0 })
  })

  it('nunca presenta la vista previa como una deuda definitiva', () => {
    const text = transferSummaryText({ transfers: transfers.slice(0, 1), preliminary: true })
    expect(text).toContain('Esperá el cierre antes de pagar')
    expect(text).toContain('Por liquidar')
    expect(text).not.toContain('Liquidación final')
  })
})
