import { db } from '../firebase.js'
import { collection, getDocs, query, orderBy, limit } from 'firebase/firestore'

export async function getAllPlayers() {
  const q = query(collection(db, 'publicProfiles'), orderBy('displayName'), limit(100))
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}
