/** @type {Record<string,string>} */
const friendlyCodes = {
  'storage/unauthorized': 'No se pudo acceder a tu foto de perfil. Volvé a iniciar sesión e intentá nuevamente.',
  'storage/unauthenticated': 'Iniciá sesión nuevamente para acceder a tu foto de perfil.',
  'auth/email-already-in-use': 'Ya existe una cuenta con ese email.',
  'auth/invalid-credential': 'El email o la contraseña no son correctos.',
  'auth/user-not-found': 'El email o la contraseña no son correctos.',
  'auth/wrong-password': 'El email o la contraseña no son correctos.',
  'auth/invalid-email': 'Ingresá un email válido.',
  'auth/popup-closed-by-user': 'Se cerró la ventana de Google antes de completar el ingreso.',
  'auth/popup-blocked': 'El navegador bloqueó la ventana de Google. Permití ventanas emergentes para este sitio y volvé a intentar.',
  'auth/unauthorized-domain': 'El acceso con Google no está disponible en esta dirección. Probá desde la dirección habitual de Poker Track.',
  'auth/operation-not-supported-in-this-environment': 'Abrí Poker Track en tu navegador para ingresar con Google.',
  'auth/web-storage-unsupported': 'Permití que el navegador use el almacenamiento del sitio para ingresar con Google.',
  'auth/operation-not-allowed': 'El método de ingreso elegido no está disponible.',
  'auth/account-exists-with-different-credential': 'Ingresá con el método que usaste al crear tu cuenta.',
  'auth/too-many-requests': 'Hubo demasiados intentos. Esperá unos minutos y probá nuevamente.',
  'auth/weak-password': 'La contraseña no cumple los requisitos de seguridad.',
  'auth/network-request-failed': 'No hay conexión. Revisá tu red e intentá nuevamente.',
  'permission-denied': 'No tenés permiso para realizar esta acción.',
  'unavailable': 'No hay conexión. Revisá tu red e intentá nuevamente.',
}

/** @param {unknown} cause */
export function errorCode(cause) {
  return cause && typeof cause === 'object' && 'code' in cause && typeof cause.code === 'string' ? cause.code : ''
}

const connectionCodes = new Set(['internal', 'unavailable', 'deadline-exceeded', 'cancelled', 'unknown'])

/**
 * Only shows messages written for this app: the ones sent by Functions and its own plain errors.
 * The messages from Firebase and the browser are technical and in English.
 * @param {unknown} cause
 */
export function userFacingError(cause, fallback = 'No se pudo completar la acción') {
  const code = errorCode(cause)
  const message = cause instanceof Error ? cause.message.trim() : ''

  if (code.startsWith('functions/')) {
    const bareCode = code.slice('functions/'.length)
    // Without an answer written by the server, the message only repeats the code.
    if (message && message.toLowerCase().replace(/[_ ]/g, '-') !== bareCode) return message
    return connectionCodes.has(bareCode) ? `${fallback}. Revisá tu conexión e intentá nuevamente.` : fallback
  }
  const friendly = friendlyCodes[code] || friendlyCodes[code.replace(/^firestore\//, '')]
  if (friendly) return friendly
  return !code && cause instanceof Error && cause.name === 'Error' && message ? message : fallback
}
