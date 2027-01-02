import { httpsCallable } from 'firebase/functions'
import { functions } from '../firebase.js'

/** @param {'status' | 'create' | 'revoke'} action */
async function access(action) {
  const result = await httpsCallable(functions, 'mcpAccess')({ action })
  return /** @type {{ createdAt: number | null, token?: string }} */ (result.data)
}

export const getAssistantAccess = () => access('status')

/** The key is only returned here; creating another one replaces it. */
export const createAssistantKey = () => access('create')

export const revokeAssistantKey = () => access('revoke')
