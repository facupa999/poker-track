import { summarizeSessionPlayers } from '../../../functions/playerResults.js'
import { playerKey } from '../../../functions/sessionPlayers.js'

/** @param {Player[]} players @param {Buyin[]} buyins @param {Cashout[]} cashouts @param {EarlyExit[]} earlyExits */
export function buildSessionResults(players = [], buyins = [], cashouts = [], earlyExits = []) {
  const totals = summarizeSessionPlayers(players, buyins, cashouts, earlyExits)

  return players.map((player) => {
    const playerId = playerKey(player)
    const total = totals[playerId]
    return { ...player, playerId, ...total, net: total.cashouts - total.buyins }
  })
}
