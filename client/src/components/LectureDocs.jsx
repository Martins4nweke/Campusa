import { Suspense, lazy, useEffect, useRef } from "react";
import { RoomEvent } from "livekit-client";
import { useRoomContext } from "@livekit/components-react";
import { fromLecturerOnly } from "../medvr/core/transports/livekit";

// Lecture documents (PDF, Word, pictures, pasted notes) belong to the lecture, not to the 3D lab:
// the lecturer picks one, and it stays chosen while 3D views change. With the 3D lab open it sits on
// the left of the model; with the lab closed it fills the lecture area (like the whiteboard).
// Students get the lecturer's choice and scroll position over their own data topic.

export const DOC_TOPIC = "lecture-doc";

const DocumentStage = lazy(() => import("./MedVRDocument.jsx").then((m) => ({ default: m.DocumentStage })));

export function cleanDoc(d) {
  if (!d || typeof d.id !== "string" || !d.id || d.id.length > 64) return null;
  return {
    id: d.id,
    page: Math.max(1, Math.min(2000, Math.round(Number(d.page) || 1))),
    scroll: Math.max(0, Math.min(1, Number(d.scroll) || 0)),
  };
}

// Lecturer: sends the chosen document and whether it fills the screen (again for anyone who joins late).
export function LecturerDocSync({ doc, full }) {
  const room = useRoomContext();
  const msg = useRef(null);
  msg.current = JSON.stringify({ doc: cleanDoc(doc), full: !!full });
  useEffect(() => {
    const send = () =>
      Promise.resolve(room.localParticipant.publishData(new TextEncoder().encode(msg.current), { reliable: true, topic: DOC_TOPIC })).catch(() => {});
    send();
    room.on(RoomEvent.ParticipantConnected, send);
    room.on(RoomEvent.Reconnected, send);
    const beat = setInterval(send, 15000); // anyone who missed it (reconnected phone) catches up
    return () => {
      room.off(RoomEvent.ParticipantConnected, send);
      room.off(RoomEvent.Reconnected, send);
      clearInterval(beat);
    };
  }, [room, doc?.id, doc?.page, doc?.scroll, full]);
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
        onChange({ doc: cleanDoc(m.doc), full: m.full === true });
      } catch {
        // ignore a damaged packet
      }
    };
    room.on(RoomEvent.DataReceived, onData);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
    };
  }, [room, onChange]);
  return null;
}

// The document filling the lecture area (lab closed). Same place as the whiteboard.
export function DocFullScreen(props) {
  return (
    <div style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 76, zIndex: 4, display: "flex", flexDirection: "column", background: "#3a3f47" }}>
      <Suspense fallback={<div style={{ color: "#fff", padding: 16 }}>Opening the document...</div>}>
        <DocumentStage {...props} />
      </Suspense>
    </div>
  );
}
