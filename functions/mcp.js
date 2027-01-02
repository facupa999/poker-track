import { authenticateAccess } from './mcpAccess.js'

function reject(res, status, code, message) {
  res.status(status).json({ jsonrpc: '2.0', error: { code, message }, id: null })
}

/** @param limitRequests Throws an HttpsError when the account exceeded its hourly limit. */
export function createMcpHandler({ db, auth, limitRequests }) {
  return async (req, res) => {
    res.set('Cache-Control', 'no-store')
    if (req.method !== 'POST') {
      res.set('Allow', 'POST')
      return reject(res, 405, -32000, 'Método no permitido')
    }
    const uid = await authenticateAccess(db, auth, req.get('authorization'))
    if (!uid) {
      res.set('WWW-Authenticate', 'Bearer')
      return reject(res, 401, -32001, 'La clave de acceso no es válida. Generá una nueva desde tu perfil en Poker Track.')
    }
    try {
      await limitRequests(uid)
    } catch (error) {
      if (error.code !== 'resource-exhausted') throw error
      return reject(res, 429, -32002, error.message)
    }
    // Loaded on demand to keep the cold start of the other functions unchanged.
    const { serveMcp } = await import('./mcpServer.js')
    await serveMcp(db, uid, req, res)
  }
}
