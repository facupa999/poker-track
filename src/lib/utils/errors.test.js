import { describe, expect, it } from 'vitest'
import { userFacingError } from './errors.js'

/** @param {string} code @param {string} message */
const firebaseError = (code, message) => Object.assign(new Error(message), { name: 'FirebaseError', code })

describe('mensajes de error', () => {
  it('conserva la explicación escrita por el servidor', () => {
    expect(userFacingError(firebaseError('functions/failed-precondition', 'La partida ya fue cerrada'), 'No se pudo cargar la compra'))
      .toBe('La partida ya fue cerrada')
  })

  it.each([
    ['functions/internal', 'internal'],
    ['functions/internal', 'INTERNAL'],
    ['functions/deadline-exceeded', 'deadline-exceeded'],
    ['functions/unavailable', 'UNAVAILABLE'],
  ])('traduce el corte de conexión %s (%s)', (code, message) => {
    expect(userFacingError(firebaseError(code, message), 'No se pudo cargar la compra'))
      .toBe('No se pudo cargar la compra. Revisá tu conexión e intentá nuevamente.')
  })

  it('no muestra textos técnicos de Firebase ni del navegador', () => {
    const technical = [
      firebaseError('functions/not-found', 'NOT_FOUND'),
      firebaseError('functions/unauthenticated', 'Unauthenticated'),
      firebaseError('failed-precondition', 'The query requires an index. You can create it here: https://example.com'),
      firebaseError('storage/unknown', 'Firebase Storage: An unknown error occurred'),
      new TypeError('Failed to fetch'),
      new DOMException('Registration failed - push service error', 'AbortError'),
    ]
    for (const cause of technical) expect(userFacingError(cause, 'No se pudo completar')).toBe('No se pudo completar')
  })

  it('usa los textos conocidos y los errores propios de la app', () => {
    expect(userFacingError(firebaseError('permission-denied', 'Missing or insufficient permissions.')))
      .toBe('No tenés permiso para realizar esta acción.')
    expect(userFacingError(firebaseError('auth/invalid-credential', 'Firebase: Error (auth/invalid-credential).')))
      .toBe('El email o la contraseña no son correctos.')
    expect(userFacingError(new Error('Este navegador no admite notificaciones'))).toBe('Este navegador no admite notificaciones')
    expect(userFacingError(undefined, 'No se pudo completar')).toBe('No se pudo completar')
  })
})
