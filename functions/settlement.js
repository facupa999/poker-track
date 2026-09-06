const playerKey = (player) => player.userId || player.playerId || player.displayName

export function calculateTransfers(players, buyins, cashouts, earlyExits = [], advancePayments = []) {
  const totals = Object.fromEntries(players.map((player) => [playerKey(player), 0]))
  for (const buyin of buyins) {
    if (buyin.status === 'confirmed') totals[buyin.playerId] = (totals[buyin.playerId] || 0) + buyin.amount
  }
  for (const cashout of cashouts) {
    totals[cashout.playerId] = (totals[cashout.playerId] || 0) - cashout.amount
  }
  for (const exit of earlyExits) {
    if (exit.status !== 'confirmed') continue
    totals[exit.playerId] = (totals[exit.playerId] || 0) - exit.cashoutAmount
  }
  for (const payment of advancePayments) {
    if (payment.status !== 'confirmed') continue
    totals[payment.fromPlayerId] = (totals[payment.fromPlayerId] || 0) - payment.amount
    totals[payment.toPlayerId] = (totals[payment.toPlayerId] || 0) + payment.amount
  }

  const debts = []
  const credits = []
  for (const player of players) {
    const id = playerKey(player)
    const net = totals[id]
    if (net > 0) debts.push({ playerId: id, net })
    if (net < 0) credits.push({ playerId: id, net: -net })
  }
  debts.sort((a, b) => b.net - a.net)
  credits.sort((a, b) => b.net - a.net)

  const transfers = []
  let debtor = 0
  let creditor = 0
  while (debtor < debts.length && creditor < credits.length) {
    const amount = Math.min(debts[debtor].net, credits[creditor].net)
    transfers.push({ from: debts[debtor].playerId, to: credits[creditor].playerId, amount })
    debts[debtor].net -= amount
    credits[creditor].net -= amount
    if (debts[debtor].net === 0) debtor++
    if (credits[creditor].net === 0) creditor++
  }
  return transfers
}
