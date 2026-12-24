import { describe, expect, it } from 'vitest'
import { reconcileCashoutAmounts } from './cashoutAdjustment.js'

const playerIds = ['ana', 'beto', 'carla']

describe('reconcileCashoutAmounts', () => {
  it('deja intactos los importes cuando el pozo ya coincide', () => {
    expect(reconcileCashoutAmounts({
      amounts: { ana: 500, beto: 300, carla: 200 },
      playerIds,
      expectedTotal: 1000,
    })).toEqual({
      ok: true,
      amounts: { ana: 500, beto: 300, carla: 200 },
      adjustments: [],
    })
  })

  it('reparte los pesos faltantes entre todos sin perder el resto', () => {
    const result = reconcileCashoutAmounts({
      amounts: { ana: 300, beto: 300, carla: 300 },
      playerIds,
      expectedTotal: 1000,
      mode: 'split',
    })
    expect(result.amounts).toEqual({ ana: 334, beto: 333, carla: 333 })
    if (!result.ok) throw new Error(result.reason)
    expect(Object.values(result.amounts).reduce((sum, amount) => sum + amount, 0)).toBe(1000)
  })

  it('reparte un sobrante sin generar cash-outs negativos', () => {
    const result = reconcileCashoutAmounts({
      amounts: { ana: 1, beto: 100, carla: 100 },
      playerIds,
      expectedTotal: 100,
      mode: 'split',
    })
    expect(result.amounts).toEqual({ ana: 0, beto: 49, carla: 51 })
    if (!result.ok) throw new Error(result.reason)
    expect(Object.values(result.amounts).reduce((sum, amount) => sum + amount, 0)).toBe(100)
  })

  it('asigna toda la diferencia a un solo jugador', () => {
    expect(reconcileCashoutAmounts({
      amounts: { ana: 500, beto: 300, carla: 100 },
      playerIds,
      expectedTotal: 1000,
      mode: 'single',
      playerId: 'beto',
    }).amounts).toEqual({ ana: 500, beto: 400, carla: 100 })
  })

  it('rechaza asignar un sobrante mayor al cash-out del responsable', () => {
    expect(reconcileCashoutAmounts({
      amounts: { ana: 10, beto: 100, carla: 100 },
      playerIds,
      expectedTotal: 100,
      mode: 'single',
      playerId: 'ana',
    })).toMatchObject({ ok: false })
  })
})
