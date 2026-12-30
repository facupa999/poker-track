import { describe, expect, it } from 'vitest'
import { formatDateTime, formatDay, formatMoney, formatSignedMoney } from './format.js'

describe('formato de montos y fechas', () => {
  it('usa siempre el punto de miles argentino y no muestra centavos', () => {
    expect(formatMoney(56000)).toBe('$56.000')
    expect(formatMoney(1234567)).toBe('$1.234.567')
    expect(formatMoney(6222.22)).toBe('$6.222')
    expect(formatMoney(-2000)).toBe('−$2.000')
    expect(formatMoney(0)).toBe('$0')
  })

  it('agrega el signo a los resultados y deja el empate sin signo', () => {
    expect(formatSignedMoney(2000)).toBe('+$2.000')
    expect(formatSignedMoney(-2000)).toBe('−$2.000')
    expect(formatSignedMoney(0)).toBe('$0')
  })

  it('muestra el día de Argentina y queda vacío si no hay fecha', () => {
    expect(formatDay({ seconds: new Date('2026-09-08T02:59:59Z').getTime() / 1000 })).toBe('07/09/2026')
    expect(formatDay(null)).toBe('')
  })

  it('muestra la hora de Argentina en formato de 24 horas', () => {
    expect(formatDateTime(new Date('2026-12-30T19:20:14Z'))).toBe('30/12/2026 16:20')
    expect(formatDateTime(new Date('2026-12-31T03:05:00Z'))).toBe('31/12/2026 00:05')
    expect(formatDateTime(null)).toBe('')
  })
})
