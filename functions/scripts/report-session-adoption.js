import { applicationDefault, initializeApp } from 'firebase-admin/app'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'

const DAY_MS = 24 * 60 * 60 * 1000
const [projectId, days = '30'] = process.argv.slice(2)
if (!projectId || !/^\d+$/.test(days) || Number(days) < 1 || Number(days) > 90) {
  console.error('Uso: node functions/scripts/report-session-adoption.js <proyecto> [días, entre 1 y 90]')
  process.exit(1)
}

initializeApp({ credential: applicationDefault(), projectId })
const db = getFirestore()
const matureAt = Date.now() - DAY_MS
const sessions = db.collection('sessions').where('status', '==', 'closed')
  .where('closedAt', '>=', Timestamp.fromMillis(matureAt - Number(days) * DAY_MS))
  .where('closedAt', '<=', Timestamp.fromMillis(matureAt)).orderBy('closedAt', 'desc')
let cursor
let measured = 0
let pending = 0
let withoutMetrics = 0

async function hadOutstandingAfterDay(session) {
  const closedAt = session.get('closedAt')
  const cutoff = Timestamp.fromMillis(closedAt.toMillis() + DAY_MS)
  const activity = await session.ref.collection('activity')
    .where('occurredAt', '>=', closedAt).where('occurredAt', '<=', cutoff).get()
  const closure = activity.docs.find((event) => event.get('type') === 'session_closed')
  const initial = closure?.get('details.pendingAmount')
  if (!Number.isSafeInteger(initial)) return null
  const delta = activity.docs.reduce((sum, event) => sum + (event.get('details.pendingAmountDelta') ?? 0), 0)
  return initial + delta > 0
}

while (true) {
  const page = await (cursor ? sessions.startAfter(cursor) : sessions).limit(25).get()
  if (page.empty) break
  const results = await Promise.all(page.docs.map(hadOutstandingAfterDay))
  for (const result of results) {
    if (result == null) withoutMetrics++
    else {
      measured++
      if (result) pending++
    }
  }
  cursor = page.docs.at(-1)
}

console.log(JSON.stringify({
  days: Number(days), measured, withoutMetrics, pendingAfter24Hours: pending,
  pendingPercent: measured ? Number((100 * pending / measured).toFixed(1)) : null,
}, null, 2))
