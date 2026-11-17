import { importOrStale } from "../lib/staleBuild.js";
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { RoomEvent } from "livekit-client";
import { VideoTrack, useRoomContext, useTracks } from "@livekit/components-react";
import { Track } from "livekit-client";
import { fromLecturerOnly, participantRole, publishSafe } from "../medvr/core/transports/livekit";
import { cleanSpot } from "../lib/docPointer.js";

// Lecture documents (PDF, Word, pictures, pasted notes) belong to the lecture, not to the 3D lab:
// the lecturer picks one, and it stays chosen while 3D views change. With the 3D lab open it sits on
// the left of the model; with the lab closed it fills the lecture area (like the whiteboard).
// Students get the lecturer's choice and scroll position over their own data topic.

export const DOC_TOPIC = "lecture-doc";
const DOC_WANT_TOPIC = "lecture-doc-want";

const DocumentStage = lazy(() => importOrStale(() => import("./MedVRDocument.jsx")).then((m) => ({ default: m.DocumentStage })));

export function cleanDoc(d) {
  if (!d || typeof d.id !== "string" || !d.id || d.id.length > 64) return null;
  return {
    id: d.id,
    page: Math.max(1, Math.min(2000, Math.round(Number(d.page) || 1))),
    scroll: Math.max(0, Math.min(1, Number(d.scroll) || 0)),
  };
}

// Lecturer: sends the chosen document and whether it fills the screen (again for anyone who joins late).
export function LecturerDocSync({ doc, full, withBoard = false, split: liveSplit = 50 }) {
  const room = useRoomContext();
  // While the divider is dragged, send the width a few times a second, not on every pixel.
  const [split, setSplit] = useState(liveSplit);
  useEffect(() => {
    const t = setTimeout(() => setSplit(liveSplit), 150);
    return () => clearTimeout(t);
  }, [liveSplit]);
  const msg = useRef(null);
  msg.current = JSON.stringify({ doc: cleanDoc(doc), full: !!full, withBoard: !!withBoard, split: Math.round(split) });
  useEffect(() => {
    const send = () => publishSafe(room, new TextEncoder().encode(msg.current), DOC_TOPIC); // waits for the connection
    send();
    // A student who has just joined asks for the document ("want"); answer at once.
    const onData = (_payload, participant, _kind, topic) => {
      if (topic === DOC_WANT_TOPIC && participant) send();
    };
    const soon = () => setTimeout(send, 1500); // a moment after someone joins, when they can receive
    room.on(RoomEvent.DataReceived, onData);
    room.on(RoomEvent.Connected, send);
    room.on(RoomEvent.ParticipantConnected, soon);
    room.on(RoomEvent.Reconnected, send);
    const beat = setInterval(send, 15000); // anyone who missed it (reconnected phone) catches up
    return () => {
      room.off(RoomEvent.DataReceived, onData);
      room.off(RoomEvent.Connected, send);
      room.off(RoomEvent.ParticipantConnected, soon);
      room.off(RoomEvent.Reconnected, send);
      clearInterval(beat);
    };
  }, [room, doc?.id, doc?.page, doc?.scroll, full, withBoard, split]);
  return null;
}

// Student: listens for the lecturer's document.
export function StudentDocSync({ onChange }) {
  const room = useRoomContext();
  useEffect(() => {
    const onData = (payload, participant, _kind, topic) => {
      if (topic !== DOC_TOPIC || !fromLecturerOnly(participant)) return;
      try {
        const m = JSON.parse(new TextDecoder().decode(payload));
        onChange({ doc: cleanDoc(m.doc), full: m.full === true, withBoard: m.withBoard === true, split: Math.min(78, Math.max(30, Math.round(Number(m.split) || 50))) });
      } catch {
        // ignore a damaged packet
      }
    };
    room.on(RoomEvent.DataReceived, onData);
    // Ask the lecturer for the current document as soon as connected (and after a reconnection).
    const want = () => publishSafe(room, new TextEncoder().encode("{}"), DOC_WANT_TOPIC);
    want();
    room.on(RoomEvent.Connected, want);
    room.on(RoomEvent.Reconnected, want);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
      room.off(RoomEvent.Connected, want);
      room.off(RoomEvent.Reconnected, want);
    };
  }, [room, onChange]);
  return null;
}

