import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { FieldValue } from 'firebase-admin/firestore'
import { HttpsError } from 'firebase-functions/v2/https'

const tokenPattern = /^ptk_([A-Za-z0-9_-]{1,128})\.([A-Za-z0-9_-]{43})$/
const hash = (secret) => createHash('sha256').update(secret).digest()
const accessRef = (db, uid) => db.collection('mcpAccess').doc(uid)

// Each account has at most one key: creating another one replaces it.
// Only its hash is stored, so the key can be shown a single time.
export async function manageAccess(db, uid, action) {
  const ref = accessRef(db, uid)
  if (action === 'status') {
    const snapshot = await ref.get()
    return { createdAt: snapshot.data()?.createdAt?.toMillis() ?? null }
  }
  if (action === 'create') {
    const secret = randomBytes(32).toString('base64url')
    await ref.set({ secretHash: hash(secret).toString('hex'), createdAt: FieldValue.serverTimestamp() })
    return { token: `ptk_${uid}.${secret}`, createdAt: Date.now() }
  }
  if (action === 'revoke') {
    await ref.delete()
    return { createdAt: null }
  }
  throw new HttpsError('invalid-argument', 'La acción no es válida')
}

/** Returns the account that owns the key, or null when it does not grant access. */
export async function authenticateAccess(db, auth, authorization) {
  const [, token = ''] = /^Bearer +(\S+)$/i.exec(authorization || '') || []
  const [, uid, secret] = tokenPattern.exec(token) || []
  if (!uid) return null
  const stored = (await accessRef(db, uid).get()).data()?.secretHash
  if (typeof stored !== 'string' || !timingSafeEqual(Buffer.from(stored, 'hex'), hash(secret))) return null
  try {
    return (await auth.getUser(uid)).disabled ? null : uid
  } catch (error) {
    if (error.code === 'auth/user-not-found') return null
    throw error
  }
}
