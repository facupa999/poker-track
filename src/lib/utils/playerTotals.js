/** @param {number[]} playerTotals */
export function calculateAverageEntry(playerTotals) {
  const fundedPlayers = playerTotals.filter((total) => total > 0)
  if (fundedPlayers.length === 0) return 0
  const total = fundedPlayers.reduce((sum, amount) => sum + amount, 0)
  return total / fundedPlayers.length
}
