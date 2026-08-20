import { describe, expect, it } from 'vitest'
import {
  canonicalDisplayName,
  nextRateLimitState,
  parseRequestedPlayers,
  potContributionDelta,
  stableDocumentId,
} from './security.js'

describe('controles de seguridad de Functions', () => {
  it('ignora nombres e ids de invitados suministrados por el cliente', () => {
    const players = parseRequestedPlayers([
      { userId: 'user-1', displayName: 'Nombre falsificado' },
      { playerId: 'guest-controlado', displayName: '  Ana   María  ' },
    ], () => 'server-id')
    expect(players).toEqual([
      { kind: 'registered', userId: 'user-1' },
      { kind: 'guest', player: { userId: null, playerId: 'guest-server-id', displayName: 'Ana María' } },
    ])
  })

  it('prioriza el perfil público y usa Auth como respaldo', () => {
    expect(canonicalDisplayName({ displayName: 'Perfil' }, { displayName: 'Auth' })).toBe('Perfil')
    expect(canonicalDisplayName(null, { displayName: 'Auth' })).toBe('Auth')
    expect(canonicalDisplayName(null, null)).toBe('Jugador')
  })

  it('aplica una cuota fija y calcula cuándo reintentar', () => {
    const config = { limit: 2, windowMs: 1000 }
    const timestamp = (value) => ({ toMillis: () => value })
    expect(nextRateLimitState(null, 1000, config)).toMatchObject({ allowed: true, count: 1 })
    expect(nextRateLimitState({ count: 1, windowStartedAt: timestamp(1000) }, 1500, config))
      .toMatchObject({ allowed: true, count: 2, retryAfterMs: 500 })
    expect(nextRateLimitState({ count: 2, windowStartedAt: timestamp(1000) }, 1501, config).allowed).toBe(false)
    expect(nextRateLimitState({ count: 99, windowStartedAt: timestamp(1000) }, 2000, config))
      .toMatchObject({ allowed: true, count: 1 })
  })

  it('genera ids deterministas para locks y eventos', () => {
    expect(stableDocumentId('user', 'action')).toBe(stableDocumentId('user', 'action'))
    expect(stableDocumentId('user', 'action')).not.toBe(stableDocumentId('user', 'other'))
  })

  it('calcula solamente el delta de contribución confirmado', () => {
    const contribution = (item) => item?.status === 'confirmed' ? item.amount : 0
    expect(potContributionDelta({ status: 'pending', amount: 1000 }, { status: 'confirmed', amount: 1000 }, contribution)).toBe(1000)
    expect(potContributionDelta({ status: 'confirmed', amount: 1000 }, { status: 'cancelled', amount: 1000 }, contribution)).toBe(-1000)
    expect(potContributionDelta({ status: 'pending', amount: 1000 }, { status: 'rejected', amount: 1000 }, contribution)).toBe(0)
  })
})
