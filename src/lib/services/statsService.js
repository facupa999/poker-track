import { getDocs, onSnapshot, collection, query, where } from 'firebase/firestore'
import { db } from '../firebase.js'
import { buildPlayerResults, summarizePlayerResults } from '../utils/playerStats.js'

function statsQueries(userId) {
  return [
    query(collection(db, 'sessions'), where('playerIds', 'array-contains', userId), where('status', '==', 'closed')),
    ...['buyins', 'cashouts', 'earlyExits'].map((name) => query(collection(db, name), where('playerId', '==', userId))),
  ]
}

const documents = (snapshot) => snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))

export async function getPlayerStats(userId) {
  const snapshots = await Promise.all(statsQueries(userId).map((q) => getDocs(q)))
  return summarizePlayerResults(buildPlayerResults(userId, ...snapshots.map(documents)))
}

// Apply filters and pagination only after loading all personal results.
export function listenPlayerStats(userId, callback, onError) {
  const data = new Array(4)
  const ready = new Set()
  let failed = false
  const unsubscribe = statsQueries(userId).map((q, index) => onSnapshot(q, (snapshot) => {
    data[index] = documents(snapshot)
    ready.add(index)
    if (ready.size === 4 && !failed) callback(summarizePlayerResults(buildPlayerResults(userId, ...data)))
  }, (error) => {
    failed = true
    onError?.(error)
  }))
  return () => unsubscribe.forEach((stop) => stop())
}
