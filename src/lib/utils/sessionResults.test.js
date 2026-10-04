import { describe, expect, it } from 'vitest'
import { buildSessionResults } from './sessionResults.js'
import { calculateSettlement } from './settlement.js'

const players = [
  { userId: 'ana', displayName: 'Ana', seatNumber: 1 },
  { userId: 'beto', displayName: 'Beto', seatNumber: 2 },
]

describe('resultados de la partida', () => {
  it('cuenta solo compras confirmadas y salidas vigentes después de una corrección', () => {
    const rows = buildSessionResults(players, [
      { playerId: 'ana', amount: 1000, status: 'confirmed' },
      { playerId: 'ana', amount: 1000, status: 'pending' },
      { playerId: 'ana', amount: 500, status: 'cancelled' },
      { playerId: 'ana', amount: 2000, status: 'rejected' },
      { playerId: 'beto', amount: 1000, status: 'confirmed' },
    ], [{ playerId: 'beto', amount: 1500 }], [
      { playerId: 'ana', cashoutAmount: 750, status: 'superseded' },
      { playerId: 'ana', cashoutAmount: 300, status: 'pending' },
      { playerId: 'ana', cashoutAmount: 900, status: 'rejected' },
      { playerId: 'ana', cashoutAmount: 500, status: 'confirmed' },
    ])

    expect(rows[0]).toMatchObject({ playerId: 'ana', seatNumber: 1, buyins: 1000, cashouts: 500, net: -500 })
    expect(rows[1]).toMatchObject({ playerId: 'beto', buyins: 1000, cashouts: 1500, net: 500 })
    expect(rows.reduce((sum, row) => sum + row.net, 0)).toBe(0)
  })

  it('suma cada retiro confirmado y las fichas finales después de reingresos', () => {
    const rows = buildSessionResults(players, [
      { playerId: 'ana', amount: 1000, status: 'confirmed' },
      { playerId: 'ana', amount: 500, status: 'confirmed' },
      { playerId: 'ana', amount: 500, status: 'confirmed' },
      { playerId: 'beto', amount: 1000, status: 'confirmed' },
    ], [
      { playerId: 'ana', amount: 750 },
      { playerId: 'beto', amount: 1000 },
    ], [
      { playerId: 'ana', cashoutAmount: 1000, status: 'confirmed' },
      { playerId: 'ana', cashoutAmount: 250, status: 'confirmed' },
    ])

    expect(rows[0]).toMatchObject({ buyins: 2000, cashouts: 2000, net: 0 })
    expect(rows[1]).toMatchObject({ buyins: 1000, cashouts: 1000, net: 0 })
  })

  it('mantiene invitados con nombres repetidos separados y admite IDs antiguos basados en el nombre', () => {
    const rows = buildSessionResults([
      { playerId: 'guest-a', userId: null, displayName: 'Leo' },
      { playerId: 'guest-b', userId: null, displayName: 'Leo' },
      { userId: null, displayName: 'Invitado antiguo' },
      { userId: 'registered', playerId: 'ignored', displayName: 'Cuenta' },
    ], [
      { playerId: 'guest-a', amount: 1000, status: 'confirmed' },
      { playerId: 'guest-b', amount: 500, status: 'confirmed' },
      { playerId: 'Invitado antiguo', amount: 200, status: 'confirmed' },
      { playerId: 'registered', amount: 300, status: 'confirmed' },
    ], [
      { playerId: 'guest-a', amount: 500 },
      { playerId: 'guest-b', amount: 1000 },
      { playerId: 'Invitado antiguo', amount: 200 },
      { playerId: 'registered', amount: 300 },
    ])

    expect(rows.map((row) => [row.playerId, row.net])).toEqual([
      ['guest-a', -500], ['guest-b', 500], ['Invitado antiguo', 0], ['registered', 0],
    ])
  })

  it('conserva la ganancia real aunque un pago anticipado ya haya saldado las transferencias', () => {
    const buyins = players.map((player) => ({ playerId: player.userId, amount: 1000, status: 'confirmed' }))
    const cashouts = [{ playerId: 'beto', amount: 1500 }]
    const earlyExits = [{ playerId: 'ana', cashoutAmount: 500, status: 'confirmed' }]
    const payments = [{ fromPlayerId: 'ana', toPlayerId: 'beto', amount: 500, status: 'confirmed' }]

    expect(calculateSettlement(players, buyins, cashouts, earlyExits, payments)).toEqual([])
    expect(buildSessionResults(players, buyins, cashouts, earlyExits).map((row) => row.net)).toEqual([-500, 500])
  })

  it('incluye jugadores sin movimientos con un resultado en cero', () => {
    expect(buildSessionResults(players)).toEqual(players.map((player) => ({
      ...player, playerId: player.userId, buyins: 0, cashouts: 0, net: 0,
    })))
    expect(buildSessionResults()).toEqual([])
  })
})
