import { ConnectionQuality } from "livekit-client";
import { useConnectionQualityIndicator } from "@livekit/components-react";

// Line icons for the meeting room (tidy layout, 2026-11-15). Drawn here (no icon library), in the colours of the
// approved drawing: green = good / speaking, amber = weak / hand raised, red = poor, grey = muted or not known.
export const MTG_COLORS = { good: "#3B6D11", weak: "#BA7517", poor: "#A32D2D", muted: "#5F5E5A", unknown: "#B4B2A9", accent: "#185FA5" };

const PATHS = {
  mic: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 10a7 7 0 0 0 14 0M12 17v4M8 21h8" />
    </>
  ),
  micOff: (
    <>
      <path d="M15 9.3V6a3 3 0 0 0-5.7-1.3M9 9v2a3 3 0 0 0 4.9 2.3M5 10a7 7 0 0 0 11.3 5.5M19 10a7 7 0 0 1-.6 2.8M12 17v4M8 21h8" />
      <path d="M3 3l18 18" />
    </>
  ),
  hand: <path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12M11 11.5v-8a1.5 1.5 0 0 1 3 0V12M14 5.5a1.5 1.5 0 0 1 3 0V12M17 7.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-2a6 6 0 0 1-5.2-3l-2.3-4a1.6 1.6 0 0 1 2.7-1.7L8 13" />,
  dots: (
    <>
      <circle cx="12" cy="5" r="1.2" />
      <circle cx="12" cy="12" r="1.2" />
      <circle cx="12" cy="19" r="1.2" />
    </>
  ),
  chevron: <path d="M6 9l6 6 6-6" />,
  send: <path d="M10 14L21 3M21 3l-6.5 18a.55.55 0 0 1-1 0L10 14l-7-3.5a.55.55 0 0 1 0-1L21 3" />,
  play: <path d="M7 4v16l13-8z" />,
  users: (
    <>
      <circle cx="9" cy="7" r="4" />
      <path d="M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M16 3.1a4 4 0 0 1 0 7.8M21 21v-2a4 4 0 0 0-3-3.9" />
    </>
  ),
  message: <path d="M8 9h8M8 13h6M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-5l-5 3v-3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z" />,
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M10.3 4.3a1.7 1.7 0 0 1 3.4 0 1.7 1.7 0 0 0 2.6 1.1 1.7 1.7 0 0 1 2.4 2.4 1.7 1.7 0 0 0 1 2.5 1.7 1.7 0 0 1 0 3.4 1.7 1.7 0 0 0-1 2.6 1.7 1.7 0 0 1-2.4 2.4 1.7 1.7 0 0 0-2.6 1 1.7 1.7 0 0 1-3.4 0 1.7 1.7 0 0 0-2.5-1 1.7 1.7 0 0 1-2.4-2.4 1.7 1.7 0 0 0-1.1-2.6 1.7 1.7 0 0 1 0-3.4 1.7 1.7 0 0 0 1.1-2.5 1.7 1.7 0 0 1 2.4-2.4 1.7 1.7 0 0 0 2.5-1.1" />
    </>
  ),
  shield: <path d="M12 3a12 12 0 0 0 8.5 3A12 12 0 0 1 12 21 12 12 0 0 1 3.5 6 12 12 0 0 0 12 3" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 3" />
    </>
  ),
  alert: <path d="M12 9v4M12 17h.01M10.4 3.9L2.6 17.5A1.8 1.8 0 0 0 4.2 20h15.6a1.8 1.8 0 0 0 1.6-2.5L13.6 3.9a1.8 1.8 0 0 0-3.2 0z" />,
  // Meetings page (compact layout, 2026-11-15)
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </>
  ),
  calendar: (
    <>
      <rect x="4" y="5" width="16" height="16" rx="2" />
      <path d="M16 3v4M8 3v4M4 11h16" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="M10.8 12.2L19 4M16 7l2 2M18 5l2 2" />
    </>
  ),
  phone: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />,
  check: <path d="M5 12l5 5L20 7" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8h.01M11 12h1v4h1" />
    </>
  ),
};

export function Icon({ name, size = 18, color = "currentColor", label, style }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : "true"} style={{ flex: "none", verticalAlign: "-3px", ...style }}>
      {label && <title>{label}</title>}
      {PATHS[name]}
    </svg>
  );
}

// Signal bars for one person: four green bars = good, two amber = weak, one red = lost, grey = not measured yet.
// weak: the room's own measurement (loss and delay) says this device's connection is weak right now. LiveKit's score
// can stay "excellent" through a real drop (field test, 15 Nov), so for yourself the bars also follow the measurement.
export function SignalBars({ p, size = 18, weak = false }) {
  const { quality } = useConnectionQualityIndicator({ participant: p });
  let kind = quality === ConnectionQuality.Excellent || quality === ConnectionQuality.Good ? "good" : quality === ConnectionQuality.Poor ? "weak" : quality === ConnectionQuality.Lost ? "poor" : "unknown";
  if (weak && (kind === "good" || kind === "unknown")) kind = "weak";
  const lit = { good: 4, weak: 2, poor: 1, unknown: 0 }[kind];
  const color = MTG_COLORS[kind];
  const label = { good: "Good connection", weak: "Weak connection", poor: "Connection lost", unknown: "Connection not measured yet" }[kind];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={label} style={{ flex: "none" }}>
      <title>{label}</title>
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={3 + i * 5} y={18 - (i + 1) * 3.5} width="3.4" height={(i + 1) * 3.5 + 2} rx="1" fill={i < lit ? color : "#D3D1C7"} />
      ))}
    </svg>
  );
}

// Initials in a soft circle; the colour is chosen from the person's id so it stays the same for them.
const AVATAR = [
  ["#EAF3DE", "#3B6D11"],
  ["#E6F1FB", "#185FA5"],
  ["#FAEEDA", "#854F0B"],
  ["#EEEDFE", "#534AB7"],
];
export function avatarColors(id = "") {
  let h = 0;
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AVATAR[h % AVATAR.length];
}
