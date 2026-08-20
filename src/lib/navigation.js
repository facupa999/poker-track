export function destinationAfterAuth() {
  const path = window.location.hash.replace(/^#/, '') || '/'
  return /^\/(session\/[^/]+|history|stats|profile)$/.test(path) ? path : '/dashboard'
}
