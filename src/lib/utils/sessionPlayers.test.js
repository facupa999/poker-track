import { describe, expect, it } from 'vitest'
import { assignRandomSeats, hasOnlyInitialEntry, insertAtRandomSeats } from '../../../functions/sessionPlayers.js'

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

describe('quitar a quien no jugó', () => {
  const initial = { playerId: 'ana', amount: 4000, status: 'confirmed', isInitial: true }
  const rebuy = { playerId: 'ana', amount: 2000, status: 'confirmed' }
  const exit = { playerId: 'ana', cashoutAmount: 1000, status: 'confirmed' }
  const payment = { fromPlayerId: 'beto', toPlayerId: 'ana', amount: 1000, status: 'confirmed' }

  it('lo permite con la entrada inicial y con movimientos que ya no cuentan', () => {
    expect(hasOnlyInitialEntry('ana', [initial], [], [])).toBe(true)
    expect(hasOnlyInitialEntry('ana', [initial, { ...rebuy, status: 'cancelled' }, { ...rebuy, playerId: 'beto' }],
      [{ ...exit, status: 'rejected' }], [{ ...payment, status: 'cancelled' }])).toBe(true)
    expect(hasOnlyInitialEntry('ana', [], [], [])).toBe(true)
  })

  it('lo impide si recompró, salió o participa de un pago', () => {
    expect(hasOnlyInitialEntry('ana', [initial, rebuy], [], [])).toBe(false)
    expect(hasOnlyInitialEntry('ana', [initial, { ...rebuy, status: 'pending' }], [], [])).toBe(false)
    expect(hasOnlyInitialEntry('ana', [initial], [exit], [])).toBe(false)
    expect(hasOnlyInitialEntry('ana', [initial], [{ ...exit, status: 'superseded' }], [])).toBe(false)
    expect(hasOnlyInitialEntry('ana', [initial], [], [payment])).toBe(false)
  })
})
