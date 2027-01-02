import { describe, expect, it } from 'vitest'
import {
  MAX_TRANSACTION_AMOUNT,
  BUYIN_REQUEST_COOLDOWN_MS,
  buyinRequestBlockReason,
  buyinRequestId,
  canCreateBuyinForPlayer,
  cashoutDocumentId,
  closingMillis,
  confirmedContribution,
  currentAdminId,
  formatSessionName,
  isValidAmount,
  isActiveSessionStatus,
  isSessionOpenForPlay,
  normalizeCashoutAmounts,
  normalizeHostName,
  playerState,
  shouldNotifyAdminAddedBuyin,
  sessionStage,
} from './finance.js'

const players = [
  { userId: 'ana', displayName: 'Ana' },
  { userId: null, playerId: 'guest-beto', displayName: 'Beto' },
]

describe('dominio financiero de Functions', () => {
  it('mantiene compatibilidad y bloquea cambios durante el cierre', () => {
    expect(sessionStage({ status: 'active' })).toBe('active')
    expect(isSessionOpenForPlay({ status: 'active' })).toBe(true)
    expect(isSessionOpenForPlay({ status: 'active', stage: 'cashout' })).toBe(false)
    expect(isSessionOpenForPlay({ status: 'active', stage: 'settlement' })).toBe(false)
    expect(isSessionOpenForPlay({ status: 'closed', stage: 'active' })).toBe(false)
  })

  it('genera el nombre de sesión con fecha y hora de Buenos Aires', () => {
    expect(formatSessionName(new Date('2026-08-20T03:45:00Z'))).toBe('20/08/2026 00:45')
  })

  it('fecha un cierre tardío dentro del día en que se jugó la partida', () => {
    const createdAt = Date.parse('2026-08-30T19:43:00Z')
    for (const [now, expected] of [
      ['2026-08-31T05:10:00Z', '2026-08-31T05:10:00Z'],
      ['2026-10-04T23:09:41.540Z', '2026-08-30T23:09:41.540Z'],
      ['2026-10-05T12:00:00Z', '2026-08-31T12:00:00Z'],
      ['2026-08-30T19:42:59Z', '2026-08-30T19:42:59Z'],
    ]) expect(closingMillis(createdAt, Date.parse(now))).toBe(Date.parse(expected))
    expect(closingMillis(undefined, createdAt)).toBe(createdAt)
  })

  it('normaliza el nombre opcional de la casa', () => {
    expect(normalizeHostName('  Ana   María ')).toBe('Ana María')
    expect(normalizeHostName(null)).toBe('')
  })

  it('limita montos a enteros seguros y al máximo de negocio', () => {
    expect(isValidAmount(4000)).toBe(true)
    expect(isValidAmount(MAX_TRANSACTION_AMOUNT)).toBe(true)
    expect(isValidAmount(MAX_TRANSACTION_AMOUNT + 1)).toBe(false)
    expect(isValidAmount(10.5)).toBe(false)
    expect(isValidAmount(0)).toBe(false)
    expect(isValidAmount(0, { allowZero: true })).toBe(true)
  })

  it('exige exactamente un cash-out válido por jugador', () => {
    expect(normalizeCashoutAmounts(players, { ana: 6000, 'guest-beto': 2000 })).toEqual([
      { playerId: 'ana', amount: 6000 },
      { playerId: 'guest-beto', amount: 2000 },
    ])
    expect(normalizeCashoutAmounts(players, { ana: 6000 })).toBeNull()
    expect(normalizeCashoutAmounts(players, { ana: 6000, 'guest-beto': -1 })).toBeNull()
    expect(normalizeCashoutAmounts(players, { ana: 6000, 'guest-beto': 2000, intruso: 1 })).toBeNull()
  })

  it('genera ids deterministas separados por propósito y jugador', () => {
    expect(buyinRequestId('session', 'ana')).toBe(buyinRequestId('session', 'ana'))
    expect(buyinRequestId('session', 'ana')).not.toBe(buyinRequestId('session', 'beto'))
    expect(cashoutDocumentId('session', 'ana')).not.toBe(buyinRequestId('session', 'ana'))
  })

  it('bloquea solicitudes pendientes y aplica cooldown después de resolver', () => {
    const now = 1_000_000
    expect(buyinRequestBlockReason({ active: true }, now)).toBe('pending')
    expect(buyinRequestBlockReason({
      active: false,
      createdAt: { toMillis: () => now - BUYIN_REQUEST_COOLDOWN_MS - 10_000 },
      resolvedAt: { toMillis: () => now - BUYIN_REQUEST_COOLDOWN_MS + 1 },
    }, now)).toBe('cooldown')
    expect(buyinRequestBlockReason({
      active: false,
      resolvedAt: { toMillis: () => now - BUYIN_REQUEST_COOLDOWN_MS },
    }, now)).toBeNull()
  })

  it('permite al admin cargar compras de cualquier jugador y al resto solo la propia', () => {
    const registeredPlayer = { userId: 'ana', displayName: 'Ana' }
    const guestPlayer = { userId: null, playerId: 'guest-beto', displayName: 'Beto' }

    expect(canCreateBuyinForPlayer(registeredPlayer, 'admin', 'admin')).toBe(true)
    expect(canCreateBuyinForPlayer(guestPlayer, 'admin', 'admin')).toBe(true)
    expect(canCreateBuyinForPlayer(registeredPlayer, 'ana', 'admin')).toBe(true)
    expect(canCreateBuyinForPlayer(registeredPlayer, 'beto', 'admin')).toBe(false)
    expect(canCreateBuyinForPlayer(guestPlayer, 'ana', 'admin')).toBe(false)
  })

  it('notifica solo compras no iniciales cargadas por el admin a otro registrado', () => {
    const session = { adminId: 'admin', playerIds: ['admin', 'ana'] }
    const buyin = {
      playerId: 'ana', addedBy: 'admin', status: 'confirmed', isInitial: false,
    }

    expect(shouldNotifyAdminAddedBuyin(buyin, session)).toBe(true)
    expect(shouldNotifyAdminAddedBuyin({ ...buyin, status: 'pending' }, session)).toBe(false)
    expect(shouldNotifyAdminAddedBuyin({ ...buyin, isInitial: true }, session)).toBe(false)
    expect(shouldNotifyAdminAddedBuyin({ ...buyin, playerId: 'admin' }, session)).toBe(false)
    expect(shouldNotifyAdminAddedBuyin({ ...buyin, playerId: 'guest-beto' }, session)).toBe(false)
  })

  it('solo suma contribuciones confirmadas y válidas', () => {
    expect(confirmedContribution({ status: 'confirmed', amount: 4000 })).toBe(4000)
    expect(confirmedContribution({ status: 'pending', amount: 4000 })).toBe(0)
    expect(confirmedContribution({ status: 'confirmed', amount: Number.MAX_SAFE_INTEGER })).toBe(0)
  })

  it('rechaza un segundo cierre sobre una partida ya cerrada', () => {
    expect(isActiveSessionStatus('active')).toBe(true)
    expect(isActiveSessionStatus('closed')).toBe(false)
  })

  it('mantiene compatibilidad con admin y estado de jugador anteriores', () => {
    expect(currentAdminId({ adminId: 'nuevo', createdBy: 'creador' })).toBe('nuevo')
    expect(currentAdminId({ createdBy: 'creador' })).toBe('creador')
    expect(playerState({ displayName: 'Anterior' })).toBe('active')
    expect(playerState({ state: 'departed' })).toBe('departed')
  })
})
