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

    expect(csv).toContain('"Ana",Registrado,"1000",1000,500,-500')
    expect(csv).toContain('Salidas anticipadas')
    expect(csv).toContain('Ana",500,1000,-500,confirmed,Sí')
    expect(csv).toContain('Pagos anticipados')
  })
})
