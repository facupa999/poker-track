export function calculateSettlement(players, buyins, cashouts, earlyExits = [], advancePayments = []) {
  const totals = {}
  for (const p of players) {
    totals[p.userId || p.playerId || p.displayName] = 0
  }

  for (const b of buyins) {
    if (b.status !== 'confirmed') continue
    totals[b.playerId] = (totals[b.playerId] || 0) + b.amount
  }

  for (const c of cashouts) {
    totals[c.playerId] = (totals[c.playerId] || 0) - c.amount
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
  for (const p of players) {
    const id = p.userId || p.playerId || p.displayName
    const net = totals[id]
    if (net > 0) debts.push({ playerId: id, displayName: p.displayName, net })
    else if (net < 0) credits.push({ playerId: id, displayName: p.displayName, net: -net })
  }

  debts.sort((a, b) => b.net - a.net)
  credits.sort((a, b) => b.net - a.net)

  const transfers = []
  let i = 0
  let j = 0
  while (i < debts.length && j < credits.length) {
    const amount = Math.min(debts[i].net, credits[j].net)
    transfers.push({
      from: debts[i].playerId,
      fromName: debts[i].displayName,
      to: credits[j].playerId,
      toName: credits[j].displayName,
      amount: Math.round(amount),
    })
    debts[i].net -= amount
    credits[j].net -= amount
    if (debts[i].net < 1) i++
    if (credits[j].net < 1) j++
  }

  return transfers
}
