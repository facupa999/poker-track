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

async function ensurePublicProfile(user) {
  await setDoc(doc(db, 'publicProfiles', user.uid), {
    displayName: user.displayName || 'Jugador',
  })
}

export function onAuthChange(callback) {
  return onAuthStateChanged(auth, async (user) => {
    if (user) {
      try {
        await ensurePublicProfile(user)
      } catch (error) {
        console.info('Public profile sync failed', error)
      }
    }
    callback(user)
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
  await signOut(auth)
}

export { auth }
