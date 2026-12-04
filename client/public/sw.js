// MediMate AI Service Worker (PWA Installability + Notifications)
self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Keep API requests always live network-first; pass through cleanly
self.addEventListener('fetch', (event) => {
  // Let browser handle network directly so health data & APIs are always fresh
  return;
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow('/patient/sakhi');
      }
    })
  );
});
