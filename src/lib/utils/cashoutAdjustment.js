export const MAX_CASHOUT_AMOUNT = 100_000_000

/** @param {{ amounts: Record<string, number|string>, playerIds: string[], expectedTotal: number, mode?: string, playerId?: string }} options @returns {{ok: true, amounts: Record<string, number>, adjustments: {id: string, amount: number}[], reason?: never} | {ok: false, reason: string, amounts?: never, adjustments?: never}} */
export function reconcileCashoutAmounts({ amounts, playerIds, expectedTotal, mode, playerId }) {
  const normalized = Object.fromEntries(playerIds.map((id) => [id, Number(amounts[id])]))
  const total = Object.values(normalized).reduce((sum, amount) => sum + amount, 0)
  const difference = expectedTotal - total

  if (difference === 0) {
    return { ok: true, amounts: normalized, adjustments: [] }
  }

  const direction = Math.sign(difference)
  let remaining = Math.abs(difference)
  const capacities = Object.fromEntries(playerIds.map((id) => [
    id,
    direction > 0 ? MAX_CASHOUT_AMOUNT - normalized[id] : normalized[id],
  ]))

  if (mode === 'single') {
    if (!playerId || !playerIds.includes(playerId) || capacities[playerId] < remaining) {
      return { ok: false, reason: 'Ese jugador no puede absorber toda la diferencia' }
    }
    normalized[playerId] += direction * remaining
  } else if (mode === 'split') {
    let available = playerIds.filter((id) => capacities[id] > 0)
    const totalCapacity = available.reduce((sum, id) => sum + capacities[id], 0)
    if (totalCapacity < remaining) {
      return { ok: false, reason: 'La diferencia supera el límite permitido de los cash-outs' }
    }

    while (remaining > 0) {
      const baseShare = Math.floor(remaining / available.length)
      let extraShares = remaining % available.length
      const nextAvailable = []

      for (const id of available) {
        const requested = baseShare + (extraShares > 0 ? 1 : 0)
        if (extraShares > 0) extraShares--
        const applied = Math.min(requested, capacities[id])
        normalized[id] += direction * applied
        capacities[id] -= applied
        remaining -= applied
        if (capacities[id] > 0) nextAvailable.push(id)
      }
      available = nextAvailable
    }
  } else {
    return { ok: false, reason: 'Elegí cómo resolver la diferencia' }
  }

  const adjustments = playerIds
    .map((id) => ({ id, amount: normalized[id] - Number(amounts[id]) }))
    .filter((adjustment) => adjustment.amount !== 0)
  return { ok: true, amounts: normalized, adjustments }
}
