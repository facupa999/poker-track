import { expect, it } from 'vitest'
import { daysOpen } from './daysOpen.js'

const now = Date.parse('2026-12-30T21:00:00Z')
/** @param {string} date */
const at = (date) => ({ seconds: Date.parse(date) / 1000 })

it('cuenta los días completos de una partida que nadie cerró', () => {
  expect(daysOpen({ status: 'active', createdAt: at('2026-12-29T21:00:01Z') }, now)).toBe(0)
  expect(daysOpen({ status: 'active', createdAt: at('2026-12-29T21:00:00Z') }, now)).toBe(1)
  expect(daysOpen({ status: 'active', createdAt: at('2026-08-17T21:00:00Z') }, now)).toBe(135)
})

it('no marca partidas terminadas, sin fecha ni con el reloj del dispositivo atrasado', () => {
  for (const status of ['closed', 'unrecorded', 'cancelled']) {
    expect(daysOpen({ status, createdAt: at('2026-08-17T21:00:00Z') }, now)).toBe(0)
  }
  expect(daysOpen({ status: 'active' }, now)).toBe(0)
  expect(daysOpen({ status: 'active', createdAt: at('2027-01-02T00:00:00Z') }, now)).toBe(0)
})
