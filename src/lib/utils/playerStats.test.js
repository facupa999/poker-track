import { describe, expect, it } from 'vitest'
import { buildPlayerResults, cumulativeResults, resultDateBounds, sessionDateKey, summarizePlayerResults, tableOptions } from './playerStats.js'
import { personalResultsCSV } from './personalResultsCSV.js'
/** @param {string} date */
const at = (date) => ({ seconds: new Date(date).getTime() / 1000 })

describe('resultados e historial', () => {
  it('cuenta solo compras y salidas confirmadas sin mezclar jugadores ni partidas activas', () => {
    const sessions = [{ id: 'a', status: 'closed', players: [] }, { id: 'b', status: 'active', players: [] }]
    const rows = buildPlayerResults('u', sessions, [
      { sessionId: 'a', playerId: 'u', status: 'confirmed', amount: 4000 },
      { sessionId: 'a', playerId: 'u', status: 'cancelled', amount: 10000 },
      { sessionId: 'a', playerId: 'u', status: 'pending', amount: 2000 },
      { sessionId: 'a', playerId: 'other', status: 'confirmed', amount: 9000 },
    ], [{ sessionId: 'a', playerId: 'u', amount: 3000 }], [
      { sessionId: 'a', playerId: 'u', status: 'superseded', cashoutAmount: 7000 },
      { sessionId: 'a', playerId: 'u', status: 'confirmed', cashoutAmount: 2000 },
    ])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ buyins: 4000, cashouts: 5000, net: 1000 })
  })

  it('lista sin resultado una partida cerrada sin fichas finales aunque tenga compras', () => {
    const rows = buildPlayerResults('u', [
      { id: 'a', status: 'unrecorded', name: 'Sin fichas', players: [], playerResults: { u: { buyins: 1, cashouts: 9 } } },
      { id: 'b', status: 'cancelled', players: [] },
    ], [{ sessionId: 'a', playerId: 'u', status: 'confirmed', amount: 4000 }])
    expect(rows).toEqual([expect.objectContaining({ sessionId: 'a', unrecorded: true, buyins: 0, cashouts: 0, net: 0 })])
  })

  it('usa el día de Argentina y extremos inclusivos para los filtros', () => {
    const closedAt = at('2026-09-08T02:59:59Z')
    expect(sessionDateKey(closedAt)).toBe('2026-09-07')
    const { lower, upper } = resultDateBounds({ from: '2026-09-07', to: '2026-09-07' })
    expect(lower?.toISOString()).toBe('2026-09-07T03:00:00.000Z')
    expect(upper?.toISOString()).toBe('2026-09-08T03:00:00.000Z')
  })

  it('acumula cronológicamente los resultados filtrados desde cero, incluyendo pérdidas y empates', () => {
    const rows = [
      { sessionId: 'b', closedAt: at('2026-09-08T12:00:00Z'), sessionLocation: 'A', buyins: 4000, cashouts: 1000, net: -3000 },
      { sessionId: 'a', closedAt: at('2026-09-07T12:00:00Z'), sessionLocation: 'B', buyins: 4000, cashouts: 6000, net: 2000 },
      { sessionId: 'c', closedAt: at('2026-09-09T12:00:00Z'), sessionLocation: 'A', buyins: 4000, cashouts: 4000, net: 0 },
    ]
    expect(cumulativeResults(rows).map((row) => row.cumulative)).toEqual([2000, -1000, -1000])
    expect(rows[0].sessionId).toBe('b')
    const filtered = rows.filter((row) => row.sessionLocation === 'A')
    expect(cumulativeResults(filtered).map((row) => row.cumulative)).toEqual([-3000, -3000])
    expect(summarizePlayerResults(rows)).toMatchObject({ totalNet: -1000, profitableSessions: 1, sessionsPlayed: 3, medianNet: 0 })
    expect(summarizePlayerResults(rows.slice(0, 2)).medianNet).toBe(-500)
    expect(summarizePlayerResults([]).medianNet).toBeNull()
  })

  it('prefiere el resultado congelado al cierre y conserva mesas con distinto ID y mismo nombre', () => {
    const sessions = [
      { id: 'a', status: 'closed', groupId: 'one', groupName: 'Viernes', playerResults: { u: { buyins: 3000, cashouts: 7000 } } },
      { id: 'b', status: 'closed', groupId: 'two', groupName: 'Viernes', location: 'Casa de Juan' },
      { id: 'c', status: 'closed', groupId: 'one', groupName: 'Nombre anterior' },
    ]
    expect(buildPlayerResults('u', sessions, [{ sessionId: 'a', playerId: 'u', status: 'confirmed', amount: 9000 }])[0])
      .toMatchObject({ buyins: 3000, cashouts: 7000, net: 4000 })
    expect(tableOptions(sessions)).toEqual([
      { value: 'place:Casa de Juan', label: 'Casa de Juan' },
      { value: 'group:one', label: 'Viernes' },
      { value: 'group:two', label: 'Viernes' },
    ])
  })

  it('exporta CSV personal con nombres entrecomillados y resultados negativos numéricos', () => {
    const csv = personalResultsCSV([{
      closedAt: at('2026-09-08T02:00:00Z'), sessionName: 'Partida, "A"', groupName: '+Viernes',
      sessionLocation: 'Línea\n2', buyins: 4000, cashouts: 1000, net: -3000,
    }])
    expect(csv).toContain(`"2026-09-07";"Partida, ""A""";"'+Viernes";"Línea\n2";"4000";"1000";"-3000"`)
  })
})
