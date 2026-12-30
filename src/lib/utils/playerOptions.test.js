import { describe, expect, it } from 'vitest'
import { frequentPlayers, sameName, withPendingGuest } from './playerOptions.js'

const me = { userId: 'me', displayName: 'Facu' }
const nico = { userId: 'nico', displayName: 'Nico' }
const tomi = { userId: 'tomi', displayName: 'Tomi' }
const cousin = { userId: null, playerId: 'guest-1', displayName: 'Primo de Nico' }

describe('armado de la mesa', () => {
  it('suma al invitado escrito aunque no se haya tocado Agregar', () => {
    expect(withPendingGuest([nico], '  Primo de Nico ')).toEqual([
      nico, { userId: null, clientKey: expect.any(String), displayName: 'Primo de Nico' },
    ])
    expect(withPendingGuest([nico], '   ')).toEqual([nico])
  })

  it('ordena por partidas compartidas, sin incluir a la propia cuenta', () => {
    const sessions = [{ players: [me, tomi, nico] }, { players: [me, nico] }, { players: undefined }]
    expect(frequentPlayers(sessions, 'me')).toEqual([nico, tomi])
    expect(frequentPlayers(sessions, 'me', 1)).toEqual([nico])
    expect(frequentPlayers([], 'me')).toEqual([])
  })

  it('reconoce al mismo invitado por su nombre y conserva el nombre más reciente de cada cuenta', () => {
    const sessions = [
      { players: [me, { ...nico, displayName: 'Nicolás' }, cousin] },
      { players: [me, nico, { ...cousin, playerId: 'guest-2', displayName: 'primo de nico ' }] },
    ]
    expect(frequentPlayers(sessions, 'me')).toEqual([
      { userId: 'nico', displayName: 'Nicolás' }, { userId: null, displayName: 'Primo de Nico' },
    ])
  })

  it('compara nombres sin distinguir mayúsculas ni espacios de los extremos', () => {
    expect(sameName(' Íñigo', 'íñigo')).toBe(true)
    expect(sameName('Nico', 'Nicolás')).toBe(false)
  })
})