// The lecturer's red pointer on the document (2026-11-17), tied to the page so it lands on the same word on every
// screen (lib/docPointer.js). Lecturer: the Pointer button (or the P key); students: the dot. Topic "lecture-ptr",
// sent "lossy" (a lost one is replaced by the next a moment later), except "off".
const PTR_TOPIC = "lecture-ptr";
function useLecturePointer(isLecturer, hasDoc) {
  const room = useRoomContext();
  const [on, setOn] = useState(false);
  const [spot, setSpot] = useState(null);
  useEffect(() => {
    if (isLecturer) return undefined;
    const onData = (payload, participant, _kind, topic) => {
      if (topic !== PTR_TOPIC || !fromLecturerOnly(participant)) return;
      try {
        const s = cleanSpot(JSON.parse(new TextDecoder().decode(payload)));
        setSpot(s ? { ...s, at: Date.now() } : null);
      } catch {
        /* a damaged packet */
      }
    };
    room.on(RoomEvent.DataReceived, onData);
    return () => room.off(RoomEvent.DataReceived, onData);
  }, [room, isLecturer]);
  useEffect(() => {
    if (!isLecturer || !hasDoc) return undefined;
    const key = (e) => {
      const t = e.target;
      if (e.altKey || e.ctrlKey || e.metaKey || (e.key !== "p" && e.key !== "P")) return;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      setOn((x) => !x);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [isLecturer, hasDoc]);
  const onSpot = useCallback(
    (s) => {
      if (room.state !== "connected") return;
      const bytes = new TextEncoder().encode(JSON.stringify(s || { off: 1 }));
      Promise.resolve(room.localParticipant.publishData(bytes, { reliable: !s, topic: PTR_TOPIC })).catch(() => {});
    },
    [room]
  );
  const button =
    isLecturer && hasDoc ? (
      <button type="button" className={"btn" + (on ? " primary" : "")} style={{ fontSize: 13, padding: "4px 10px" }} onClick={() => setOn((x) => !x)} title="Show students a red dot where your mouse is (key P). Scrolling and the arrow keys still work.">
        &#x1F534; {on ? "Pointer on" : "Pointer"}
      </button>
    ) : null;
  return { pointer: { on: isLecturer && on, spot, onSpot }, button };
}

// The document filling the lecture area (lab closed). Same place as the whiteboard.
// half: "left" when the whiteboard sits beside it on the right.
export function DocFullScreen({ half, split = 50, ...props }) {
  const pt = useLecturePointer(!!props.isLecturer, !!props.docState?.id);
  const place = half === "left" ? { top: 8, left: 8, right: `calc(${100 - split}% + 4px)`, borderRadius: 12, overflow: "hidden", border: "1px solid var(--border)" } : { top: 0, left: 0, right: 0 };
  return (
    <div style={{ position: "absolute", ...place, bottom: 76, zIndex: 4, display: "flex", flexDirection: "column", background: "#3a3f47" }}>
      <Suspense fallback={<div style={{ color: "#fff", padding: 16 }}>Opening the document...</div>}>
        <DocumentStage {...props} pointer={pt.pointer} tools={pt.button} />
      </Suspense>
    </div>
  );
}

// Student: the lecturer's whiteboard (shared as a screen) on the right, beside the document.
export function StudentBoardBeside({ split = 50 }) {
  const shares = useTracks([Track.Source.ScreenShare]);
  const share = shares.find((r) => r.publication && participantRole(r.participant) === "lecturer");
  return (
    <div style={{ position: "absolute", top: 8, left: `calc(${split}% + 4px)`, right: 8, bottom: 76, zIndex: 4, borderRadius: 12, overflow: "hidden", border: "1px solid var(--border)", background: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>
      {share ? (
        <VideoTrack trackRef={share} style={{ width: "100%", height: "100%", objectFit: "contain", background: "#fff" }} />
      ) : (
        <span style={{ color: "#555", fontSize: 14 }}>Whiteboard starting...</span>
      )}
    </div>
  );
}
