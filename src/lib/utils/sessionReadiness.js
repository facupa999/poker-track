export const SESSION_SOURCES = ['session', 'buyins', 'cashouts', 'settlements', 'earlyExits', 'advancePayments']

export function emptySessionReadiness() {
  return Object.fromEntries(SESSION_SOURCES.map((source) => [source, false]))
}

/** @param {Record<string, boolean>} readiness */
export function isSessionReady(readiness) {
  return SESSION_SOURCES.every((source) => readiness?.[source] === true)
}
