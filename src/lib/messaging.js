import { messaging } from './firebase.js'
import { onMessage } from 'firebase/messaging'

export function onForegroundMessage(callback) {
  return onMessage(messaging, callback)
}
