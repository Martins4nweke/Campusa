import { Icon } from "./MeetingIcons.jsx";

// Microphone help (2026-11-15). When the phone refuses the microphone (Unmute, or recording a voice note), this says why
// and what to do on that kind of device, with Try again. Nobody whose microphone works ever sees it.
// Why it failed, from the browser's reason and whether the microphone is allowed, blocked or not decided yet:
//   covered - not decided, but the question never showed: on Android, something is drawn on top of the screen
//             (chat bubbles, screen recorders, dimmers), and Android will not show permission questions then
//   blocked - someone tapped Block earlier, so the phone will not ask again
//   busy    - another app (often a call) is using the microphone
//   none    - no microphone found
export async function micProblem(err) {
  const name = String(err?.name || "");
  const msg = String(err?.message || "");
  let state = "";
  try {
    state = (await navigator.permissions?.query({ name: "microphone" }))?.state || "";
  } catch {
    /* Safari and some others cannot say */
  }
  if (/NotFound|DevicesNotFound|Overconstrained/.test(name) || /not found|no device/i.test(msg)) return "none";
  if (/NotReadable|TrackStart|AbortError/.test(name) || /in use|could not start/i.test(msg)) return "busy";
  if (state === "denied") return "blocked";
  if (/NotAllowed|PermissionDenied|Security/.test(name) || /permission|denied|not allowed/i.test(msg)) {
    if (state === "granted") return "busy";
    if (deviceKind() === "iphone") return "blocked"; // iPhones cannot say "not decided"; a refusal there means blocked
    return "covered";
  }
  return "other";
}

export function deviceKind() {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && typeof document !== "undefined" && "ontouchend" in document)) return "iphone";
  if (/Android/i.test(ua)) return "android";
  return "computer";
}

const ALLOW_STEPS = {
  android: ["In Chrome, tap the icon to the left of the web address.", "Tap Permissions, then Microphone, then Allow.", "Come back here and tap Try again."],
  iphone: ["In Safari, tap aA in the address bar.", "Tap Website Settings, then Microphone, then Allow.", "Come back here and tap Try again."],
  computer: ["Click the icon to the left of the web address.", "Set Microphone to Allow.", "Click Try again."],
};

export default function MicHelp({ kind, onRetry, onClose, docked = false }) {
  if (!kind) return null;
  const dev = deviceKind();
  let title = "";
  let text = "";
  let steps = null;
  if (kind === "covered") {
    title = "Your phone could not ask to use the microphone";
    text = "Something is on top of the screen, so Android will not show the question. Close chat bubbles or floating buttons (WhatsApp, Messenger, screen recorders, screen dimmers), then tap Try again.";
    steps = null;
  } else if (kind === "blocked") {
    title = "The microphone is blocked for this site";
    text = "It was blocked earlier, so the phone will not ask again. To allow it:";
    steps = ALLOW_STEPS[dev];
  } else if (kind === "busy") {
    title = "Another app is using the microphone";
    text = "Finish the other call or recording (for example a WhatsApp or phone call), then tap Try again.";
  } else if (kind === "none") {
    title = "No microphone was found";
    text = dev === "computer" ? "Plug in headphones with a microphone (or a webcam with one), then click Try again." : "Check that nothing is blocking the microphone, then tap Try again.";
  } else {
    title = "The microphone could not be turned on";
    text = "Allow the microphone for this site and try again.";
    steps = ALLOW_STEPS[dev];
  }
  return (
    <div className={"mtg-mic-help" + (docked ? " docked" : "")} role="alert">
      <div className="mtg-mic-help-title"><Icon name="micOff" size={18} /> <strong>{title}</strong></div>
      <p>{text}</p>
      {steps && (
        <ol>
          {steps.map((s) => <li key={s}>{s}</li>)}
        </ol>
      )}
      {kind === "covered" && (
        <p className="mtg-mic-help-small">
          If it still will not ask, allow the microphone yourself: {ALLOW_STEPS[dev].slice(0, 2).join(" ")} Then it never needs to ask again.
        </p>
      )}
      <div className="mtg-mic-help-buttons">
        <button type="button" className="btn primary" onClick={onRetry}>Try again</button>
        <button type="button" className="btn" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
