import { describe, expect, it } from 'vitest'
import { emptySessionReadiness, isSessionReady } from './sessionReadiness.js'

describe('estado de carga de una partida', () => {
  it('no habilita acciones con datos financieros parciales', () => {
    const readiness = { ...emptySessionReadiness(), session: true, buyins: true, cashouts: true }
    expect(isSessionReady(readiness)).toBe(false)
  })

  it('habilita acciones recién después de recibir las cuatro fuentes', () => {
    expect(isSessionReady({ session: true, buyins: true, cashouts: true, settlements: true })).toBe(true)
  })
})
