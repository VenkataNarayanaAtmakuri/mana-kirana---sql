self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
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
