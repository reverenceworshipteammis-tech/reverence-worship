self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {});

self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : {};
  const notificationId = data.notificationId ? String(data.notificationId) : null;
  event.waitUntil(self.registration.showNotification(data.title || "Reverence Worship", {
    body: data.body || "You have a new notification.",
    icon: "/pwa-icon-512.png",
    // Android uses the badge in the collapsed status bar. This asset has a
    // transparent background, so it does not render as a white square.
    badge: "/logo-for-notification.png",
    tag: notificationId ? `reverence-${notificationId}` : "reverence-notification",
    renotify: Boolean(notificationId),
    silent: false,
    timestamp: Date.now(),
    data: { url: data.url || "/app", notificationId },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/app", self.location.origin).href;
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
    const existing = windows.find((windowClient) => windowClient.url.startsWith(self.location.origin));
    return existing ? existing.focus() : clients.openWindow(url);
  }));
});
