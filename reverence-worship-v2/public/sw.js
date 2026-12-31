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
  const notificationUrl = data.url || "/app";
  const messageId = Number(new URL(notificationUrl, self.location.origin).searchParams.get("messageId"));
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
    data: {
      url: notificationUrl,
      notificationId,
      messageId: Number.isSafeInteger(messageId) && messageId > 0 ? messageId : null,
    },
  }));
});

self.addEventListener("message", (event) => {
  if (event.data?.type !== "community-messages-read" || !Array.isArray(event.data.messageIds)) return;
  const messageIds = new Set(
    event.data.messageIds
      .filter((id) => Number.isSafeInteger(id) && id > 0)
      .map(String),
  );
  if (!messageIds.size) return;
  event.waitUntil(self.registration.getNotifications().then((notifications) => {
    notifications.forEach((notification) => {
      if (messageIds.has(String(notification.data?.messageId))) notification.close();
    });
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const destination = new URL(event.notification.data?.url || "/app", self.location.origin);
  const url = destination.origin === self.location.origin
    ? destination.href
    : new URL("/app", self.location.origin).href;
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
    const existing = windows.find((windowClient) => new URL(windowClient.url).pathname === "/app")
      ?? windows.find((windowClient) => new URL(windowClient.url).origin === self.location.origin);
    if (existing) {
      const navigated = await existing.navigate(url);
      if (navigated) return navigated.focus();
    }
    return clients.openWindow(url);
  }));
});
