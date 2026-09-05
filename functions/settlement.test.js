import { describe, expect, it } from 'vitest'
import { calculateTransfers } from './settlement.js'

const players = [
  { userId: 'ana', displayName: 'Ana' },
  { userId: 'beto', displayName: 'Beto' },
  { userId: 'caro', displayName: 'Caro' },
]

describe('liquidación segura de Functions', () => {
  it('traslada al custodio un pago anticipado confirmado', () => {
    expect(calculateTransfers(players, [
      { playerId: 'ana', amount: 1000, status: 'confirmed' },
      { playerId: 'beto', amount: 1000, status: 'confirmed' },
      { playerId: 'caro', amount: 1000, status: 'confirmed' },
    ], [
      { playerId: 'beto', amount: 500 },
      { playerId: 'caro', amount: 1500 },
    ], [
      { playerId: 'ana', cashoutAmount: 1000, status: 'confirmed' },
    ], [
      { fromPlayerId: 'beto', toPlayerId: 'ana', amount: 500, status: 'confirmed' },
    ])).toEqual([{ from: 'ana', to: 'caro', amount: 500 }])
  })

  it('ignora pagos pendientes y eventos sustituidos', () => {
    expect(calculateTransfers(players.slice(0, 2), [
      { playerId: 'ana', amount: 1000, status: 'confirmed' },
      { playerId: 'beto', amount: 1000, status: 'confirmed' },
    ], [{ playerId: 'beto', amount: 1500 }], [
      { playerId: 'ana', cashoutAmount: 250, status: 'superseded' },
      { playerId: 'ana', cashoutAmount: 500, status: 'confirmed' },
    ], [
      { fromPlayerId: 'ana', toPlayerId: 'beto', amount: 500, status: 'pending' },
    ])).toEqual([{ from: 'ana', to: 'beto', amount: 500 }])
  })
})
