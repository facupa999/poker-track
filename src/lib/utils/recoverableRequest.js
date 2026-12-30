import { errorCode } from './errors.js'
import { readDraft, writeDraft } from './localDraft.js'

const definitiveErrors = new Set([
  'functions/invalid-argument', 'functions/not-found', 'functions/already-exists',
  'functions/permission-denied', 'functions/failed-precondition', 'functions/unauthenticated',
])

/** @param {string} key */
export function pendingRequest(key) {
  return readDraft(key)?.data ?? null
}

/** Forgets the local attempt; it does not undo a request the server already saved. @param {string} key */
export function discardRequest(key) {
  writeDraft(key, null)
}

/** @template {object} T, R @param {string} key @param {T} data @param {(request: T & {requestId: string}) => Promise<R>} send */
export async function sendRecoverableRequest(key, data, send) {
  const saved = readDraft(key)
  if (saved && JSON.stringify(saved.data) !== JSON.stringify(data)) {
    throw new Error('Primero reintentá la operación pendiente para confirmar si se guardó.')
  }
  const request = saved ?? { requestId: crypto.randomUUID(), data }
  writeDraft(key, request)
  function clearRequest() {
    if (readDraft(key)?.requestId === request.requestId) writeDraft(key, null)
  }
  try {
    const response = await send({ ...request.data, requestId: request.requestId })
    clearRequest()
    return response
  } catch (error) {
    if (definitiveErrors.has(errorCode(error))) clearRequest()
    throw error
  }
}
