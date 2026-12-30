import { playerKey } from './sessionPlayers.js'

/** @param {Player[]} players @param {Buyin[]} buyins @param {Cashout[]} cashouts @param {EarlyExit[]} earlyExits @param {Payment[]} advancePayments */
function calculateBalances(players, buyins, cashouts, earlyExits, advancePayments) {
  const totals = new Map(players.map((player) => [playerKey(player), 0]))
  /** @param {string} playerId @param {number} amount */
  const add = (playerId, amount) => {
    const current = totals.get(playerId)
    if (current !== undefined) totals.set(playerId, current + amount)
  }
  for (const buyin of buyins) {
    if (buyin.status === 'confirmed') add(buyin.playerId, buyin.amount)
  }
  for (const cashout of cashouts) add(cashout.playerId, -cashout.amount)
  for (const exit of earlyExits) {
    if (exit.status === 'confirmed') add(exit.playerId, -exit.cashoutAmount)
  }
  for (const payment of advancePayments) {
    if (payment.status !== 'confirmed') continue
    add(payment.fromPlayerId, -payment.amount)
    add(payment.toPlayerId, payment.amount)
  }
  return totals
}

/** @param {Player[]} players @param {Buyin[]} buyins @param {Cashout[]} cashouts @param {EarlyExit[]} earlyExits @param {Payment[]} advancePayments */
export function settlementValidationError(players, buyins, cashouts, earlyExits = [], advancePayments = [], { maxAmount = Number.MAX_SAFE_INTEGER } = {}) {
  if (!Array.isArray(players) || players.length === 0) return 'La partida no tiene jugadores'
  const playerIds = players.map((player) => player && playerKey(player))
  const knownIds = new Set(playerIds)
  if (knownIds.size !== players.length || playerIds.some((id) => typeof id !== 'string' || !id)) {
    return 'Los jugadores de la partida no tienen identificadores \u00fanicos'
  }
  if (players.some((player) => !['active', 'departed'].includes(player.state || 'active'))) {
    return 'Hay jugadores con una salida sin resolver'
  }
  /** @param {number} amount */
  const validAmount = (amount, allowZero = false) => Number.isSafeInteger(amount)
    && amount <= maxAmount && (allowZero ? amount >= 0 : amount > 0)
  const confirmedBuyins = buyins.filter((buyin) => buyin.status === 'confirmed')
  const confirmedExits = earlyExits.filter((exit) => exit.status === 'confirmed')
  const confirmedPayments = advancePayments.filter((payment) => payment.status === 'confirmed')
  if (confirmedBuyins.some((buyin) => !knownIds.has(buyin.playerId) || !validAmount(buyin.amount))) {
    return 'Hay compras confirmadas con un jugador o monto inv\u00e1lido'
  }
  if (confirmedExits.some((exit) => !knownIds.has(exit.playerId) || !validAmount(exit.cashoutAmount, true))) {
    return 'Hay salidas confirmadas con un jugador o monto inv\u00e1lido'
  }
  if (confirmedPayments.some((payment) => !knownIds.has(payment.fromPlayerId)
    || !knownIds.has(payment.toPlayerId) || payment.fromPlayerId === payment.toPlayerId || !validAmount(payment.amount))) {
    return 'Hay pagos anticipados con jugadores o montos inv\u00e1lidos'
  }
  const activeIds = new Set(players.filter((player) => (player.state || 'active') === 'active').map(playerKey))
  const cashoutIds = new Set(cashouts.map((cashout) => cashout.playerId))
  if (cashoutIds.size !== cashouts.length) return 'Hay montos de fichas duplicados para un jugador'
  if (cashouts.some((cashout) => !activeIds.has(cashout.playerId) || !validAmount(cashout.amount, true))) {
    return 'Hay fichas finales con un jugador o monto inv\u00e1lido'
  }
  if (activeIds.size !== cashoutIds.size || [...activeIds].some((id) => !cashoutIds.has(id))) {
    return 'Complet\u00e1 las fichas finales de todos los jugadores activos, incluido cero'
  }
  const departedIds = players.filter((player) => player.state === 'departed').map(playerKey)
  if (departedIds.some((id) => !confirmedExits.some((exit) => exit.playerId === id))) {
    return 'Hay jugadores retirados sin una salida confirmada'
  }
  const totalBuyins = confirmedBuyins.reduce((total, buyin) => total + buyin.amount, 0)
  const totalCashouts = cashouts.reduce((total, cashout) => total + cashout.amount, 0)
    + confirmedExits.reduce((total, exit) => total + exit.cashoutAmount, 0)
  const balances = calculateBalances(players, buyins, cashouts, earlyExits, advancePayments)
  if (![totalBuyins, totalCashouts, ...balances.values()].every(Number.isSafeInteger)) {
    return 'Los totales de la partida superan el rango de montos permitido'
  }
  if (totalBuyins !== totalCashouts) return 'El total de fichas debe coincidir con el pozo confirmado'
  return ''
}

/** @param {Player[]} players @param {Buyin[]} buyins @param {Cashout[]} cashouts @param {EarlyExit[]} earlyExits @param {Payment[]} advancePayments */
export function calculateTransfers(players, buyins, cashouts, earlyExits = [], advancePayments = []) {
  return transfersForBalances(calculateBalances(players, buyins, cashouts, earlyExits, advancePayments))
}

/** @param {Transfer[]} transfers */
export function transferBalances(transfers) {
  const totals = new Map()
  for (const { from, to, amount } of transfers) {
    totals.set(from, (totals.get(from) || 0) + amount)
    totals.set(to, (totals.get(to) || 0) - amount)
  }
  return totals
}

/** @param {Map<string, number>} totals */
export function transfersForBalances(totals) {
  const debts = []
  const credits = []
  for (const [id, net] of totals) {
    if (net > 0) debts.push({ playerId: id, net })
    if (net < 0) credits.push({ playerId: id, net: -net })
  }
  /** @type {(a: {net: number, playerId: string}, b: {net: number, playerId: string}) => number} */
  const byAmountThenId = (a, b) => b.net - a.net || (a.playerId < b.playerId ? -1 : a.playerId > b.playerId ? 1 : 0)
  debts.sort(byAmountThenId)
  credits.sort(byAmountThenId)

  const transfers = []
  // Exact matches settle two balances in one payment before splitting the rest.
  for (const debt of debts) {
    const credit = credits.find((item) => item.net > 0 && item.net === debt.net)
    if (!credit) continue
    transfers.push({ from: debt.playerId, to: credit.playerId, amount: debt.net })
    debt.net = 0
    credit.net = 0
  }
  let debtor = 0
  let creditor = 0
  while (debtor < debts.length && creditor < credits.length) {
    if (debts[debtor].net === 0) {
      debtor++
      continue
    }
    if (credits[creditor].net === 0) {
      creditor++
      continue
    }
    const amount = Math.min(debts[debtor].net, credits[creditor].net)
    transfers.push({ from: debts[debtor].playerId, to: credits[creditor].playerId, amount })
    debts[debtor].net -= amount
    credits[creditor].net -= amount
    if (debts[debtor].net === 0) debtor++
    if (credits[creditor].net === 0) creditor++
  }
  return transfers
}
