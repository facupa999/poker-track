export function buildSessionResults(players = [], buyins = [], cashouts = [], earlyExits = []) {
  const totals = new Map()
  const add = (playerId, field, amount) => {
    const total = totals.get(playerId) || { buyins: 0, cashouts: 0 }
    total[field] += amount
    totals.set(playerId, total)
  }

  for (const buyin of buyins) {
    if (buyin.status === 'confirmed') add(buyin.playerId, 'buyins', buyin.amount)
  }
  for (const cashout of cashouts) {
    add(cashout.playerId, 'cashouts', cashout.amount)
  }
  for (const exit of earlyExits) {
    if (exit.status === 'confirmed') add(exit.playerId, 'cashouts', exit.cashoutAmount)
  }

  return players.map((player) => {
    const playerId = player.userId || player.playerId || player.displayName
    const total = totals.get(playerId) || { buyins: 0, cashouts: 0 }
    return { ...player, playerId, ...total, net: total.cashouts - total.buyins }
  })
}
