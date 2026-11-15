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
  // Meetings v2 stage A2: an incoming call rings like a phone call, with Accept and Decline on the notification.
  // Decline is sent from here, so no page has to open (the link is signed for this person and meeting).
  if (data.ring && data.ring.code) {
    options.requireInteraction = true;
    options.vibrate = [600, 300, 600, 300, 600, 300, 600];
    options.silent = false;
    options.data.ring = data.ring;
    options.actions = [{ action: "accept", title: "Accept" }].concat(data.ring.decline ? [{ action: "decline", title: "Decline" }] : []);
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
      target.postMessage({ type: "varsitor-push", alarm: !!data.alarm, ring: !!data.ring });
    })
    .catch(() => {});
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const ring = event.notification.data && event.notification.data.ring;
  if (ring && event.action === "decline" && ring.decline) {
    event.waitUntil(fetch(ring.decline, { method: "POST", mode: "no-cors" }).catch(() => {}));
    return;
  }
  let url = (event.notification.data && event.notification.data.url) || "/";
  if (ring && event.action === "accept") url += (url.includes("?") ? "&" : "?") + "answer=accept";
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
