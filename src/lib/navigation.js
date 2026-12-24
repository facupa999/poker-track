/** @param {string} kind @param {string} token */
export function invitePath(kind, token) {
  if (!['partida', 'asiento'].includes(kind)
    || typeof token !== 'string'
    || !/^[A-Za-z0-9_-]{32}$/.test(token)) return ''
  return `/invite/${kind}/${token}`
}

export function destinationAfterAuth() {
  const path = window.location.hash.replace(/^#/, '') || '/'
  const [, kind, token] = path.match(/^\/invite\/([^/]+)\/([^/]+)(?:\/register)?$/) || []
  return invitePath(kind, token)
    || (/^\/(session\/[^/]+|history|stats|profile|suggestions)$/.test(path) ? path : '/dashboard')
}
