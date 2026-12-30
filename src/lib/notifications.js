import { deleteField, deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { getId, getInstallations } from 'firebase/installations'
import { deleteToken, getToken } from 'firebase/messaging'
import app, { db, getMessagingInstance } from './firebase.js'

/** @param {string | undefined} userId */
const notificationStateKey = (userId) => `pokertrack:notifications:${userId}`

/** @param {string | undefined} userId */
export function notificationsAreReady(userId) {
  return Boolean(userId)
    && 'Notification' in window
    && Notification.permission === 'granted'
    && localStorage.getItem(notificationStateKey(userId)) === 'ready'
}

/** @param {string} userId @param {boolean} ready */
function publishNotificationState(userId, ready) {
  if (!userId) return
  if (ready) localStorage.setItem(notificationStateKey(userId), 'ready')
  else localStorage.removeItem(notificationStateKey(userId))
  window.dispatchEvent(new CustomEvent('pokertrack:notification-state', {
    detail: { userId, ready },
  }))
}

async function currentInstallationId() {
  return getId(getInstallations(app))
}

export async function registerSW() {
  if (!('serviceWorker' in navigator)) return null
  try {
    return await navigator.serviceWorker.register('/firebase-messaging-sw.js')
  } catch (error) {
    console.info('SW registration failed', error)
    return null
  }
}

/** @param {string} userId */
export async function enableNotifications(userId) {
  try {
    if (!('Notification' in window)) throw new Error('Este navegador no admite notificaciones')
    const messaging = await getMessagingInstance()
    if (!messaging) throw new Error('Este navegador no admite notificaciones push')

    const permission = Notification.permission === 'default'
      ? await Notification.requestPermission()
      : Notification.permission
    if (permission !== 'granted') {
      throw new Error(permission === 'denied'
        ? 'Las notificaciones están bloqueadas. Habilitalas desde la configuración del navegador y reintentá.'
        : 'No se habilitaron las notificaciones')
    }

    const registration = await registerSW()
    if (!registration) throw new Error('No se pudo activar el servicio de notificaciones')
    const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY
    const token = await getToken(messaging, {
      ...(vapidKey ? { vapidKey } : {}),
      serviceWorkerRegistration: registration,
    })
    if (!token) throw new Error('No se pudo registrar este dispositivo')

    const installationId = await currentInstallationId()
    await Promise.all([
      setDoc(doc(db, 'users', userId, 'devices', installationId), {
        token,
        updatedAt: serverTimestamp(),
      }),
      setDoc(doc(db, 'users', userId), { fcmToken: deleteField() }, { merge: true }),
    ])
    publishNotificationState(userId, true)
    return token
  } catch (cause) {
    publishNotificationState(userId, false)
    throw cause
  }
}

/** @param {string} userId */
export async function removeDeviceRegistration(userId) {
  publishNotificationState(userId, false)
  /** @type {Promise<unknown>[]} */
  const tasks = [setDoc(doc(db, 'users', userId), { fcmToken: deleteField() }, { merge: true })]
  try {
    const installationId = await currentInstallationId()
    tasks.push(deleteDoc(doc(db, 'users', userId, 'devices', installationId)))
  } catch (error) {
    console.info('Could not identify the notification installation', error)
  }
  const messaging = await getMessagingInstance()
  if (messaging) tasks.push(deleteToken(messaging))
  const results = await Promise.allSettled(tasks)
  const failed = results.filter((result) => result.status === 'rejected')
  if (failed.length > 0) console.info('Device notification cleanup was partial', failed)
}

/** @param {import('firebase/messaging').MessagePayload} payload */
export async function showForegroundNotification(payload) {
  if (Notification.permission !== 'granted' || !payload?.data?.title) return
  const registration = await registerSW()
  if (!registration) return
  await registration.showNotification(payload.data.title, {
    body: payload.data.body,
    icon: '/icon-192.png',
    data: payload.data,
  })
}
