// "My room": one permanent meeting link a host keeps and reuses (a weekly class, a rehearsal, a regular meeting).
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { meetingsApi } from "../lib/meetingsApi.js";
import { getActiveDept } from "../lib/departmentBrand.js";

export default function MyRoom({ staffId, branded }) {
  const navigate = useNavigate();
  const [room, setRoom] = useState(undefined); // undefined = loading, null = none yet
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const load = useCallback(() => {
    meetingsApi
      .room()
      .then((r) => setRoom(r.room))
      .catch(() => setRoom(null));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const link = room ? `${window.location.origin}/meet/${room.code.toLowerCase()}` : "";

  async function run(fn, done) {
    setBusy(true);
    setError("");
    setNote("");
    try {
      const r = await fn();
      if (r && r.room !== undefined) setRoom(r.room);
      if (done) setNote(done);
      return r;
    } catch (e) {
      setError(e.message);
      return null;
    } finally {
      setBusy(false);
    }
  }
  const create = () =>
    run(() => meetingsApi.saveRoom({ name: name.trim(), title: branded ? "Meeting" : "Staff meeting", departmentId: getActiveDept(staffId) || undefined }), "Your room is ready. Share the link once and keep using it.").then(() => setName(""));
  const rename = () => run(() => meetingsApi.saveRoom({ name: name.trim() }), "The name of your room was changed. Share the new link.").then(() => setName(""));
  async function start() {
    const r = await run(() => meetingsApi.startRoom());
    if (r && r.room) navigate(`/meet/${r.room.code}`);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setNote("Link copied.");
    } catch {
      setNote(`Copy this link: ${link}`);
    }
  }

  if (room === undefined) return null;
  return (
    <section className="mtg-card">
      <h2>&#x1F511; My room</h2>
      <p className="mtg-sub">One link that never changes, for a weekly class, a rehearsal or a regular meeting. It opens when you start it and waits for you the rest of the time.</p>
      {error && <div className="error-box">{error}</div>}
      {room && (
        <>
          <div className="mtg-opts">
            <input className="mtg-input" readOnly value={link} aria-label="My room link" onFocus={(e) => e.target.select()} />
            <button className="btn" onClick={copy}>Copy link</button>
          </div>
          <p className="mtg-sub">{room.live ? "Your room is open now." : "Your room is closed. People who open the link will wait until you start it."}</p>
          <button className="btn primary" disabled={busy} onClick={room.live ? () => navigate(`/meet/${room.code}`) : start}>
            {room.live ? "Go to my room" : "Start my room"}
          </button>
        </>
      )}
      <div className="mtg-opts" style={{ marginTop: 12 }}>
        <input className="mtg-input" value={name} onChange={(e) => setName(e.target.value)} placeholder={room ? "Change the name of your link (optional)" : "Choose a short name (optional), for example martins"} maxLength={12} aria-label="Room name" />
        <button className="btn" disabled={busy || (room && (room.live || !name.trim()))} onClick={room ? rename : create}>{room ? "Save name" : "Create my room"}</button>
      </div>
      <p className="mtg-sub">Optional. Use 4 to 12 letters or numbers. If you leave it empty, Varsitor gives your room a random code.{room && room.live ? " You can change the name when your room is closed." : ""}</p>
      {note && <p className="mtg-sub" role="status">{note}</p>}
    </section>
  );
}