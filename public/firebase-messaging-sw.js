importScripts('https://www.gstatic.com/firebasejs/11.6.0/firebase-app-compat.js')
importScripts('https://www.gstatic.com/firebasejs/11.6.0/firebase-messaging-compat.js')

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
  self.registration.showNotification(payload.notification.title, {
    body: payload.notification.body,
    icon: '/favicon.svg',
  })
})

self.addEventListener('fetch', () => {})
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(clients.claim()))
