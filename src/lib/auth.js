import { auth, db } from './firebase.js'
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  onIdTokenChanged,
  updateProfile,
  GoogleAuthProvider,
  signInWithPopup,
  sendPasswordResetEmail,
  deleteUser,
} from 'firebase/auth'
import { deleteDoc, setDoc, getDoc, doc, runTransaction } from 'firebase/firestore'
import { removeDeviceRegistration } from './notifications.js'
import { readable } from 'svelte/store'

export const isGlobalAdmin = readable(false, (set) => {
  let revision = 0
  /** @type {string | undefined} */
  let uid
  const unsubscribe = onIdTokenChanged(auth, async (user) => {
    const current = ++revision
    if (uid !== user?.uid) {
      uid = user?.uid
      set(false)
    }
    const token = user && await user.getIdTokenResult().catch(() => null)
    if (current === revision) set(token?.claims.globalAdmin === true)
  })
  return () => {
    revision++
    unsubscribe()
    set(false)
  }
})

/** @param {unknown} value */
function normalizeProviderName(value) {
  return typeof value === 'string'
    ? value.trim().replace(/\s+/g, ' ').slice(0, 80).replace(/[\uD800-\uDBFF]$/, '').trimEnd()
    : ''
}

/** @param {import('firebase/auth').User} user */
async function initializeMissingProfiles(user) {
  const privateRef = doc(db, 'users', user.uid)
  const publicRef = doc(db, 'publicProfiles', user.uid)
  await runTransaction(db, async (transaction) => {
    const [privateProfile, publicProfile] = await Promise.all([
      transaction.get(privateRef),
      transaction.get(publicRef),
    ])
    if (privateProfile.exists() && publicProfile.exists()) return
    const displayName = normalizeProviderName(privateProfile.data()?.displayName)
      || normalizeProviderName(publicProfile.data()?.displayName)
      || normalizeProviderName(user.displayName)
      || 'Jugador'
    if (!privateProfile.exists()) {
      transaction.set(privateRef, {
        displayName,
        email: user.email,
        createdAt: new Date().toISOString(),
      })
    }
    if (!publicProfile.exists()) transaction.set(publicRef, { displayName })
  })
}

/** @type {{promise: Promise<void>, profileUid: string|null} | null} */
let registrationGate = null

/** @param {(user: import('firebase/auth').User | null) => void} callback */
export function onAuthChange(callback) {
  return onAuthStateChanged(auth, async (user) => {
    const registration = user && registrationGate
    if (registration) await registration.promise
    const currentUser = auth.currentUser
    callback(currentUser)
    if (currentUser && registration?.profileUid !== currentUser.uid) {
      initializeMissingProfiles(currentUser).catch((error) => {
        console.info('Profile initialization failed', error)
      })
    }
  })
}

/** @param {string} email @param {string} password @param {string} displayName */
export async function register(email, password, displayName) {
  const name = displayName.trim().replace(/\s+/g, ' ')
  if (!name || name.length > 80) throw new Error('El nombre debe tener entre 1 y 80 caracteres')

  let releaseGate = () => {}
  /** @type {{promise: Promise<void>, profileUid: string|null}} */
  const registration = {
    promise: new Promise((resolve) => { releaseGate = () => resolve() }),
    profileUid: null,
  }
  registrationGate = registration
  let cred = null
  try {
    cred = await createUserWithEmailAndPassword(auth, email.trim(), password)
    await updateProfile(cred.user, { displayName: name })
    const profile = {
      displayName: name,
      email: email.trim(),
      createdAt: new Date().toISOString(),
    }
    await Promise.all([
      setDoc(doc(db, 'users', cred.user.uid), profile),
      setDoc(doc(db, 'publicProfiles', cred.user.uid), { displayName: name }),
    ])
    registration.profileUid = cred.user.uid
    return cred.user
  } catch (cause) {
    if (cred?.user) {
      await Promise.allSettled([
        deleteDoc(doc(db, 'users', cred.user.uid)),
        deleteDoc(doc(db, 'publicProfiles', cred.user.uid)),
      ])
      try {
        await deleteUser(cred.user)
      } catch {
        await signOut(auth).catch(() => {})
      }
    }
    throw cause
  } finally {
    releaseGate?.()
    if (registrationGate === registration) registrationGate = null
  }
}

/** @param {string} email @param {string} password */
export async function login(email, password) {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password)
  return cred.user
}

/** @param {string} email */
export async function resetPassword(email) {
  const normalizedEmail = email.trim()
  if (!normalizedEmail) throw new Error('Ingresá tu email para recuperar la contraseña')
  await sendPasswordResetEmail(auth, normalizedEmail)
}

export async function loginWithGoogle() {
  const cred = await signInWithPopup(auth, new GoogleAuthProvider())
  return cred.user
}

export async function logout() {
  try {
    // Offline writes wait for the connection, so signing out cannot depend on them.
    if (auth.currentUser) await Promise.race([
      removeDeviceRegistration(auth.currentUser.uid),
      new Promise((resolve) => setTimeout(resolve, 3000)),
    ])
  } finally {
    await signOut(auth)
  }
}

/** @param {string} userId */
export async function getPrivateProfile(userId) {
  const snap = await getDoc(doc(db, 'users', userId))
  return snap.exists() ? snap.data() : null
}

/** @param {{displayName: string, hasPhoto?: boolean}} options */
export async function saveProfile({ displayName, hasPhoto = false }) {
  const user = auth.currentUser
  if (!user) throw new Error('Tenés que iniciar sesión')
  const name = displayName.trim()
  if (!name || name.length > 80) throw new Error('El nombre debe tener entre 1 y 80 caracteres')

  await updateProfile(user, { displayName: name, photoURL: null })
  await Promise.all([
    setDoc(doc(db, 'users', user.uid), {
      displayName: name,
      hasPhoto: Boolean(hasPhoto),
      photoURL: null,
    }, { merge: true }),
    setDoc(doc(db, 'publicProfiles', user.uid), { displayName: name }),
  ])
}

export function requireUser() {
  if (!auth.currentUser) throw new Error('Tenés que iniciar sesión')
  return auth.currentUser
}

export { auth }
