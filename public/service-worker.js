self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('push', (event) => {
  let payload = {}
  try {
    payload = event.data ? event.data.json() : {}
  } catch {
    payload = { body: event.data?.text() || 'Open Mana Kirana to view your order update.' }
  }

  const safeBody = String(payload.body || 'Open Mana Kirana to view your order update.')
    .replace(/4-digit pickup PIN is \d{4}/gi, 'Your pickup PIN is available in your order history.')
  const options = {
    body: safeBody,
    icon: '/pwa-icon-192.png',
    badge: '/pwa-icon-192.png',
    tag: payload.tag || 'mana-kirana-order-update',
    data: { url: payload.url === '/shopkeeper' ? '/shopkeeper' : '/orders' },
  }
  event.waitUntil(self.registration.showNotification(payload.title || 'Mana Kirana order update', options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const path = event.notification.data?.url || '/'
  const target = new URL(path, self.location.origin)
  if (target.origin !== self.location.origin) target.pathname = '/'

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const appWindow = clients.find((client) => new URL(client.url).origin === self.location.origin)
      if (appWindow) {
        return appWindow.navigate(target.href).then((navigatedWindow) => (navigatedWindow || appWindow).focus())
      }
      return self.clients.openWindow(target.href)
    }),
  )
})
