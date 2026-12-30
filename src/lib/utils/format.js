import { sessionDateKey, timestampMillis } from './playerStats.js'

const dateTimeFormat = new Intl.DateTimeFormat('es-AR', {
  timeZone: 'America/Argentina/Buenos_Aires',
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

/** @param {number} amount */
export function formatMoney(amount) {
  return (amount < 0 ? '−' : '') + '$' + Math.abs(amount).toLocaleString('es-AR', { maximumFractionDigits: 0 })
}

/** @param {number} amount */
export function formatSignedMoney(amount) {
  return (amount > 0 ? '+' : '') + formatMoney(amount)
}

/** @param {DateValue} value */
export function formatDay(value) {
  return sessionDateKey(value).split('-').reverse().join('/')
}

/** @param {DateValue} value */
export function formatDateTime(value) {
  const millis = timestampMillis(value)
  return millis === null ? '' : dateTimeFormat.format(millis).replace(',', '')
}
