import { describe, expect, it } from 'vitest'
import { sessionToCSV } from './csv.js'

describe('exportación CSV de partidas', () => {
  it('incluye salidas, reingresos y pagos sin alterar el neto del jugador', () => {
    const csv = sessionToCSV({
      session: {
        name: 'Partida',
        status: 'closed',
        players: [
          { userId: 'ana', displayName: 'Ana', seatNumber: 1 },
          { userId: 'beto', displayName: 'Beto', seatNumber: 2 },
        ],
      },
      buyins: [{ playerId: 'ana', amount: 1000, status: 'confirmed' }],
      cashouts: [],
      earlyExits: [{
        playerId: 'ana', playerDisplayName: 'Ana', cashoutAmount: 500,
        buyinAmount: 1000, result: -500, status: 'confirmed', reenteredAt: {},
      }],
      advancePayments: [{
        fromPlayerDisplayName: 'Ana', toPlayerDisplayName: 'Beto', amount: 500, status: 'confirmed',
      }],
      transfers: [],
    })

    expect(csv).toContain('"1";"Ana";"Registrado";"1000";"1000";"500";"-500"')
    expect(csv).toContain('Salidas anticipadas')
    expect(csv).toContain('"Ana";"500";"1000";"-500";"Confirmado";"Sí"')
    expect(csv).toContain('Pagos anticipados')
    expect(csv).toContain('"Ana";"Beto";"500";"Confirmado"')
  })

  it('deja sin resultado a una partida cerrada sin fichas finales', () => {
    const csv = sessionToCSV({
      session: { name: 'Partida', status: 'unrecorded', players: [{ userId: 'ana', displayName: 'Ana', seatNumber: 1 }] },
      buyins: [{ playerId: 'ana', amount: 1000, status: 'confirmed' }],
      cashouts: [],
      transfers: [],
    })
    expect(csv).toContain('"Estado";"Cerrada sin fichas finales"')
    expect(csv).toContain('"1";"Ana";"Registrado";"1000";"1000";"";""')
  })

  it('escapa comillas y neutraliza fórmulas en todos los nombres', () => {
    const formula = '=HYPERLINK("x")'
    const cell = '"\'=HYPERLINK(""x"")"'
    const csv = sessionToCSV({
      session: { name: formula, status: 'closed', players: [{ userId: 'ana', displayName: formula, seatNumber: 1 }] },
      buyins: [],
      cashouts: [],
      earlyExits: [{ playerId: 'ana', playerDisplayName: formula, cashoutAmount: 0, buyinAmount: 0, result: 0, status: 'confirmed' }],
      advancePayments: [{ fromPlayerDisplayName: formula, toPlayerDisplayName: formula, amount: 1, status: 'confirmed' }],
      transfers: [{ from: 'ana', to: 'beto', fromName: formula, toName: formula, amount: 1 }],
    })
    expect(csv.split(cell)).toHaveLength(8)
    expect(csv.replaceAll(cell, '')).not.toContain('HYPERLINK')
  })
})
