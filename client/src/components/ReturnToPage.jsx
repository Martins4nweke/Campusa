import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { rememberPage, takeRejoin, clearRejoin, isRoomPath } from "../lib/lastPage.js";

// Notes each page you open (so the app can come back to it after the phone closes it), and after such a restart
// from inside a meeting or live lecture, offers a Rejoin button instead of rejoining by itself (2026-11-17).
export default function ReturnToPage() {
  const loc = useLocation();
  const navigate = useNavigate();
  const [rejoin, setRejoin] = useState(null);

  useEffect(() => {
    rememberPage(loc.pathname, loc.search);
    if (isRoomPath(loc.pathname)) {
      clearRejoin();
      setRejoin(null);
    } else {
      setRejoin(takeRejoin());
    }
  }, [loc.pathname, loc.search]);

  if (!rejoin) return null;
  return (
    <div role="status" style={{ position: "fixed", left: 12, right: 12, bottom: 14, zIndex: 900, margin: "0 auto", maxWidth: 460, background: "#1a365d", color: "#fff", borderRadius: 12, padding: "10px 12px", display: "flex", alignItems: "center", gap: 10, boxShadow: "0 6px 20px rgba(0,0,0,0.25)", fontSize: 14 }}>
      <span style={{ flex: 1 }}>You were in {rejoin.label} when the app closed.</span>
      <button type="button" className="btn" style={{ background: "#fff", color: "#1a365d" }} onClick={() => { clearRejoin(); setRejoin(null); navigate(rejoin.path); }}>Rejoin</button>
      <button type="button" aria-label="Dismiss" onClick={() => { clearRejoin(); setRejoin(null); }} style={{ background: "none", border: 0, color: "#fff", fontSize: 18, cursor: "pointer", padding: "0 4px" }}>✕</button>
    </div>
  );
}
