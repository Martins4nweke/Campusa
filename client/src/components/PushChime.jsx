import { useEffect } from "react";
import { playChime, prepareChime } from "../lib/pushChime.js";

// Plays Varsitor's own chime when a push notification arrives while the app is
// open (see lib/pushChime.js and public/push-sw.js). Renders nothing.
export default function PushChime() {
  useEffect(() => {
    // Phones only treat the END of a touch (touchend / click) as permission to make
    // sound, so listen for those as well. The listeners stay for the whole visit and
    // only do any work while the audio is not yet running (a phone can pause it again
    // after the app has been in the background).
    const events = ["touchend", "pointerup", "click", "keydown"];
    const unlock = () => {
      prepareChime();
    };
    events.forEach((e) => window.addEventListener(e, unlock, { capture: true, passive: true }));

    const sw = typeof navigator !== "undefined" ? navigator.serviceWorker : null;
    const onMessage = (event) => {
      const d = event && event.data;
      if (d && d.type === "varsitor-push") playChime({ alarm: !!d.alarm });
    };
    if (sw && sw.addEventListener) sw.addEventListener("message", onMessage);
    return () => {
      events.forEach((e) => window.removeEventListener(e, unlock, true));
      if (sw && sw.removeEventListener) sw.removeEventListener("message", onMessage);
    };
  }, []);
  return null;
}
