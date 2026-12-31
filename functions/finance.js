import { createHash } from 'node:crypto'
import { playerKey } from './sessionPlayers.js'

export const MAX_TRANSACTION_AMOUNT = 100_000_000
export const MAX_CANCEL_REASON_LENGTH = 240
export const MAX_HOST_NAME_LENGTH = 80
export const BUYIN_REQUEST_COOLDOWN_MS = 30_000
const DAY_MS = 24 * 60 * 60 * 1000

export function isValidAmount(amount, { allowZero = false } = {}) {
  return Number.isSafeInteger(amount)
    && amount <= MAX_TRANSACTION_AMOUNT
    && (allowZero ? amount >= 0 : amount > 0)
}

export function normalizeHostName(value) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : ''
}

export function formatSessionName(date) {
  const parts = new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${values.day}/${values.month}/${values.year} ${values.hour}:${values.minute}`
}

function stableId(...parts) {
  return createHash('sha256').update(parts.join('\u0000')).digest('hex')
}

export function buyinRequestId(sessionId, playerId) {
  return stableId('buyin-request', sessionId, playerId)
}

export function cashoutDocumentId(sessionId, playerId) {
  return stableId('cashout', sessionId, playerId)
}

export function currentAdminId(session) {
  return session?.adminId || session?.createdBy || ''
}

export function canCreateBuyinForPlayer(player, actorId, adminId) {
  if (!player || !actorId) return false
  return actorId === adminId || player.userId === actorId
}

export function shouldNotifyAdminAddedBuyin(buyin, session) {
  return buyin?.status === 'confirmed'
    && !buyin.isInitial
    && buyin.addedBy !== buyin.playerId
    && Array.isArray(session?.playerIds)
    && session.playerIds.includes(buyin.playerId)
}

export function playerState(player) {
  return player?.state || 'active'
}

export function isCurrentExit(exit) {
  return exit?.status === 'confirmed'
}

export function buyinRequestBlockReason(previous, nowMs = Date.now()) {
  if (previous?.active) return 'pending'
  const lastActivity = previous?.resolvedAt || previous?.createdAt
  if (lastActivity?.toMillis?.() > nowMs - BUYIN_REQUEST_COOLDOWN_MS) return 'cooldown'
  return null
}

export function confirmedContribution(buyin) {
  return buyin?.status === 'confirmed' && isValidAmount(buyin.amount) ? buyin.amount : 0
}

export function isActiveSessionStatus(status) {
  return status === 'active'
}

export function sessionStage(session) {
  return session?.stage || 'active'
}

export function isSessionOpenForPlay(session) {
  return isActiveSessionStatus(session?.status) && sessionStage(session) === 'active'
}

// A game closed or corrected days later still belongs to the night it was played, so its date never goes beyond
// 24 hours after its creation. It keeps the time of day, so each closing differs and cash payments notice a new one.
export function closingMillis(createdAtMs, nowMs = Date.now()) {
  return Number.isFinite(createdAtMs) ? createdAtMs + (nowMs - createdAtMs) % DAY_MS : nowMs
}

export function normalizeCashoutAmounts(players, amounts) {
  if (!amounts || typeof amounts !== 'object' || Array.isArray(amounts)) return null

  const expectedKeys = players.map((player) => player.userId || player.playerId || player.displayName)
  if (Object.keys(amounts).length !== expectedKeys.length) return null

  const normalized = []
  for (const playerId of expectedKeys) {
    if (!Object.hasOwn(amounts, playerId)) return null
    const amount = amounts[playerId]
    if (!isValidAmount(amount, { allowZero: true })) return null
    normalized.push({ playerId, amount })
  }
  return normalized
}

export function buildCashoutDraft(players, previous, edits) {
  if (!edits || typeof edits !== 'object' || Array.isArray(edits)) return null
  const activeIds = new Set(players.filter((player) => playerState(player) === 'active').map(playerKey))
  const amounts = new Map()
  for (const { playerId, amount } of previous) {
    if (activeIds.has(playerId) && isValidAmount(amount, { allowZero: true })) {
      amounts.set(playerId, (amounts.get(playerId) ?? 0) + amount)
    }
  }
  for (const [playerId, amount] of Object.entries(edits)) {
    if (!activeIds.has(playerId)) return null
    if (amount === null) amounts.delete(playerId)
    else if (isValidAmount(amount, { allowZero: true })) amounts.set(playerId, amount)
    else return null
  }
  return [...amounts]
    .filter(([, amount]) => isValidAmount(amount, { allowZero: true }))
    .map(([playerId, amount]) => ({ playerId, amount }))
}
