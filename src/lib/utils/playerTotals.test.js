import { describe, expect, it } from 'vitest'
import { calculateAverageEntry } from './playerTotals.js'

describe('entrada promedio', () => {
  it('calcula el promedio entre jugadores con compras confirmadas', () => {
    expect(calculateAverageEntry([4000, 6000, 0])).toBe(5000)
  })

  it('devuelve cero cuando todavía no hay entradas', () => {
    expect(calculateAverageEntry([0, 0])).toBe(0)
  })

  it('conserva las fracciones para no habilitar compras por encima del promedio real', () => {
    expect(calculateAverageEntry([6000, 6000, 5999])).toBeCloseTo(5999.6666667)
    expect(calculateAverageEntry([6000, 6000, 5999])).toBeLessThan(6000)
  })
})
