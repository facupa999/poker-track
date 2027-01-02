import { auth, db, functions } from '../firebase.js'
import {
  collection,
  getDoc,
  getDocs,
  doc,
  query,
  where,
  orderBy,
  onSnapshot,
  limit,
} from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { FINISHED_STATUSES } from '../../../functions/constants.js'
import { discardRequest, pendingRequest, sendRecoverableRequest } from '../utils/recoverableRequest.js'

const col = collection(db, 'sessions')

const creationKey = () => `pokertrack:create-session:${auth.currentUser?.uid}`

export function getPendingSessionCreation() {
  return pendingRequest(creationKey())
}

export function discardPendingSessionCreation() {
  discardRequest(creationKey())
}

/** @param {{hostName: string, groupName: string, players: Player[], preparationMs: number}} data */
export async function createSession(data) {
  const result = await sendRecoverableRequest(creationKey(), data, httpsCallable(functions, 'createSession'))
  return /** @type {{ sessionId: string }} */ (result.data).sessionId
}

/** @param {string} userId */
export async function getOwnedGroups(userId) {
  const owned = await getDocs(query(collection(db, 'groups'), where('ownerId', '==', userId)))
  return owned.docs.map((item) => item.data().name).sort((left, right) => left.localeCompare(right, 'es-AR'))
}

/** @param {string} sessionId */
const playersKey = (sessionId) => `pokertrack:add-players:${auth.currentUser?.uid}:${sessionId}`

/** @param {string} sessionId @returns {Player[] | null} */
export function pendingPlayers(sessionId) {
  return pendingRequest(playersKey(sessionId))?.players ?? null
}

/** @param {string} sessionId */
export function discardPendingPlayers(sessionId) {
  discardRequest(playersKey(sessionId))
}

/** @param {{sessionId: string, players: Player[]}} options */
export async function addPlayersToSession({ sessionId, players }) {
  const result = await sendRecoverableRequest(playersKey(sessionId), { sessionId, players }, httpsCallable(functions, 'addPlayersToSession'))
  return /** @type {{ added: { playerId: string, seatNumber: number }[] }} */ (result.data).added
}

/** @param {{sessionId: string, playerId: string}} options */
export async function removePlayer({ sessionId, playerId }) {
  await httpsCallable(functions, 'removePlayer')({ sessionId, playerId })
}

/** @param {string} sessionId */
export async function cancelSession(sessionId) {
  await httpsCallable(functions, 'cancelSession')({ sessionId })
}

/** @param {{sessionId: string, draftEdits?: Record<string, number|null>}} options */
export async function closeWithoutResults({ sessionId, draftEdits = {} }) {
  await httpsCallable(functions, 'closeWithoutResults')({ sessionId, draftEdits })
}

/** @param {{sessionId: string, newAdminId: string}} options */
export async function transferSessionAdmin({ sessionId, newAdminId }) {
  const transfer = httpsCallable(functions, 'transferSessionAdmin')
  const result = await transfer({ sessionId, newAdminId })
  return result.data
}

/** @param {{sessionId: string, stage: string, draftEdits?: Record<string, number|null>}} options */
export async function setSessionStage({ sessionId, stage, draftEdits }) {
  const updateStage = httpsCallable(functions, 'setSessionStage')
  const result = await updateStage({ sessionId, stage, ...(draftEdits === undefined ? {} : { draftEdits }) })
  return result.data
}

/** @param {string} id */
export async function getSession(id) {
  const snap = await getDoc(doc(db, 'sessions', id))
  return snap.exists() ? /** @type {PokerSession} */ ({ ...snap.data(), id: snap.id }) : null
}

/** @param {string} userId */
export async function getActiveSessions(userId) {
  const q = activeSessionsQuery(userId)
  const snap = await getDocs(q)
  return snap.docs.map((d) => /** @type {PokerSession} */ ({ ...d.data(), id: d.id }))
}

/** @param {string} userId */
function activeSessionsQuery(userId) {
  return query(
    col,
    where('playerIds', 'array-contains', userId),
    where('status', '==', 'active'),
    orderBy('createdAt', 'desc')
  )
}

/** @param {string} userId */
export async function getRecentSessions(userId, resultLimit = 10) {
  const snap = await getDocs(query(historyQuery(userId), limit(resultLimit)))
  return snap.docs.map((d) => /** @type {PokerSession} */ ({ ...d.data(), id: d.id }))
}

/** @param {string} userId */
function historyQuery(userId) {
  return query(
    col,
    where('playerIds', 'array-contains', userId),
    where('status', 'in', FINISHED_STATUSES),
    orderBy('closedAt', 'desc')
  )
}

/** @param {string} id @param {Listener<PokerSession | null>} callback @param {ErrorHandler} onError */
export function listenSession(id, callback, onError) {
  return onSnapshot(
    doc(db, 'sessions', id), { includeMetadataChanges: true },
    (snap) => callback(snap.exists() ? /** @type {PokerSession} */ ({ ...snap.data(), id: snap.id }) : null, snap.metadata),
    onError
  )
}

/** @param {string} userId @param {(sessions: PokerSession[]) => void} callback @param {ErrorHandler} onError */
export function listenActiveSessions(userId, callback, onError) {
  return onSnapshot(
    activeSessionsQuery(userId),
    (snap) => callback(snap.docs.map((d) => /** @type {PokerSession} */ ({ ...d.data(), id: d.id }))),
    onError
  )
}

/** @param {string} userId @param {(sessions: PokerSession[]) => void} callback @param {ErrorHandler} onError */
export function listenHistory(userId, callback, onError, resultLimit = 25) {
  return onSnapshot(
    query(historyQuery(userId), limit(resultLimit + 1)),
    (snap) => callback(snap.docs.map((d) => /** @type {PokerSession} */ ({ ...d.data(), id: d.id }))),
    onError
  )
}

/** @param {string} status @param {(sessions: PokerSession[]) => void} callback @param {ErrorHandler} onError */
export function listenManagedSessions(status, callback, onError, resultLimit = 25) {
  const [filter, dateField] = status === 'closed'
    ? [where('status', 'in', FINISHED_STATUSES), 'closedAt']
    : [where('status', '==', status), 'createdAt']
  return onSnapshot(
    query(col, filter, orderBy(dateField, 'desc'), limit(resultLimit + 1)),
    (snap) => callback(snap.docs.map((item) => /** @type {PokerSession} */ ({ ...item.data(), id: item.id }))),
    onError
  )
}
