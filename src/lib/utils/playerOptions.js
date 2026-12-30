/** @param {string} name */
const normalized = (name) => name.trim().toLocaleLowerCase('es-AR')

/** @param {string} left @param {string} right */
export function sameName(left, right) {
  return normalized(left) === normalized(right)
}

/** @param {string} name @returns {Player} */
export function createGuest(name) {
  return { userId: null, clientKey: crypto.randomUUID(), displayName: name.trim() }
}

/**
 * A guest typed but not added yet still takes a seat, so nobody is left out by accident.
 * @param {Player[]} players @param {string} guestName
 */
export function withPendingGuest(players, guestName) {
  return guestName.trim() ? [...players, createGuest(guestName)] : players
}

/**
 * People from recent games, the most repeated first. Guests have no account, so they are matched by name.
 * @param {{ players?: Player[] }[]} sessions most recent first
 * @param {string} currentUserId
 * @returns {Player[]}
 */
export function frequentPlayers(sessions, currentUserId, limit = 12) {
  const found = new Map()
  for (const { players = [] } of sessions) {
    for (const { userId = null, displayName } of players) {
      if (!displayName || userId === currentUserId) continue
      const key = userId || `guest:${normalized(displayName)}`
      const known = found.get(key)
      if (known) known.games++
      else found.set(key, { player: { userId, displayName }, games: 1 })
    }
  }
  return [...found.values()].sort((a, b) => b.games - a.games).slice(0, limit).map(({ player }) => player)
}
