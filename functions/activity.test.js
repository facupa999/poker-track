import { describe, expect, it } from 'vitest'
import { actorName } from './activity.js'

describe('autoría de los movimientos', () => {
  const session = { adminId: 'ana', adminDisplayName: 'Ana', players: [{ userId: 'beto', displayName: 'Beto' }] }

  it('distingue a los jugadores, al admin de la mesa y al administrador global', () => {
    expect(actorName(session, 'beto')).toBe('Beto')
    expect(actorName(session, 'ana')).toBe('Ana')
    expect(actorName(session, 'externo')).toBe('Administrador global')
  })

  it('reconoce al creador como admin en partidas antiguas', () => {
    expect(actorName({ createdBy: 'ana', players: [] }, 'ana')).toBe('Jugador')
  })
})
