self.addEventListener("push", (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch { payload = { body: event.data?.text() ?? "A SHABA order needs attention." }; }
  const title = payload.title || "SHABA order update";
  event.waitUntil(self.registration.showNotification(title, {
    body: payload.body || "There is a new update in your store dashboard.",
    icon: "/shaba-wordmark-mask.png",
    badge: "/shaba-wordmark-mask.png",
    tag: payload.tag || "shaba-store-order",
    renotify: true,
    data: { url: "/admin" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const clientsList = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of clientsList) {
      if ("focus" in client) {
        await client.navigate("/admin");
        return client.focus();
      }
    }
    return self.clients.openWindow("/admin");
  })());
});
