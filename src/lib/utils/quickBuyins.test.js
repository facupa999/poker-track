import { describe, expect, it } from 'vitest'
import { getQuickBuyinAmounts } from './quickBuyins.js'

describe('compras rápidas', () => {
  it('incluye el promedio si coincide con un escalón de $2.000', () => {
    expect(getQuickBuyinAmounts(8000)).toEqual([4000, 6000, 8000])
    expect(getQuickBuyinAmounts(4000)).toEqual([4000])
  })

  it('nunca redondea un monto rápido por encima del promedio', () => {
    expect(getQuickBuyinAmounts(7999.9)).toEqual([4000, 6000])
    expect(getQuickBuyinAmounts(5000)).toEqual([4000])
  })

  it('no ofrece una compra cuando no hay promedio suficiente o válido', () => {
    for (const average of [0, 3999, -1, NaN, Infinity]) {
      expect(getQuickBuyinAmounts(average)).toEqual([])
    }
  })
})
