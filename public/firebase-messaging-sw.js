self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const sessionId = event.notification.data?.sessionId
  const targetUrl = sessionId
    ? `${self.location.origin}/#/session/${encodeURIComponent(sessionId)}`
    : `${self.location.origin}/`

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windowClients) => {
      const appClient = windowClients.find((client) => new URL(client.url).origin === self.location.origin)
      if (appClient) {
        try {
          await appClient.navigate(targetUrl)
          return await appClient.focus()
        } catch {
          // Browsers reject tabs that this worker does not control yet.
        }
      }
      return clients.openWindow(targetUrl)
    })
  )
})

const APP_CACHE_PREFIX = 'poker-track-shell-'
const APP_CACHE = `${APP_CACHE_PREFIX}v4`
const APP_SHELL = ['/manifest.json', '/favicon.svg', '/icon-192.png', '/icon-512.png']

self.addEventListener('activate', (event) => {
  event.waitUntil(Promise.all([
    caches.keys().then((keys) => Promise.all(keys
      .filter((key) => key.startsWith(APP_CACHE_PREFIX) && key !== APP_CACHE)
      .map((key) => caches.delete(key)))),
    clients.claim(),
  ]))
})

async function cacheShell(response) {
  if (!response.ok) throw new Error('Offline app shell unavailable')
  const cache = await caches.open(APP_CACHE)
  const html = await response.clone().text()
  const previous = await cache.match('/index.html')
  if (previous && await previous.text() === html) return
  const entries = [...html.matchAll(/(?:src|href)="(\/assets\/[^"?#]+)"/g)].map((match) => match[1])
  let assets = []
  if (entries.length) {
    const manifest = await fetch('/offline-assets.json', { cache: 'no-cache' })
    if (!manifest.ok) throw new Error('Offline asset list unavailable')
    assets = await manifest.json()
    if (!Array.isArray(assets) || !entries.every((path) => assets.includes(path))) {
      throw new Error('Offline asset list does not match the app version')
    }
  }
  const missing = (await Promise.all(assets.map(async (path) => (await cache.match(path)) ? null : path))).filter(Boolean)
  if (missing.length) await cache.addAll(missing)
  await cache.put('/index.html', response)
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(APP_CACHE)
    await cache.addAll(APP_SHELL)
    await cacheShell(await fetch('/index.html', { cache: 'no-cache' }))
    await self.skipWaiting()
  })())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || url.pathname.startsWith('/__/')) return

  if (request.mode === 'navigate') {
    const response = fetch(request)
    event.waitUntil(response.then((result) => {
      if (result.ok && result.headers.get('content-type')?.includes('text/html')) return cacheShell(result.clone())
    }).catch(() => {}))
    event.respondWith(response.catch(() => caches.match('/index.html', { cacheName: APP_CACHE })))
    return
  }

  if (!url.pathname.startsWith('/assets/') && !APP_SHELL.includes(url.pathname)) return
  const result = caches.open(APP_CACHE).then(async (cache) => {
    const cached = await cache.match(request)
    if (cached) return { response: cached }
    const response = await fetch(request)
    const written = response.ok && !response.headers.get('content-type')?.includes('text/html')
      ? cache.put(request, response.clone()) : undefined
    return { response, written }
  })
  event.waitUntil(result.then(({ written }) => written).catch(() => {}))
  event.respondWith(result.then(({ response }) => response))
})

importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-app-compat.js')
importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging-compat.js')

firebase.initializeApp({
  apiKey: 'AIzaSyCNUnbL7LwYM6Ng2sltoR_mt5F5ozKvGs8',
  authDomain: 'poker-track-ebb4e.firebaseapp.com',
  projectId: 'poker-track-ebb4e',
  storageBucket: 'poker-track-ebb4e.firebasestorage.app',
  messagingSenderId: '877984542524',
  appId: '1:877984542524:web:8debcabc4750678a98b839',
})

const messaging = firebase.messaging()

messaging.onBackgroundMessage((payload) => {
  if (!payload.data?.title) return
  self.registration.showNotification(payload.data.title, {
    body: payload.data.body,
    icon: '/icon-192.png',
    data: payload.data,
  })
})
