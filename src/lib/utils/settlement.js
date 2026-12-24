import { calculateTransfers } from '../../../functions/settlement.js'
import { playerKey } from '../../../functions/sessionPlayers.js'

/** @param {Player[]} players @param {Buyin[]} buyins @param {Cashout[]} cashouts @param {EarlyExit[]} earlyExits @param {Payment[]} advancePayments */
export function calculateSettlement(players, buyins, cashouts, earlyExits = [], advancePayments = []) {
  const names = new Map(players.map((player) => [playerKey(player), player.displayName]))
  return calculateTransfers(players, buyins, cashouts, earlyExits, advancePayments).map((transfer) => ({
    ...transfer,
    fromName: names.get(transfer.from),
    toName: names.get(transfer.to),
  }))
}
