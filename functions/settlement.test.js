import { describe, expect, it } from 'vitest'
import { calculateTransfers, settlementValidationError } from './settlement.js'
import { calculateSettlement } from '../src/lib/utils/settlement.js'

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

  it('resuelve coincidencias exactas antes de repartir los saldos restantes', () => {
    const table = ['a', 'b', 'c', 'd', 'e'].map((userId) => ({ userId, displayName: userId }))
    const buyins = [8, 7, 5].map((amount, index) => ({ playerId: table[index].userId, amount, status: 'confirmed' }))
    const cashouts = [{ playerId: 'd', amount: 12 }, { playerId: 'e', amount: 8 }]
    expect(calculateTransfers(table, buyins, cashouts)).toEqual([
      { from: 'a', to: 'e', amount: 8 },
      { from: 'b', to: 'd', amount: 7 },
      { from: 'c', to: 'd', amount: 5 },
    ])
  })

  it('conserva el mismo resultado con empates y entradas en distinto orden', () => {
    const table = ['a', 'b', 'c', 'd'].map((userId) => ({ userId, displayName: userId }))
    const buyins = ['a', 'b'].map((playerId) => ({ playerId, amount: 10, status: 'confirmed' }))
    const cashouts = ['c', 'd'].map((playerId) => ({ playerId, amount: 10 }))
    const expected = [{ from: 'a', to: 'c', amount: 10 }, { from: 'b', to: 'd', amount: 10 }]
    expect(calculateTransfers(table, buyins, cashouts)).toEqual(expected)
    expect(calculateTransfers([...table].reverse(), [...buyins].reverse(), [...cashouts].reverse())).toEqual(expected)
    expect(calculateSettlement(table, buyins, cashouts).map(({ fromName, toName, ...transfer }) => transfer)).toEqual(expected)
  })

  it('liquida exactamente los saldos de invitados, retiros y pagos previos a un reingreso', () => {
    const table = [
      { userId: 'ana', displayName: 'Ana', state: 'departed' },
      { playerId: 'guest-a', displayName: 'Leo' },
      { playerId: 'guest-b', displayName: 'Leo' },
    ]
    const buyins = [
      { playerId: 'ana', amount: 1000, status: 'confirmed' },
      { playerId: 'ana', amount: 500, status: 'confirmed' },
      { playerId: 'guest-a', amount: 1000, status: 'confirmed' },
      { playerId: 'guest-b', amount: 1000, status: 'confirmed' },
    ]
    const cashouts = [{ playerId: 'guest-a', amount: 1000 }, { playerId: 'guest-b', amount: 1750 }]
    const exits = [
      { playerId: 'ana', cashoutAmount: 100, status: 'superseded' },
      { playerId: 'ana', cashoutAmount: 500, status: 'confirmed' },
      { playerId: 'ana', cashoutAmount: 250, status: 'confirmed' },
    ]
    const payments = [{ fromPlayerId: 'ana', toPlayerId: 'guest-a', amount: 500, status: 'confirmed' }]
    expect(settlementValidationError(table, buyins, cashouts, exits, payments)).toBe('')
    const balances = new Map([['ana', 250], ['guest-a', 500], ['guest-b', -750]])
    for (const { from, to, amount } of calculateTransfers(table, buyins, cashouts, exits, payments)) {
      expect(Number.isSafeInteger(amount) && amount > 0).toBe(true)
      expect(from).not.toBe(to)
      balances.set(from, balances.get(from) - amount)
      balances.set(to, balances.get(to) + amount)
    }
    expect([...balances.values()]).toEqual([0, 0, 0])
  })

  it('no confunde un identificador legacy con una propiedad de Object', () => {
    const table = [{ displayName: '__proto__' }, { displayName: 'constructor' }]
    expect(calculateTransfers(table, [{ playerId: '__proto__', amount: 10, status: 'confirmed' }], [
      { playerId: 'constructor', amount: 10 },
    ])).toEqual([{ from: '__proto__', to: 'constructor', amount: 10 }])
  })
})

describe('validaci\u00f3n del cierre', () => {
  const table = players.slice(0, 2)
  const buyins = [{ playerId: 'ana', amount: 1000, status: 'confirmed' }]
  const cashouts = [{ playerId: 'ana', amount: 0 }, { playerId: 'beto', amount: 1000 }]

  it('admite cero fichas y jugadores legacy sin estado expl\u00edcito', () => {
    expect(settlementValidationError(table, buyins, cashouts)).toBe('')
  })

  it('exige el cash-out de cada jugador aunque las sumas globales coincidan', () => {
    expect(settlementValidationError(table, buyins, [cashouts[1]])).toContain('todos los jugadores activos')
    expect(settlementValidationError(table, buyins, [cashouts[1], cashouts[1]])).toContain('duplicados')
    expect(settlementValidationError(table, buyins, [cashouts[0], { playerId: 'intruso', amount: 1000 }])).toContain('inv\u00e1lido')
  })

  it.each([NaN, Infinity, -1, 0.5, '1000', Number.MAX_SAFE_INTEGER + 1])('rechaza el monto inv\u00e1lido %s', (amount) => {
    expect(settlementValidationError(table, buyins, [cashouts[0], { playerId: 'beto', amount }])).toContain('inv\u00e1lido')
  })

  it('rechaza referencias desconocidas en las fuentes financieras confirmadas', () => {
    expect(settlementValidationError(table, [{ ...buyins[0], playerId: 'intruso' }], cashouts)).toContain('compras confirmadas')
    expect(settlementValidationError(table, buyins, cashouts, [{ playerId: 'intruso', cashoutAmount: 0, status: 'confirmed' }])).toContain('salidas confirmadas')
    expect(settlementValidationError(table, buyins, cashouts, [], [{ fromPlayerId: 'ana', toPlayerId: 'intruso', amount: 1, status: 'confirmed' }])).toContain('pagos anticipados')
    expect(settlementValidationError(table, buyins, cashouts, [], [{ fromPlayerId: 'ana', toPlayerId: 'ana', amount: 1, status: 'confirmed' }])).toContain('pagos anticipados')
  })

  it('comprueba l\u00edmites por operaci\u00f3n, totales seguros y balance del pozo', () => {
    expect(settlementValidationError(table, buyins, cashouts, [], [], { maxAmount: 999 })).toContain('inv\u00e1lido')
    expect(settlementValidationError(table, buyins, [cashouts[0], { playerId: 'beto', amount: 999 }])).toContain('pozo confirmado')
    const largeBuyins = table.map((player) => ({ playerId: player.userId, amount: Number.MAX_SAFE_INTEGER, status: 'confirmed' }))
    const largeCashouts = table.map((player) => ({ playerId: player.userId, amount: Number.MAX_SAFE_INTEGER }))
    expect(settlementValidationError(table, largeBuyins, largeCashouts)).toContain('superan el rango')
  })

  it('exige jugadores \u00fanicos y una salida confirmada para cada retirado', () => {
    expect(settlementValidationError([table[0], table[0]], buyins, cashouts)).toContain('identificadores \u00fanicos')
    expect(settlementValidationError([{ ...table[0], state: 'exit_pending' }, table[1]], buyins, cashouts)).toContain('salida sin resolver')
    expect(settlementValidationError([{ ...table[0], state: 'departed' }, table[1]], buyins, [cashouts[1]])).toContain('sin una salida confirmada')
    expect(settlementValidationError([{ ...table[0], state: 'departed' }, table[1]], buyins, [cashouts[1]], [
      { playerId: 'ana', cashoutAmount: 0, status: 'confirmed' },
    ])).toBe('')
  })
})
