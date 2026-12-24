import { db } from '../firebase.js'
import { collection, endAt, getDocs, query, orderBy, limit, startAt } from 'firebase/firestore'

/** @param {string} search */
export async function searchPlayers(search, resultLimit = 20) {
  const term = search.trim()
  if (!term) return []
  const variants = [...new Set([
    term,
    term.toLocaleLowerCase('es-AR'),
    term.toLocaleUpperCase('es-AR'),
    term.slice(0, 1).toLocaleUpperCase('es-AR') + term.slice(1).toLocaleLowerCase('es-AR'),
  ])]
  const snapshots = await Promise.all(variants.map((variant) => getDocs(query(
    collection(db, 'publicProfiles'),
    orderBy('displayName'),
    startAt(variant),
    endAt(`${variant}\uf8ff`),
    limit(resultLimit),
  ))))
  const players = new Map()
  for (const snap of snapshots) {
    for (const item of snap.docs) players.set(item.id, { id: item.id, ...item.data() })
  }
  return [...players.values()]
    .sort((a, b) => a.displayName.localeCompare(b.displayName, 'es-AR'))
    .slice(0, resultLimit)
}
