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
} from 'firebase/auth'
import { setDoc, getDoc, doc } from 'firebase/firestore'
import { removeDeviceRegistration } from './notifications.js'

async function ensurePublicProfile(user) {
  await setDoc(doc(db, 'publicProfiles', user.uid), {
    displayName: user.displayName || 'Jugador',
  })
}

export function onAuthChange(callback) {
  return onAuthStateChanged(auth, (user) => {
    callback(user)
    if (user) {
      ensurePublicProfile(user).catch((error) => {
        console.info('Public profile sync failed', error)
      })
    }
  })
}

export async function register(email, password, displayName) {
  const cred = await createUserWithEmailAndPassword(auth, email, password)
  await updateProfile(cred.user, { displayName })
  const profile = {
    displayName,
    email,
    createdAt: new Date().toISOString(),
  }
  await Promise.all([
    setDoc(doc(db, 'users', cred.user.uid), profile),
    ensurePublicProfile(cred.user),
  ])
  return cred.user
}

export async function login(email, password) {
  const cred = await signInWithEmailAndPassword(auth, email, password)
  return cred.user
}

export async function loginWithGoogle() {
  const provider = new GoogleAuthProvider()
  const cred = await signInWithPopup(auth, provider)
  const user = cred.user
  const userRef = doc(db, 'users', user.uid)
  const snap = await getDoc(userRef)
  if (!snap.exists()) {
    await setDoc(userRef, {
      displayName: user.displayName,
      email: user.email,
      createdAt: new Date().toISOString(),
    })
  }
  await ensurePublicProfile(user)
  return user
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

export async function saveProfile({ displayName, photoURL }) {
  const user = auth.currentUser
  if (!user) throw new Error('Tenés que iniciar sesión')
  const name = displayName.trim()
  if (!name || name.length > 80) throw new Error('El nombre debe tener entre 1 y 80 caracteres')

  await updateProfile(user, { displayName: name, photoURL: photoURL || null })
  await Promise.all([
    setDoc(doc(db, 'users', user.uid), { displayName: name, photoURL: photoURL || null }, { merge: true }),
    setDoc(doc(db, 'publicProfiles', user.uid), { displayName: name }),
  ])
}

export { auth }
