import { playerKey } from './sessionPlayers.js'

/** @param {Buyin[]} buyins @param {Cashout[]} cashouts @param {EarlyExit[]} earlyExits */
export function totalPlayerResults(buyins, cashouts, earlyExits) {
  const totals = new Map()
  /** @param {string} playerId @param {'buyins' | 'cashouts'} field @param {number} amount */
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
  return totals
}

/** @param {Player[]} players @param {Buyin[]} buyins @param {Cashout[]} cashouts @param {EarlyExit[]} earlyExits */
export function summarizeSessionPlayers(players, buyins, cashouts, earlyExits) {
  const totals = totalPlayerResults(buyins, cashouts, earlyExits)
  return Object.fromEntries(players.map((player) => {
    const id = playerKey(player)
    return [id, totals.get(id) || { buyins: 0, cashouts: 0 }]
  }))
}
