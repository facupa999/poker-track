import { doc, updateDoc } from 'firebase/firestore'
import { db, messaging } from './firebase.js'

export async function requestPermission(userId) {
  if (!messaging) return null
  if (!('Notification' in window)) return null
  if (Notification.permission === 'denied') return null

  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return null

  try {
    const { getToken } = await import('firebase/messaging')
    const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY
    const token = await getToken(messaging, vapidKey ? { vapidKey } : undefined)
    if (token) {
      await updateDoc(doc(db, 'users', userId), { fcmToken: token })
    }
    return token
  } catch (e) {
    console.info('FCM token registration failed', e)
    return null
  }
}

export async function registerSW() {
  if (!('serviceWorker' in navigator)) return
  try {
    await navigator.serviceWorker.register('/firebase-messaging-sw.js')
  } catch (e) {
    console.info('SW registration failed', e)
  }
}
