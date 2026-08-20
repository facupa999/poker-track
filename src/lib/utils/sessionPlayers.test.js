import { describe, expect, it } from 'vitest'
import { assignRandomSeats, insertAtRandomSeats } from '../../../functions/sessionPlayers.js'

const players = [
  { userId: 'ana', displayName: 'Ana' },
  { userId: 'beto', displayName: 'Beto' },
  { playerId: 'guest-caro', displayName: 'Caro' },
]

describe('lugares de la mesa', () => {
  it('sortea todos los jugadores iniciales y asigna lugares consecutivos', () => {
    const seated = assignRandomSeats(players, () => 0)

    expect(seated.map((player) => player.displayName)).toEqual(['Beto', 'Caro', 'Ana'])
    expect(seated.map((player) => player.seatNumber)).toEqual([1, 2, 3])
  })

  it('inserta un jugador tardío en un lugar aleatorio sin perder a los demás', () => {
    const current = players.slice(0, 2).map((player, index) => ({
      ...player,
      seatNumber: index + 1,
    }))
    const seated = insertAtRandomSeats(current, [players[2]], () => 0.5)

    expect(seated.map((player) => player.displayName)).toEqual(['Ana', 'Caro', 'Beto'])
    expect(seated.map((player) => player.seatNumber)).toEqual([1, 2, 3])
  })
})
