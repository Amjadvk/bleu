// Bleu service worker: shows reminders. It has no fetch handler on purpose,
// so the app is always loaded fresh from the network and never goes stale.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      let messages = [];
      try {
        if (event.data) messages = [event.data.json()].flat();
      } catch {
        /* empty or not JSON: fetch the inbox instead */
      }
      if (!messages.length) {
        try {
          const sub = await self.registration.pushManager.getSubscription();
          if (sub) {
            const res = await fetch('/api/push/inbox', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ endpoint: sub.endpoint }),
            });
            if (res.ok) messages = await res.json();
          }
        } catch {
          /* offline: fall through to the generic message */
        }
      }
      // Every push must show something, or iOS stops delivering them.
      if (!messages.length) messages = [{ title: 'Bleu', body: 'A subscription is ending soon', tag: 'bleu' }];
      await Promise.all(
        messages.map((m) =>
          self.registration.showNotification(m.title || 'Bleu', {
            body: m.body || '',
            tag: m.tag || 'bleu',
            icon: '/icon-192.png',
            badge: '/icon-192.png',
            data: { url: m.url || '/#/overview' },
          }),
        ),
      );
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/#/overview', self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (open) {
        await open.focus();
        if ('navigate' in open) await open.navigate(url).catch(() => {});
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
