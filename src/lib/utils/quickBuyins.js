/** @param {number} averageEntry */
export function getQuickBuyinAmounts(averageEntry) {
  if (!Number.isFinite(averageEntry) || averageEntry < 4000) return []
  const maximum = Math.min(Math.floor(averageEntry), 100_000_000)
  return Array.from({ length: Math.floor((maximum - 4000) / 2000) + 1 }, (_, index) => 4000 + index * 2000)
}
