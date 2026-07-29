const STORAGE_KEY = 'poker-theme'

function load() {
  const stored = localStorage.getItem(STORAGE_KEY)
  if (stored === 'dark' || stored === 'light') return stored
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function getTheme() {
  return load()
}

export function toggleTheme() {
  const next = load() === 'dark' ? 'light' : 'dark'
  document.documentElement.setAttribute('data-theme', next)
  localStorage.setItem(STORAGE_KEY, next)
  return next
}

export function initTheme() {
  const val = load()
  document.documentElement.setAttribute('data-theme', val)
}
