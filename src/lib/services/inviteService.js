import { httpsCallable } from 'firebase/functions'
import { functions } from '../firebase.js'

/** @param {string} sessionId @param {string} guestId */
export async function createInviteLink(sessionId, guestId) {
  const data = guestId ? { sessionId, guestId } : { sessionId }
  const result = await httpsCallable(functions, 'createInviteLink')(data)
  return /** @type {{ token: string, expiresAt: number }} */ (result.data)
}

/** @param {string} token */
export async function joinFromInvite(token) {
  const result = await httpsCallable(functions, 'joinFromInvite')({ token })
  return /** @type {{ sessionId: string }} */ (result.data).sessionId
}
