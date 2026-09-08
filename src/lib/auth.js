import { auth } from './firebase'
import { db } from './firebase.js'
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  updateProfile,
  GoogleAuthProvider,
  signInWithPopup,
  sendPasswordResetEmail,
  deleteUser,
} from 'firebase/auth'
import { deleteDoc, setDoc, getDoc, doc } from 'firebase/firestore'
import { removeDeviceRegistration } from './notifications.js'

async function ensurePublicProfile(user) {
  await setDoc(doc(db, 'publicProfiles', user.uid), {
    displayName: user.displayName || 'Jugador',
  })
}

let registrationGate = null

export function onAuthChange(callback) {
  return onAuthStateChanged(auth, async (user) => {
    if (user && registrationGate) await registrationGate.promise
    const currentUser = auth.currentUser
    callback(currentUser)
    if (currentUser) {
      ensurePublicProfile(currentUser).catch((error) => {
        console.info('Public profile sync failed', error)
      })
    }
  })
}

export async function register(email, password, displayName) {
  const name = displayName.trim().replace(/\s+/g, ' ')
  if (!name || name.length > 80) throw new Error('El nombre debe tener entre 1 y 80 caracteres')

  let releaseGate
  registrationGate = {
    promise: new Promise((resolve) => { releaseGate = resolve }),
  }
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
      ensurePublicProfile(cred.user),
    ])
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
    registrationGate = null
  }
}

export async function login(email, password) {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password)
  return cred.user
}

export async function resetPassword(email) {
  const normalizedEmail = email.trim()
  if (!normalizedEmail) throw new Error('Ingresá tu email para recuperar la contraseña')
  await sendPasswordResetEmail(auth, normalizedEmail)
}

export async function loginWithGoogle() {
  let releaseGate
  registrationGate = {
    promise: new Promise((resolve) => { releaseGate = resolve }),
  }
  const provider = new GoogleAuthProvider()
  try {
    const cred = await signInWithPopup(auth, provider)
    const user = cred.user
    const userRef = doc(db, 'users', user.uid)
    const snap = await getDoc(userRef)
    if (!snap.exists()) {
      await setDoc(userRef, {
        displayName: user.displayName || 'Jugador',
        email: user.email,
        createdAt: new Date().toISOString(),
      })
    }
    await ensurePublicProfile(user)
    return user
  } catch (cause) {
    if (auth.currentUser) await signOut(auth).catch(() => {})
    throw cause
  } finally {
    releaseGate?.()
    registrationGate = null
  }
}

export async function logout() {
  try {
    if (auth.currentUser) await removeDeviceRegistration(auth.currentUser.uid)
  } finally {
    await signOut(auth)
  }
}

export async function getPrivateProfile(userId) {
  const snap = await getDoc(doc(db, 'users', userId))
  return snap.exists() ? snap.data() : null
}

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

export { auth }
