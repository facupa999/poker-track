import { collection, onSnapshot, orderBy, query } from 'firebase/firestore'
import { db } from '../firebase.js'

export function listenActivity(sessionId, callback, onError) {
  return onSnapshot(query(collection(db, 'sessions', sessionId, 'activity'), orderBy('occurredAt', 'desc')),
    (snapshot) => callback(snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))), onError)
}
