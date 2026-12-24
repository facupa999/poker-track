import { collection, onSnapshot, orderBy, query } from 'firebase/firestore'
import { db } from '../firebase.js'

/** @param {string} sessionId @param {(items: ActivityEvent[]) => void} callback @param {ErrorHandler} onError */
export function listenActivity(sessionId, callback, onError) {
  return onSnapshot(query(collection(db, 'sessions', sessionId, 'activity'), orderBy('occurredAt', 'desc')),
    (snapshot) => callback(snapshot.docs.map((doc) => /** @type {ActivityEvent} */ ({ ...doc.data(), id: doc.id }))), onError)
}
