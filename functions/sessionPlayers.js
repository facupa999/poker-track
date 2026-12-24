/** @param {Player} player */
export function playerKey(player) {
  return player.userId || player.playerId || player.displayName
}

/** @param {Player[]} players */
export function assignRandomSeats(players, random = Math.random) {
  const shuffled = [...players]
  for (let index = shuffled.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(random() * (index + 1))
    const player = shuffled[index]
    shuffled[index] = shuffled[swapIndex]
    shuffled[swapIndex] = player
  }
  return shuffled.map((player, index) => ({ ...player, seatNumber: index + 1 }))
}

/** @param {Player[]} currentPlayers @param {Player[]} newPlayers */
export function insertAtRandomSeats(currentPlayers, newPlayers, random = Math.random) {
  const seated = [...currentPlayers].sort((a, b) => {
    const seatA = typeof a.seatNumber === 'number' && Number.isInteger(a.seatNumber) ? a.seatNumber : currentPlayers.indexOf(a) + 1
    const seatB = typeof b.seatNumber === 'number' && Number.isInteger(b.seatNumber) ? b.seatNumber : currentPlayers.indexOf(b) + 1
    return seatA - seatB
  })

  for (const player of newPlayers) {
    const position = Math.floor(random() * (seated.length + 1))
    seated.splice(position, 0, player)
  }

  return seated.map((player, index) => ({ ...player, seatNumber: index + 1 }))
}
