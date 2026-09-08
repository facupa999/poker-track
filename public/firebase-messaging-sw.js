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
        await appClient.navigate(targetUrl)
        return appClient.focus()
      }
      return clients.openWindow(targetUrl)
    })
  )
})

const APP_CACHE = 'poker-track-shell-v1'
const APP_SHELL = ['/', '/index.html', '/manifest.json', '/favicon.svg', '/icon-192.png', '/icon-512.png']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(APP_CACHE).then(async (cache) => {
    await cache.addAll(APP_SHELL)
    const indexResponse = await fetch('/index.html')
    const indexText = await indexResponse.clone().text()
    await cache.put('/index.html', indexResponse)
    const assets = [...indexText.matchAll(/(?:src|href)="(\/assets\/[^"?#]+)"/g)].map((match) => match[1])
    if (assets.length > 0) await cache.addAll([...new Set(assets)])
  }))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(Promise.all([
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== APP_CACHE).map((key) => caches.delete(key)))),
    clients.claim(),
  ]))
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request)
      .then((response) => {
        const copy = response.clone()
        caches.open(APP_CACHE).then((cache) => cache.put('/index.html', copy))
        return response
      })
      .catch(() => caches.match('/index.html')))
    return
  }

  event.respondWith(caches.match(request).then((cached) => cached || fetch(request).then((response) => {
    if (response.ok) {
      const copy = response.clone()
      caches.open(APP_CACHE).then((cache) => cache.put(request, copy))
    }
    return response
  })))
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
    icon: '/favicon.svg',
    data: payload.data,
  })
})
