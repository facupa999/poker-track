import { describe, expect, it } from 'vitest'
import { activityDescription, activityTitle, buildActivity } from './activity.js'
const session = { id: 's', createdBy: 'admin', players: [{ userId: 'admin', displayName: 'Admin' }] }

describe('cronología de movimientos', () => {
  it('conserva reversiones y confirmaciones repetidas sin duplicar la reconstrucción antigua', () => {
    const events = [
      { id: 'e1', entityId: 'p', type: 'settlement_paid', occurredAt: { seconds: 1 } },
      { id: 'e2', entityId: 'p', type: 'settlement_reopened', occurredAt: { seconds: 2 } },
      { id: 'e3', entityId: 'p', type: 'settlement_paid', occurredAt: { seconds: 3 } },
    ]
    const rows = buildActivity({ session, events, settlements: [{ id: 'p', status: 'paid' }] })
    expect(rows.filter((event) => event.entityId === 'p').map((event) => event.id)).toEqual(['e3', 'e2', 'e1'])
  })

  it('no inventa autor ni fecha al reconstruir anulaciones antiguas', () => {
    const rows = buildActivity({ session, events: [], buyins: [{ id: 'b', status: 'cancelled', amount: 4000, addedBy: 'admin', createdAt: { seconds: 1 }, cancelReason: 'Duplicada' }] })
    const cancelled = rows.find((event) => event.type === 'buyin_cancelled')
    expect(cancelled).toMatchObject({ occurredAt: null, actorName: 'Autor no registrado', details: { reason: 'Duplicada' } })
    expect(rows.find((event) => event.type === 'buyin_created')?.actorName).toBe('Admin')
  })

  it('registra una sola vez el cierre sin fichas finales', () => {
    const event = { id: 'e', entityId: 's', type: 'session_unrecorded', occurredAt: { seconds: 1 }, details: { preservedCashouts: 1 } }
    const rows = buildActivity({ session: { ...session, status: 'unrecorded' }, events: [event] })
    expect(rows.map((row) => row.type)).toEqual(['session_unrecorded', 'session_created'])
    expect(activityTitle(event)).toBe('Partida cerrada sin fichas finales')
    expect(activityDescription(event)).toBe('1 monto conservado como borrador')
  })

  it('prefiere el evento permanente al dato mutable y explica las correcciones', () => {
    const event = { id: 'e', entityId: 'b', type: 'buyin_created', occurredAt: { seconds: 1 }, actorName: 'Nombre original' }
    expect(buildActivity({ session, events: [event], buyins: [{ id: 'b', amount: 4000 }] }).filter((row) => row.entityId === 'b')).toEqual([event])
    expect(activityDescription({ type: 'exit_corrected', details: { playerName: 'Ana', previousAmount: 4000, amount: 6000 } })).toContain('$4.000 → $6.000')
  })
})
