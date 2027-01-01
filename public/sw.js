const CACHE_NAME = 'immy-drinks-shell-v4'
const APP_SHELL = ['/', '/manifest.webmanifest', '/favicon.png', '/icons/icon-192.png', '/icons/icon-512.png']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))),
  )
  self.clients.claim()
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then((response) => {
      const copy = response.clone()
      void caches.open(CACHE_NAME).then((cache) => cache.put('/', copy))
      return response
    }).catch(async () => (await caches.match(request)) || (await caches.match('/'))))
    return
  }

  if (url.pathname.startsWith('/assets/') || APP_SHELL.includes(url.pathname)) {
    event.respondWith(fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone()
        void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy))
      }
      return response
    }).catch(async () => (await caches.match(request)) || Response.error()))
  }
})

self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    const payload = event.data ? event.data.json() : {}
    const openClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const appIsVisible = openClients.some((client) => client.visibilityState === 'visible')
    if (appIsVisible) {
      for (const client of openClients) client.postMessage({ type: 'new-order-push', payload })
      return
    }
    const url = payload.url || '/admin/notifications'
    await self.registration.showNotification(payload.title || 'New Immy Drinks order', {
      body: payload.body || 'A new customer order has arrived.',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: payload.tag || 'immy-new-order',
      renotify: true,
      silent: false,
      vibrate: [180, 90, 180],
      data: { url, notificationId: payload.notificationId, orderId: payload.orderId },
    })
  })())
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const requestedTarget = new URL(event.notification.data?.url || '/admin/notifications', self.location.origin)
  const target = requestedTarget.origin === self.location.origin
    ? requestedTarget
    : new URL('/admin/notifications', self.location.origin)
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of windows) {
      if (new URL(client.url).origin !== target.origin) continue
      await client.navigate(target.href)
      return client.focus()
    }
    return self.clients.openWindow(target.href)
  })())
})
