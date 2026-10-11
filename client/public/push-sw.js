// Push notification handlers (2026-10-06). Loaded into the app's service
// worker with importScripts (see vite.config.js).
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Varsitor", body: event.data ? event.data.text() : "" };
  }
  const options = {
    body: data.body || "",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    tag: data.tag || undefined,
    renotify: !!data.tag,
    data: { url: data.url || "/" },
  };
  // Every Varsitor notification has its own short buzz on phones that support it
  // (Android Chrome). Reminders override this below with a longer pattern.
  options.vibrate = [120, 60, 120];
  // Reminders behave like an alarm: they stay on screen until dismissed and
  // vibrate on phones. The sound is the device's own notification sound.
  if (data.alarm) {
    options.requireInteraction = true;
    options.vibrate = [250, 120, 250, 120, 500];
    options.silent = false;
  }
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(data.title || "Varsitor", options),
      tellOpenPage(data),
    ])
  );
});

// If Varsitor is open (any tab or the installed app, in front or behind), ask ONE
// of its pages to play the Varsitor chime (client/src/lib/pushChime.js). Never
// allowed to fail the notification itself.
function tellOpenPage(data) {
  return self.clients
    .matchAll({ type: "window", includeUncontrolled: true })
    .then((list) => {
      if (!list.length) return;
      const target = list.find((c) => c.focused) || list.find((c) => c.visibilityState === "visible") || list[0];
      target.postMessage({ type: "varsitor-push", alarm: !!data.alarm });
    })
    .catch(() => {});
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ("focus" in client) {
          if ("navigate" in client) client.navigate(url).catch(() => {});
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
