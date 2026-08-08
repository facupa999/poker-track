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
    expect(transfers).toEqual([{ from: 'beto', fromName: 'Beto', to: 'ana', toName: 'Ana', amount: 250 }])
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
    expect(transfers).toEqual([{ from: 'beto', fromName: 'Beto', to: 'ana', toName: 'Ana', amount: 500 }])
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
    expect(transfers[0]).toMatchObject({ from: 'guest-b', to: 'guest-a', amount: 100 })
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
})
