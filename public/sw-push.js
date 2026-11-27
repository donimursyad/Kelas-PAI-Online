self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload = {
    title: 'Kelas PAI Digital',
    body: 'Ada pembaruan terbaru di kelas Anda.',
    url: '/',
    tag: 'pai-digital-notif',
  };

  try {
    const parsed = event.data.json();
    if (parsed && typeof parsed === 'object') {
      payload = {
        title: String(parsed.title || 'Kelas PAI Digital'),
        body: String(parsed.body || 'Ada pembaruan terbaru di kelas Anda.'),
        url: String(parsed.url || '/'),
        tag: String(parsed.tag || 'pai-digital-notif'),
      };
    }
  } catch {
    try {
      const txt = event.data.text();
      if (txt) payload.body = txt;
    } catch {
      // Ignore malformed push body
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: payload.tag,
      renotify: true,
      data: { url: payload.url },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus().then((focusedClient) => {
            if (focusedClient && 'postMessage' in focusedClient) {
              focusedClient.postMessage({ type: 'PAI_NOTIF_CLICK', url: targetUrl });
            }
            return focusedClient;
          });
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
