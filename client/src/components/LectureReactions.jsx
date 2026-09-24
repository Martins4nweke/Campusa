// Shared by LectureLive.jsx (lecturer) and LectureWatch.jsx (student) —
// a small emoji-reaction tray plus the floating overlay that shows
// incoming reactions over the video tile. Momentary and unpersisted
// (see server/src/ws/signaling.js's "lecture-reaction" case): each
// parent page owns a `reactions` array fed by that WS broadcast and
// expires each entry itself after REACTION_TTL_MS, same round-trip
// pattern LectureChat.jsx already uses for messages (no optimistic
// local echo — the sender's own reaction floats in only once the
// server's broadcast comes back, exactly like a chat message would).
export const REACTION_EMOJIS = ["👍", "❤️", "😂", "👏", "🎉", "😮"];
export const REACTION_TTL_MS = 2200;

// A row of one-tap emoji buttons — sits in .lecture-controls alongside
// the mic/camera/screen-share buttons.
export function ReactionPicker({ onSend, disabled }) {
  return (
    <div className="reaction-picker" role="group" aria-label="Send a reaction">
      {REACTION_EMOJIS.map((emoji) => (
        <button
          key={emoji}
          type="button"
          className="reaction-btn"
          disabled={disabled}
          onClick={() => onSend(emoji)}
          title={`React ${emoji}`}
        >
          {emoji}
        </button>
      ))}
    </div>
  );
}

// Floats each incoming reaction up from a random horizontal spot and
// fades it out — purely presentational, doesn't own the list's expiry
// itself (the parent removes each entry from `reactions` after
// REACTION_TTL_MS; this just renders whatever's currently in it).
// Meant to sit inside a `position: relative` container (the video tile).
export function ReactionOverlay({ reactions }) {
  if (reactions.length === 0) return null;
  return (
    <div className="reaction-overlay" aria-hidden="true">
      {reactions.map((r) => (
        <span key={r.id} className="reaction-float" style={{ left: `${r.x}%` }} title={r.name}>
          {r.emoji}
        </span>
      ))}
    </div>
  );
}
