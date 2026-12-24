import { onMessage } from 'firebase/messaging'
import { getMessagingInstance } from './firebase.js'

/** @param {(payload: import('firebase/messaging').MessagePayload) => void} callback */
export async function onForegroundMessage(callback) {
  const messaging = await getMessagingInstance()
  return messaging ? onMessage(messaging, callback) : () => {}
}
