import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { getStoredStaff, getToken } from "../lib/staffApi.js";
import { getStoredStudent, getStudentToken } from "../lib/studentApi.js";
import { meetingsApi } from "../lib/meetingsApi.js";
import { playChime } from "../lib/pushChime.js";
import { logoSrc } from "../lib/useInstitutionLogo.js";

// Meetings v2 stage A2 (2026-11-15): incoming calls. Runs on every page of Varsitor for a signed-in staff member or
// student. When someone rings them, a call screen with Accept / Decline appears for up to 30 seconds and the phone
// rings and vibrates; unanswered calls stay as a small "Missed call" note with Join. A page that is in a live lecture,
// an exam or another meeting tells the server the person is busy, and is never rung (no sound on an exam page).
// The server is asked every 15 seconds while the page is in front (every minute behind), and at once when a call
// notification arrives on this device.
const BUSY = [/^\/meet\//, /^\/lecture/, /^\/l\//, /^\/session\//, /^\/staff\/classroom\/(live|classic|meet)\//];
const FRONT_MS = 15000;
const BACK_MS = 60000;
const RINGING_MS = 4000;

const whoList = () => {
  const out = [];
  try {
    if (getStoredStaff() && getToken()) out.push("staff");
    if (getStoredStudent() && getStudentToken()) out.push("student");
  } catch {
    /* not signed in */
  }
  return out;
};
const meetingOnPage = (path) => (path.match(/^\/meet\/([^/?#]+)/) || [])[1]?.toUpperCase() || "";
function closeNotifications(code) {
  try {
    navigator.serviceWorker?.getRegistration?.().then((reg) => reg?.getNotifications?.({ tag: `ring-${code}` })).then((list) => (list || []).forEach((n) => n.close())).catch(() => {});
  } catch {
    /* nothing to close */
  }
}

export default function MeetingRingWatcher() {
  const location = useLocation();
  const navigate = useNavigate();
  const [rings, setRings] = useState([]); // [{ who, code, label, title, caller, logoPath, secondsLeft }]
  const [missed, setMissed] = useState([]);
  const [left, setLeft] = useState(0);
  const [answering, setAnswering] = useState(false);
  const pathRef = useRef(location.pathname);
  const toldBusy = useRef(new Set());
  const gone = useRef(new Map());
  const expiredKinds = useRef(new Map()); // kind -> the saved sign-in the server refused (expired); asked again after a new sign-in // calls that timed out or were answered on this page: not shown again
  const timer = useRef(null);
  const pollRef = useRef(null);
  pathRef.current = location.pathname;
  const busyHere = BUSY.some((rx) => rx.test(location.pathname));

  const poll = useCallback(async () => {
    clearTimeout(timer.current);
    const tokenOf = (w) => (w === "staff" ? getToken() : getStudentToken());
    const who = whoList().filter((w) => expiredKinds.current.get(w) !== tokenOf(w));
    let nextRings = [];
    let nextMissed = [];
    const path = pathRef.current;
    const busy = BUSY.some((rx) => rx.test(path));
    const here = meetingOnPage(path);
    for (const w of who) {
      try {
        const r = await meetingsApi.rings(w, busy);
        nextRings = nextRings.concat((r.rings || []).map((x) => ({ ...x, who: w })));
        nextMissed = nextMissed.concat((r.missed || []).map((x) => ({ ...x, who: w })));
      } catch (e) {
        if (e?.status === 401) expiredKinds.current.set(w, tokenOf(w)); // expired sign-in: stop asking until the person signs in again
        /* otherwise offline: try again later */
      }
    }
    const now = Date.now();
    for (const [k, t] of gone.current) if (now - t > 45000) gone.current.delete(k);
    nextRings = nextRings.filter((x) => x.code !== here && !gone.current.has(`${x.who}:${x.code}`)); // already on that meeting's page, or done here
    if (busy) {
      // Another lecture, exam or meeting is open here: answer "busy" for this person, once per call, and stay quiet.
      for (const x of nextRings) {
        const k = `${x.who}:${x.code}`;
        if (toldBusy.current.has(k)) continue;
        toldBusy.current.add(k);
        meetingsApi.answer(x.who, x.code, "busy").catch(() => {});
      }
      nextRings = [];
      nextMissed = [];
    }
    setRings(nextRings);
    setMissed(nextMissed.slice(0, 3));
    if (who.length) {
      const visible = typeof document === "undefined" || document.visibilityState === "visible";
      timer.current = setTimeout(() => pollRef.current?.(), nextRings.length ? RINGING_MS : visible ? FRONT_MS : BACK_MS);
    }
  }, []);
  pollRef.current = poll;

  // Start, and ask again when the page comes to the front or a call notification arrives.
  useEffect(() => {
    poll();
    const onVis = () => {
      if (document.visibilityState === "visible") poll();
    };
    const sw = typeof navigator !== "undefined" ? navigator.serviceWorker : null;
    const onMsg = (e) => {
      if (e?.data?.type === "varsitor-push" && e.data.ring) poll();
    };
    document.addEventListener("visibilitychange", onVis);
    sw?.addEventListener?.("message", onMsg);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onVis);
      sw?.removeEventListener?.("message", onMsg);
    };
  }, [poll]);
  // A new page (for example after signing in, or opening a lecture) is checked at once.
  useEffect(() => {
    poll();
  }, [location.pathname, poll]);

  const current = rings[0] || null;

  // Opened from a call notification: ?ring=CODE (and &answer=accept from its Accept button).
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const code = (q.get("ring") || "").toUpperCase();
    if (!code) return;
    const who = location.pathname.startsWith("/student") ? "student" : "staff";
    q.delete("ring");
    const accept = q.get("answer") === "accept";
    q.delete("answer");
    navigate({ pathname: location.pathname, search: q.toString() ? `?${q}` : "" }, { replace: true });
    if (accept) {
      closeNotifications(code);
      meetingsApi.answer(who, code, "accept").then(() => navigate(`/meet/${code}`)).catch(() => poll());
    } else poll();
  }, [location.search]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ring and vibrate while the call screen is up, and count down.
  useEffect(() => {
    if (!current) return undefined;
    setLeft(current.secondsLeft || 30);
    const ring = () => {
      try {
        playChime({ alarm: true });
      } catch {
        /* no sound allowed yet */
      }
      try {
        navigator.vibrate?.([400, 200, 400]);
      } catch {
        /* no vibration */
      }
    };
    ring();
    const sound = setInterval(ring, 3000);
    const tick = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => {
      clearInterval(sound);
      clearInterval(tick);
      try {
        navigator.vibrate?.(0);
      } catch {
        /* nothing */
      }
    };
  }, [current?.code, current?.who]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (current && left === 0) {
      gone.current.set(`${current.who}:${current.code}`, Date.now());
      setRings((r) => r.slice(1));
      poll();
    }
  }, [left]); // eslint-disable-line react-hooks/exhaustive-deps

  async function answer(x, how) {
    setAnswering(true);
    gone.current.set(`${x.who}:${x.code}`, Date.now());
    closeNotifications(x.code);
    try {
      await meetingsApi.answer(x.who, x.code, how);
      setRings((r) => r.filter((y) => y.code !== x.code));
      if (how === "accept") navigate(`/meet/${x.code}`);
    } catch (e) {
      setRings((r) => r.filter((y) => y.code !== x.code));
      if (how === "accept") window.alert(e.message);
    } finally {
      setAnswering(false);
      poll();
    }
  }
  async function dismiss(x, join) {
    setMissed((m) => m.filter((y) => y.code !== x.code));
    try {
      await meetingsApi.answer(x.who, x.code, join ? "accept" : "seen");
    } catch {
      /* the note goes away by itself after a day */
    }
    if (join) navigate(`/meet/${x.code}`);
  }

  if (busyHere) return null;
  return (
    <>
      {current && (
        <div role="alertdialog" aria-live="assertive" aria-label={`${current.caller} is calling`} style={{ position: "fixed", inset: 0, zIndex: 10000, background: "rgba(15,23,32,.72)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div style={{ background: "#fff", borderRadius: 18, padding: "24px 22px", width: "100%", maxWidth: 360, textAlign: "center", boxShadow: "0 18px 50px rgba(0,0,0,.35)" }}>
            {current.logoPath && <img src={logoSrc(current.logoPath)} alt="" style={{ height: 56, maxWidth: 160, objectFit: "contain", marginBottom: 8 }} />}
            <div style={{ fontSize: 13, letterSpacing: ".04em", textTransform: "uppercase", color: "#4b5563" }}>{current.label}</div>
            <div style={{ fontSize: 22, fontWeight: 700, margin: "10px 0 4px" }}>{current.caller}</div>
            <div style={{ fontSize: 15, color: "#374151" }}>is calling you{current.title ? `: ${current.title}` : ""}</div>
            <div style={{ fontSize: 13, color: "#6b7280", margin: "8px 0 18px" }}>Audio call &middot; {left}s</div>
            <div style={{ display: "flex", gap: 12, justifyContent: "center" }}>
              <button type="button" disabled={answering} onClick={() => answer(current, "decline")} style={{ flex: 1, padding: "14px 0", borderRadius: 999, border: 0, background: "#dc2626", color: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer" }}>Decline</button>
              <button type="button" disabled={answering} onClick={() => answer(current, "accept")} style={{ flex: 1, padding: "14px 0", borderRadius: 999, border: 0, background: "#16a34a", color: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer" }}>Accept</button>
            </div>
            {rings.length > 1 && <div style={{ fontSize: 12, color: "#6b7280", marginTop: 10 }}>{rings.length - 1} more calling</div>}
          </div>
        </div>
      )}
      {!current && missed.length > 0 && (
        <div style={{ position: "fixed", left: 12, bottom: 12, zIndex: 9000, display: "flex", flexDirection: "column", gap: 8, maxWidth: 340 }}>
          {missed.map((x) => (
            <div key={`${x.who}:${x.code}`} role="status" style={{ background: "#fff", border: "1px solid #e5e7eb", borderLeft: "4px solid #dc2626", borderRadius: 10, padding: "10px 12px", boxShadow: "0 6px 18px rgba(0,0,0,.15)", fontSize: 14 }}>
              <strong>Missed call</strong> from {x.caller}
              <div style={{ fontSize: 12, color: "#6b7280", margin: "2px 0 8px" }}>
                {x.label}{x.title ? ` · ${x.title}` : ""}{x.why ? ` · ${x.why}` : ""} · {new Date(x.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                {x.live && <button type="button" className="btn primary" onClick={() => dismiss(x, true)}>Join</button>}
                <button type="button" className="btn" onClick={() => dismiss(x, false)}>Dismiss</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
