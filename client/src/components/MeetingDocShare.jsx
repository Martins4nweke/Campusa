// Document share in meetings (2026-11-17). Anyone in the meeting shares a PDF, Word file, PowerPoint, pictures or a
// text file. Each device downloads the file once and draws it itself (sharp at any size, zoom is each person's own);
// only the page, the scroll position and the red pointer travel, as tiny data messages (topic "doc"). No LiveKit
// screen-share video is used.
//
// Messages: { t: "share", id, name, page, scroll }  from the presenter (again every 10 s and when someone joins)
//           { t: "stop", by }                          the presenter stops, or the host / a co-host stops "by"'s share
//           { t: "ptr", x, y } / { t: "ptr", off: 1 }  the presenter's pointer, as fractions of the document area
import { useCallback, useEffect, useRef, useState } from "react";
import { RoomEvent } from "livekit-client";
import { DocumentView } from "./MedVRDocument.jsx";
import { meetingDocsApi, setMeetingDocKey, isPowerPoint, powerPointToSlides } from "../lib/meetingDocs.js";
import "./MeetingDocShare.css";

const TOPIC = "doc";
const ACCEPT = ".pdf,.docx,.pptx,.txt,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp";

export function useMeetingDocs({ room, code, roomToken, canControl }) {
  const [share, setShare] = useState(null); // { by, who, id, name, page, scroll }
  const [browsing, setBrowsing] = useState(false);
  const [own, setOwn] = useState(null); // my own page while browsing
  const [pointerOn, setPointerOn] = useState(false);
  const [ptr, setPtr] = useState(null); // { x, y, at } shown to viewers
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [full, setFull] = useState(false);
  const fileRef = useRef(null);
  const stageRef = useRef(null);
  const shareRef = useRef(null);
  shareRef.current = share;
  const me = room?.localParticipant;
  const mine = !!share && !!me && share.by === me.identity;

  useEffect(() => setMeetingDocKey(roomToken), [roomToken]);

  const send = useCallback(
    (msg, reliable = true) => {
      try {
        room?.localParticipant?.publishData(new TextEncoder().encode(JSON.stringify(msg)), { reliable, topic: TOPIC });
      } catch {
        /* a weak connection: the next message (or the 10 s repeat) puts it right */
      }
    },
    [room]
  );
  const shareMsg = (s) => ({ t: "share", id: s.id, name: s.name, page: s.page || 1, scroll: s.scroll || 0 });

  // Receiving.
  useEffect(() => {
    if (!room) return undefined;
    const onData = (payload, participant, _kind, topic) => {
      if (topic !== TOPIC || !participant) return;
      let m;
      try {
        m = JSON.parse(new TextDecoder().decode(payload));
      } catch {
        return;
      }
      if (m.t === "share" && m.id) {
        const cur = shareRef.current;
        if (!cur || cur.id !== m.id || cur.by !== participant.identity) {
          setBrowsing(false);
          setPtr(null);
        }
        if (cur?.by === room.localParticipant.identity && cur.id !== m.id) setPointerOn(false); // someone took over from me
        const next = { by: participant.identity, who: participant.name || "Someone", id: String(m.id), name: String(m.name || "Document"), page: Number(m.page) || 1, scroll: Number(m.scroll) || 0 };
        shareRef.current = next;
        setShare(next);
      } else if (m.t === "stop") {
        const by = m.by || participant.identity;
        if (shareRef.current?.by === by) {
          setShare(null);
          setBrowsing(false);
          setPtr(null);
          setPointerOn(false);
          if (by === room.localParticipant.identity && participant.identity !== by) setErr(`${participant.name || "The host"} stopped your share.`);
        }
      } else if (m.t === "ptr" && shareRef.current?.by === participant.identity) {
        setPtr(m.off ? null : { x: Number(m.x), y: Number(m.y), at: Date.now() });
      }
    };
    const onLeft = (p) => {
      if (shareRef.current?.by === p.identity) {
        setShare(null);
        setBrowsing(false);
        setPtr(null);
      }
    };
    room.on(RoomEvent.DataReceived, onData);
    room.on(RoomEvent.ParticipantDisconnected, onLeft);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
      room.off(RoomEvent.ParticipantDisconnected, onLeft);
    };
  }, [room]);

  // The presenter repeats where they are, so people who join late (or missed a message) catch up.
  useEffect(() => {
    if (!room || !mine) return undefined;
    const again = () => shareRef.current && send(shareMsg(shareRef.current));
    const t = setInterval(again, 10000);
    room.on(RoomEvent.ParticipantConnected, again);
    return () => {
      clearInterval(t);
      room.off(RoomEvent.ParticipantConnected, again);
    };
  }, [room, mine, send]);

  // The pointer fades after 3 s without moving.
  useEffect(() => {
    if (!ptr) return undefined;
    const t = setTimeout(() => setPtr((p) => (p && Date.now() - p.at >= 2900 ? null : p)), 3000);
    return () => clearTimeout(t);
  }, [ptr]);

  // Page turns and scrolling: sent at most about 6 times a second, the last position always sent.
  const pending = useRef(null);
  const timer = useRef(null);
  const sendSoon = useCallback(
    (s) => {
      pending.current = s;
      if (timer.current) return;
      timer.current = setTimeout(() => {
        timer.current = null;
        if (pending.current) send(shareMsg(pending.current));
      }, 160);
    },
    [send]
  );
  const onChange = useCallback(
    (next) => {
      if (mine) {
        const s = { ...shareRef.current, page: next.page || 1, scroll: next.scroll || 0 };
        setShare(s);
        sendSoon(s);
      } else if (browsing) setOwn({ ...next });
    },
    [mine, browsing, sendSoon]
  );

  async function pick(files) {
    setErr("");
    const list = Array.from(files || []);
    if (!list.length) return;
    const cur = shareRef.current;
    if (cur && !mine && !window.confirm(`${cur.who} is sharing "${cur.name}". Share yours instead?`)) return;
    try {
      let doc;
      if (list.length === 1 && isPowerPoint(list[0])) {
        setBusy("Preparing slides...");
        const slides = await powerPointToSlides(list[0], (i, n) => setBusy(`Preparing slide ${i} of ${n}...`));
        setBusy("Uploading slides...");
        doc = (await meetingDocsApi.upload(code, slides, { slides: true, name: list[0].name })).document;
      } else {
        setBusy("Uploading...");
        doc = (await meetingDocsApi.upload(code, list, { name: list.length > 1 ? list[0].name.replace(/[-_ ]*\d+\.\w+$/, "") : "" })).document;
      }
      const s = { by: room.localParticipant.identity, who: room.localParticipant.name || "You", id: doc.id, name: doc.name, page: 1, scroll: 0, slides: doc.slides };
      setShare(s);
      setBrowsing(false);
      setPtr(null);
      send(shareMsg(s));
      if (doc.slides) setErr("Slides are shown as pictures. For an exact copy of a PowerPoint, save it as PDF and share the PDF.");
    } catch (e) {
      setErr(e.message || "Could not share this file.");
    } finally {
      setBusy("");
    }
  }

  function stop() {
    const cur = shareRef.current;
    if (!cur) return;
    if (!mine && !window.confirm(`Stop ${cur.who}'s share for everyone?`)) return;
    send({ t: "stop", by: cur.by });
    if (mine) meetingDocsApi.remove(code, cur.id).catch(() => {});
    setShare(null);
    setBrowsing(false);
    setPointerOn(false);
    setPtr(null);
  }

  const lastPtr = useRef(0);
  function movePointer(e) {
    const box = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width;
    const y = (e.clientY - box.top) / box.height;
    setPtr({ x, y, at: Date.now() });
    if (Date.now() - lastPtr.current < 80) return;
    lastPtr.current = Date.now();
    send({ t: "ptr", x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 }, false);
  }
  function togglePointer() {
    if (pointerOn) {
      send({ t: "ptr", off: 1 });
      setPtr(null);
    }
    setPointerOn(!pointerOn);
  }

  // Full screen for this device only (Esc or the button to come back).
  function toggleFull() {
    const el = stageRef.current;
    if (!document.fullscreenElement && el?.requestFullscreen) el.requestFullscreen().catch(() => setFull((f) => !f));
    else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else setFull((f) => !f);
  }
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  const docState = share ? (browsing && own ? own : { id: share.id, page: share.page, scroll: share.scroll }) : null;
  const showPtr = ptr && (mine || !browsing);

  const stage = (
    <>
      {(err || busy) && !share && <div className={"mdoc-note" + (busy ? " busy" : "")}>{busy || err}{!busy && <button type="button" onClick={() => setErr("")} aria-label="Close">×</button>}</div>}
      {share && (
        <section className={"mtg-card mdoc" + (full ? " full" : "")} aria-label="Shared document" ref={stageRef}>
          <div className="mdoc-bar">
            <div className="mdoc-title">
              <span aria-hidden="true">&#x1F4C4;</span> <b>{share.name}</b>
              <span className="mdoc-who">{mine ? "You are sharing" : `shared by ${share.who}`}{!mine && browsing ? " · you are browsing" : ""}</span>
            </div>
            <div className="mdoc-actions">
              {mine && (
                <button type="button" className={"btn" + (pointerOn ? " primary" : "")} onClick={togglePointer} title="Show a red dot where you point. Turn it off to scroll.">
                  &#x1F534; Pointer
                </button>
              )}
              {!mine && !browsing && (
                <button type="button" className="btn" onClick={() => { setOwn({ id: share.id, page: share.page, scroll: share.scroll }); setBrowsing(true); }}>
                  Browse on my own
                </button>
              )}
              {!mine && browsing && (
                <button type="button" className="btn primary" onClick={() => setBrowsing(false)}>
                  Back to {share.who}
                </button>
              )}
              <button type="button" className="btn" onClick={toggleFull} title={full ? "Leave full screen" : "Full screen on this device"}>
                {full ? "Exit full screen" : "⛶"}
              </button>
              {(mine || canControl) && (
                <button type="button" className="btn danger" onClick={stop}>
                  {mine ? "Stop sharing" : "Stop share"}
                </button>
              )}
            </div>
          </div>
          {(err || busy) && <div className={"mdoc-note inside" + (busy ? " busy" : "")}>{busy || err}{!busy && <button type="button" onClick={() => setErr("")} aria-label="Close">×</button>}</div>}
          <div className="mdoc-stage">
            <DocumentView docState={docState} attendanceId={`meeting:${code}`} isLecturer={mine || browsing} onChange={onChange} />
            {mine && pointerOn && <div className="mdoc-ptr-pad" onPointerMove={movePointer} onPointerDown={movePointer} />}
            {showPtr && <span className="mdoc-ptr" style={{ left: `${ptr.x * 100}%`, top: `${ptr.y * 100}%` }} aria-hidden="true" />}
          </div>
        </section>
      )}
    </>
  );

  const button = (
    <>
      <button type="button" className={"btn" + (mine ? " primary" : "")} onClick={() => fileRef.current?.click()} disabled={!!busy} title="Share a PDF, Word, PowerPoint, pictures or a text file with everyone">
        <span aria-hidden="true">&#x1F4C4; </span>
        <span className="long">{busy ? "Sharing..." : "Share a document"}</span>
        <span className="short">{busy ? "..." : "Share"}</span>
      </button>
      <input
        ref={fileRef}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          pick(e.target.files);
          e.target.value = "";
        }}
      />
    </>
  );

  return { stage, button };
}
