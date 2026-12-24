import { collection, doc, getDocsFromServer, limit, orderBy, query, updateDoc, where } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { db, functions } from '../firebase.js'

const suggestions = collection(db, 'suggestions')

/** @param {string} title @param {string} description */
export async function submitSuggestion(title, description) {
  await httpsCallable(functions, 'submitSuggestion')({ title, description })
}

/** @param {number} resultLimit @param {string | undefined | null} authorId */
export async function getSuggestions(resultLimit, authorId) {
  const owned = authorId ? [where('authorId', '==', authorId)] : []
  const snapshot = await getDocsFromServer(query(suggestions, ...owned, orderBy('createdAt', 'desc'), limit(resultLimit)))
  return snapshot.docs.map((item) => /** @type {Suggestion} */ ({ ...item.data(), id: item.id }))
}

/** @param {string} id @param {string} status */
export function setSuggestionStatus(id, status) {
  return updateDoc(doc(suggestions, id), { status })
}
