// The bell sound for reminders while Varsitor is open. It now uses the same shared,
// phone-ready audio as the push chime (lib/pushChime.js), so it also works on phones
// once the person has tapped the screen. If sound is not allowed yet, it quietly
// does nothing (the on-screen alert and push notification still show).
import { playChime as playPushChime } from "./pushChime.js";

export function playChime() {
  try {
    playPushChime({ alarm: true });
  } catch {
    /* sound is a bonus, never an error */
  }
}
