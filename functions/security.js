import { createHash, randomUUID } from 'node:crypto'

export const RATE_LIMITS = Object.freeze({
  preparePlayerResults: { limit: 120, windowMs: 60 * 60 * 1000 },
  createSession: { limit: 10, windowMs: 60 * 60 * 1000 },
  createInviteLink: { limit: 30, windowMs: 60 * 60 * 1000 },
  joinFromInvite: { limit: 30, windowMs: 60 * 60 * 1000 },
  addPlayersToSession: { limit: 30, windowMs: 60 * 60 * 1000 },
  removePlayer: { limit: 30, windowMs: 60 * 60 * 1000 },
  cancelSession: { limit: 10, windowMs: 60 * 60 * 1000 },
  closeWithoutResults: { limit: 30, windowMs: 60 * 60 * 1000 },
  createBuyin: { limit: 60, windowMs: 60 * 60 * 1000 },
  resolveBuyin: { limit: 120, windowMs: 60 * 60 * 1000 },
  cancelBuyin: { limit: 60, windowMs: 60 * 60 * 1000 },
  transferSessionAdmin: { limit: 30, windowMs: 60 * 60 * 1000 },
  requestEarlyExit: { limit: 30, windowMs: 60 * 60 * 1000 },
  resolveEarlyExit: { limit: 60, windowMs: 60 * 60 * 1000 },
  correctEarlyExit: { limit: 30, windowMs: 60 * 60 * 1000 },
  recordAdvancePayment: { limit: 30, windowMs: 60 * 60 * 1000 },
  resolveAdvancePayment: { limit: 60, windowMs: 60 * 60 * 1000 },
  correctAdvancePayment: { limit: 30, windowMs: 60 * 60 * 1000 },
  reactivatePlayer: { limit: 30, windowMs: 60 * 60 * 1000 },
  replaceCashouts: { limit: 30, windowMs: 60 * 60 * 1000 },
  finalizeSession: { limit: 10, windowMs: 60 * 60 * 1000 },
  setSessionStage: { limit: 30, windowMs: 60 * 60 * 1000 },
  setSettlementStatus: { limit: 120, windowMs: 60 * 60 * 1000 },
  settleAllPayments: { limit: 30, windowMs: 60 * 60 * 1000 },
  setSettlementAlias: { limit: 30, windowMs: 60 * 60 * 1000 },
  getSettlementAlias: { limit: 120, windowMs: 60 * 60 * 1000 },
  recordSettlementCashPayment: { limit: 30, windowMs: 60 * 60 * 1000 },
  mcpAccess: { limit: 30, windowMs: 60 * 60 * 1000 },
  mcp: { limit: 600, windowMs: 60 * 60 * 1000 },
  submitSuggestion: { limit: 5, windowMs: 60 * 60 * 1000 },
})

export function stableDocumentId(...parts) {
  return createHash('sha256').update(parts.join('\u0000')).digest('hex')
}

export function parseRequestedPlayers(players, createGuestId = randomUUID) {
  if (!Array.isArray(players)) throw new TypeError('La lista de jugadores no es válida')
  return players.map((player) => {
    if (!player || typeof player !== 'object') throw new TypeError('Hay un jugador inválido')
    if (typeof player.userId === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(player.userId)) {
      return { kind: 'registered', userId: player.userId }
    }
    const displayName = typeof player.displayName === 'string'
      ? player.displayName.trim().replace(/\s+/g, ' ')
      : ''
    if (!displayName || displayName.length > 80) throw new TypeError('Hay un invitado inválido')
    return {
      kind: 'guest',
      player: { userId: null, playerId: `guest-${createGuestId()}`, displayName },
    }
  })
}

export function canonicalDisplayName(profile, authUser) {
  const profileName = typeof profile?.displayName === 'string' ? profile.displayName.trim() : ''
  const authName = typeof authUser?.displayName === 'string' ? authUser.displayName.trim() : ''
  if (profileName && profileName.length <= 80) return profileName
  if (authName && authName.length <= 80) return authName
  return 'Jugador'
}

export function nextRateLimitState(previous, nowMs, config) {
  const previousStart = previous?.windowStartedAt?.toMillis?.()
  const sameWindow = Number.isFinite(previousStart) && nowMs - previousStart < config.windowMs
  const windowStartedAtMs = sameWindow ? previousStart : nowMs
  const count = sameWindow ? (Number.isSafeInteger(previous.count) ? previous.count + 1 : 1) : 1
  return {
    allowed: count <= config.limit,
    count,
    windowStartedAtMs,
    retryAfterMs: Math.max(0, config.windowMs - (nowMs - windowStartedAtMs)),
  }
}

export function potContributionDelta(before, after, contribution) {
  return contribution(after) - contribution(before)
}
