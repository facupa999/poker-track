import { describe, expect, it } from 'vitest'
import { calculateSettlement } from './settlement.js'

const players = [
  { userId: 'ana', displayName: 'Ana' },
  { userId: 'beto', displayName: 'Beto' },
  { playerId: 'guest-1', userId: null, displayName: 'Invitado' },
]

describe('calculateSettlement', () => {
  it('calcula una transferencia simple', () => {
    const transfers = calculateSettlement(players.slice(0, 2), [
      { playerId: 'ana', amount: 1000, status: 'confirmed' },
      { playerId: 'beto', amount: 500, status: 'confirmed' },
    ], [
      { playerId: 'ana', amount: 750 },
      { playerId: 'beto', amount: 750 },
    ])
    expect(transfers).toEqual([{ from: 'ana', fromName: 'Ana', to: 'beto', toName: 'Beto', amount: 250 }])
  })

  it('omite compras rechazadas y canceladas', () => {
    const transfers = calculateSettlement(players.slice(0, 2), [
      { playerId: 'ana', amount: 1000, status: 'confirmed' },
      { playerId: 'ana', amount: 500, status: 'rejected' },
      { playerId: 'beto', amount: 300, status: 'cancelled' },
    ], [
      { playerId: 'ana', amount: 500 },
      { playerId: 'beto', amount: 500 },
    ])
    expect(transfers).toEqual([{ from: 'ana', fromName: 'Ana', to: 'beto', toName: 'Beto', amount: 500 }])
  })

  it('mantiene invitados con el mismo nombre separados por su id', () => {
    const duplicateGuests = [
      { playerId: 'guest-a', userId: null, displayName: 'Leo' },
      { playerId: 'guest-b', userId: null, displayName: 'Leo' },
    ]
    const transfers = calculateSettlement(duplicateGuests, [
      { playerId: 'guest-a', amount: 200, status: 'confirmed' },
      { playerId: 'guest-b', amount: 100, status: 'confirmed' },
    ], [
      { playerId: 'guest-a', amount: 100 },
      { playerId: 'guest-b', amount: 200 },
    ])
    expect(transfers).toHaveLength(1)
    expect(transfers[0]).toMatchObject({ from: 'guest-a', to: 'guest-b', amount: 100 })
  })

  it('no genera transferencias cuando todos quedan en cero', () => {
    expect(calculateSettlement(players, [], [])).toEqual([])
  })

  it('resuelve varios deudores y acreedores', () => {
    const multiPlayers = ['a', 'b', 'c', 'd'].map((id) => ({ userId: id, displayName: id.toUpperCase() }))
    const transfers = calculateSettlement(multiPlayers, [
      { playerId: 'a', amount: 1000, status: 'confirmed' },
      { playerId: 'b', amount: 500, status: 'confirmed' },
    ], [
      { playerId: 'c', amount: 1200 },
      { playerId: 'd', amount: 300 },
    ])
    expect(transfers).toHaveLength(3)
    expect(transfers.reduce((total, transfer) => total + transfer.amount, 0)).toBe(1500)
  })

  it('incluye cash-outs anticipados y mantiene al ganador retirado como acreedor', () => {
    const transfers = calculateSettlement(players.slice(0, 2), [
      { playerId: 'ana', amount: 1000, status: 'confirmed' },
      { playerId: 'beto', amount: 1000, status: 'confirmed' },
    ], [
      { playerId: 'beto', amount: 500 },
    ], [
      { playerId: 'ana', cashoutAmount: 1500, status: 'confirmed' },
    ])
    expect(transfers).toEqual([{ from: 'beto', fromName: 'Beto', to: 'ana', toName: 'Ana', amount: 500 }])
  })

  it('traslada al custodio la deuda cubierta por un pago anticipado', () => {
    const transfers = calculateSettlement(players, [
      { playerId: 'ana', amount: 1000, status: 'confirmed' },
      { playerId: 'beto', amount: 1000, status: 'confirmed' },
      { playerId: 'guest-1', amount: 1000, status: 'confirmed' },
    ], [
      { playerId: 'beto', amount: 500 },
      { playerId: 'guest-1', amount: 1500 },
    ], [
      { playerId: 'ana', cashoutAmount: 1000, status: 'confirmed' },
    ], [
      { fromPlayerId: 'beto', toPlayerId: 'ana', amount: 500, status: 'confirmed' },
    ])
    expect(transfers).toEqual([{ from: 'ana', fromName: 'Ana', to: 'guest-1', toName: 'Invitado', amount: 500 }])
  })

  it('ignora salidas sustituidas y pagos sin confirmar', () => {
    const transfers = calculateSettlement(players.slice(0, 2), [
      { playerId: 'ana', amount: 1000, status: 'confirmed' },
      { playerId: 'beto', amount: 1000, status: 'confirmed' },
    ], [{ playerId: 'beto', amount: 1500 }], [
      { playerId: 'ana', cashoutAmount: 250, status: 'superseded' },
      { playerId: 'ana', cashoutAmount: 500, status: 'confirmed' },
    ], [
      { fromPlayerId: 'ana', toPlayerId: 'beto', amount: 500, status: 'pending' },
    ])
    expect(transfers).toEqual([{ from: 'ana', fromName: 'Ana', to: 'beto', toName: 'Beto', amount: 500 }])
  })

  it('conserva pagos anteriores después de un reingreso y una segunda salida', () => {
    const transfers = calculateSettlement(players.slice(0, 2), [
      { playerId: 'ana', amount: 1000, status: 'confirmed' },
      { playerId: 'ana', amount: 500, status: 'confirmed' },
      { playerId: 'beto', amount: 1000, status: 'confirmed' },
    ], [{ playerId: 'beto', amount: 1750 }], [
      { playerId: 'ana', cashoutAmount: 500, status: 'confirmed' },
      { playerId: 'ana', cashoutAmount: 250, status: 'confirmed' },
    ], [
      { fromPlayerId: 'ana', toPlayerId: 'beto', amount: 500, status: 'confirmed' },
    ])
    expect(transfers).toEqual([{ from: 'ana', fromName: 'Ana', to: 'beto', toName: 'Beto', amount: 250 }])
  })
})
