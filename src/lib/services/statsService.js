import { httpsCallable } from 'firebase/functions'
import { collection, doc, documentId, getDoc, getDocs, getDocsFromServer, limit, onSnapshot, orderBy, query, startAfter, where } from 'firebase/firestore'
import { FINISHED_STATUSES } from '../../../functions/constants.js'
import { db, functions } from '../firebase.js'
import { buildPlayerResults, filterMonthlyResults, resultDateBounds, storedPlayerResult, tableOptions } from '../utils/playerStats.js'

const pageSize = 25
const movements = ['buyins', 'cashouts', 'earlyExits']
/** @param {import('firebase/firestore').QuerySnapshot} snapshot */
const documents = (snapshot) => snapshot.docs.map((doc) => ({ rows: doc.data().rows }))

/** @param {string} userId @param {ResultFilters} [filters] */
function resultsQuery(userId, filters = {}, status = where('status', '==', 'closed')) {
  const { lower, upper } = resultDateBounds(filters)
  const { table = '' } = filters
  const constraints = [
    where('playerIds', 'array-contains', userId),
    status,
    orderBy('closedAt', 'desc'),
  ]
  if (lower || upper) constraints.push(where('closedAt', '>=', lower || new Date('0001-01-01T00:00:00Z')))
  if (upper) constraints.push(where('closedAt', '<', upper))
  if (table.startsWith('group:')) constraints.push(where('groupId', '==', table.slice(6)))
  if (table.startsWith('place:')) constraints.push(where('location', '==', table.slice(6)))
  return query(collection(db, 'sessions'), ...constraints)
}

/**
 * @param {string} userId
 * @param {import('firebase/firestore').QuerySnapshot} snapshot
 * @param {number} count
 * @param {typeof getDocs} read Live views fall back to the cache; exports require the server.
 */
async function buildPage(userId, snapshot, count, read) {
  const docs = snapshot.docs.slice(0, count)
  const rows = []
  let { fromCache } = snapshot.metadata
  // Keep legacy 'in' queries bounded when the live window spans multiple pages.
  for (let offset = 0; offset < docs.length; offset += pageSize) {
    const sessions = docs.slice(offset, offset + pageSize).map((doc) =>
      /** @type {ResultSession} */ ({ ...doc.data(), id: doc.id }))
    const ids = sessions.filter((session) => session.status === 'closed' && !storedPlayerResult(session, userId))
      .map((session) => session.id)
    const snapshots = ids.length ? await Promise.all(movements.map((name) =>
      read(query(collection(db, name), where('playerId', '==', userId), where('sessionId', 'in', ids))))) : []
    const [buys, outs, exits] = snapshots.map((result) => result.docs.map((doc) => doc.data()))
    const partial = snapshots.some((result) => result.metadata.fromCache)
    if (partial) fromCache = true
    // Without cached movements the result is unknown, so do not present it as $0.
    const known = partial ? sessions.filter(({ id }) => !ids.includes(id)
      || [buys, outs, exits].some((items) => items.some((item) => item.sessionId === id))) : sessions
    rows.push(...buildPlayerResults(userId, known,
      /** @type {Buyin[]} */ (buys), /** @type {Cashout[]} */ (outs), /** @type {EarlyExit[]} */ (exits)))
  }
  return { rows, fromCache, cursor: snapshot.size > count ? docs.at(-1) ?? null : null }
}

/**
 * The history also lists games closed without final chips. Statistics and exports leave them out.
 * @param {string} userId
 * @param {ResultFilters} filters
 * @param {(page: LiveResults) => void} onPage
 * @param {ErrorHandler} onError
 */
export function listenPlayerResults(userId, filters, onPage, onError, count = pageSize) {
  // Firestore cannot query a missing field, and the earliest sessions have no location.
  if (filters.table === 'none') {
    return listenMonthlyResults(userId, filters, (rows, fromCache) =>
      onPage({ rows: rows.slice(0, count), hasMore: rows.length > count, fromCache }), onError)
  }
  const q = query(resultsQuery(userId, filters, where('status', 'in', FINISHED_STATUSES)), limit(count + 1))
  let revision = 0
  const stop = onSnapshot(q, { includeMetadataChanges: true }, (snapshot) => {
    if (snapshot.metadata.fromCache && count > pageSize) return
    const request = ++revision
    buildPage(userId, snapshot, count, getDocs).then(({ rows, cursor, fromCache }) => {
      if (request === revision) onPage({ rows, hasMore: Boolean(cursor), fromCache })
    }).catch((error) => {
      if (request === revision) onError(error)
    })
  }, (error) => {
    revision++
    onError(error)
  })
  return () => {
    revision++
    stop()
  }
}

/** @param {string} userId @param {ResultFilters} filters @param {ResultPage['cursor']} [cursor] */
export async function getPlayerResultsPage(userId, filters, cursor) {
  const base = resultsQuery(userId, filters)
  const q = cursor ? query(base, startAfter(cursor), limit(pageSize + 1)) : query(base, limit(pageSize + 1))
  return buildPage(userId, await getDocsFromServer(q), pageSize, getDocsFromServer)
}

/** @param {string} userId @param {ResultFilters} filters @param {ResultPage | null} [firstPage] */
export async function getAllPlayerResults(userId, filters, firstPage, isCurrent = () => true) {
  if (filters.table === 'none') {
    await ensureIndex(userId, isCurrent)
    return filterMonthlyResults(documents(await getDocsFromServer(monthsQuery(userId, filters))), filters)
  }
  let page = firstPage || await getPlayerResultsPage(userId, filters)
  const rows = [...page.rows]
  while (page.cursor && isCurrent()) {
    page = await getPlayerResultsPage(userId, filters, page.cursor)
    rows.push(...page.rows)
  }
  return rows
}

/** @param {string} userId */
export async function getResultTables(userId) {
  await ensureIndex(userId)
  const snapshot = await getDocsFromServer(collection(db, 'users', userId, 'resultMonths'))
  return tableOptions(filterMonthlyResults(documents(snapshot), {}))
}

/** @param {string} userId */
async function ensureIndex(userId, current = () => true) {
  const state = await getDoc(doc(db, 'users', userId, 'resultIndex', 'state'))
  if (state.data()?.ready) return
  const prepare = httpsCallable(functions, 'preparePlayerResults')
  while (current()) {
    const { data } = await prepare()
    if (/** @type {{ready: boolean}} */ (data).ready) return
  }
}

/** @param {string} userId @param {ResultFilters} filters */
function monthsQuery(userId, { from, to }) {
  const bounds = from || to ? [
    where(documentId(), '>=', from?.slice(0, 7) || '0001-01'),
    where(documentId(), '<=', to?.slice(0, 7) || '9999-12'),
  ] : []
  return query(collection(db, 'users', userId, 'resultMonths'), ...bounds)
}

/**
 * @param {string} userId
 * @param {ResultFilters} filters
 * @param {(rows: ResultRow[], fromCache: boolean) => void} onRows
 * @param {ErrorHandler} onError
 */
export function listenMonthlyResults(userId, filters, onRows, onError) {
  let active = true
  /** @type {(() => void) | undefined} */
  let stop
  ensureIndex(userId, () => active).then(() => {
    if (!active) return
    stop = onSnapshot(monthsQuery(userId, filters), { includeMetadataChanges: true }, (snapshot) => {
      onRows(filterMonthlyResults(documents(snapshot), filters), snapshot.metadata.fromCache)
    }, onError)
  }).catch((cause) => {
    if (active) onError(cause)
  })
  return () => {
    active = false
    stop?.()
  }
}
