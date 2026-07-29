import { messaging } from './firebase.js'
import { getToken, onMessage } from 'firebase/messaging'
import { doc, updateDoc } from 'firebase/firestore'
import { db } from './firebase.js'
import { auth } from './auth.js'

export async function requestPermission() {
  try {
    const permission = await Notification.requestPermission()
    if (permission !== 'granted') return null

    const token = await getToken(messaging, {
      vapidKey: 'BNOPeRjOGS5twiBnj3jgP0FbWgPFbBdVwRuhdUMZ_tJx5Up6aDTaJTxqX-yc-OcNEh4E_ZJFQboxRgwrzkMjaGw',
    })

    if (token && auth.currentUser) {
      await updateDoc(doc(db, 'users', auth.currentUser.uid), {
        fcmToken: token,
      })
    }

    return token
  } catch {
    return null
  }
}

export function onForegroundMessage(callback) {
  return onMessage(messaging, callback)
}
