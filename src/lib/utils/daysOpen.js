import { timestampMillis } from './playerStats.js'

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Whole days since an active game was created. A game lasts hours, so from the first day on nobody closed it.
 * @param {{ status: string, createdAt?: DateValue }} session
 */
export function daysOpen(session, now = Date.now()) {
  const createdAt = session.status === 'active' ? timestampMillis(session.createdAt) : null
  return createdAt === null ? 0 : Math.max(0, Math.floor((now - createdAt) / DAY_MS))
}
