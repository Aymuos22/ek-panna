// Shows "your story is ready" on the phone, even when the site is closed. It stores and intercepts nothing.
self.addEventListener("push", event => {
  let message = {};
  try { message = event.data.json(); } catch { /* shown with the fallback text */ }
  event.waitUntil(self.registration.showNotification("Ek Panna", {
    body: message.body || "There's news about your story.", tag: message.tag, icon: "/icon-192.png", data: { url: message.url || "/requests" },
  }));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = new URL(event.notification.data.url, self.location.origin);
  event.waitUntil(url.origin === self.location.origin ? self.clients.openWindow(url.href) : undefined);
});
