export const SESSION_SOURCES = ['session', 'buyins', 'cashouts', 'settlements']

export function emptySessionReadiness() {
  return Object.fromEntries(SESSION_SOURCES.map((source) => [source, false]))
}

export function isSessionReady(readiness) {
  return SESSION_SOURCES.every((source) => readiness?.[source] === true)
}
