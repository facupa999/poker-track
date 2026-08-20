import { onMessage } from 'firebase/messaging'
import { getMessagingInstance } from './firebase.js'

export async function onForegroundMessage(callback) {
  const messaging = await getMessagingInstance()
  return messaging ? onMessage(messaging, callback) : () => {}
}
