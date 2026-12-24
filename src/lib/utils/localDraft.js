const fallback = new Map()

/** @param {string} key */
export function readDraft(key) {
  if (fallback.has(key)) return fallback.get(key)
  try {
    const tabDraft = sessionStorage.getItem(key)
    if (tabDraft !== null) return JSON.parse(tabDraft)
  } catch {
    // The browser may restrict access to tab storage.
  }
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}

/** @param {string} key @param {unknown} data */
export function writeDraft(key, data) {
  try {
    if (data == null) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(data))
  } catch {
    // Preserve retries across reloads even when local storage is full.
    try {
      sessionStorage.setItem(key, JSON.stringify(data))
      fallback.delete(key)
    } catch {
      fallback.set(key, data)
    }
    return
  }
  fallback.delete(key)
  try {
    sessionStorage.removeItem(key)
  } catch {
    // The persistent copy has already been saved.
  }
}
