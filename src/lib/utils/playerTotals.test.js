import { describe, expect, it } from 'vitest'
import { calculateAverageEntry } from './playerTotals.js'

describe('entrada promedio', () => {
  it('calcula el promedio entre jugadores con compras confirmadas', () => {
    expect(calculateAverageEntry([4000, 6000, 0])).toBe(5000)
  })

  it('devuelve cero cuando todavía no hay entradas', () => {
    expect(calculateAverageEntry([0, 0])).toBe(0)
  })
})
