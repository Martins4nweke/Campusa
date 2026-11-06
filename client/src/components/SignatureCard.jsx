import { useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";

// A staff member's signature image (one per person): shown beside their name on the course registration forms of
// courses they coordinate, and, for a head of department, on the forms they sign (2026-11-07). The HOD page shows it in
// its Settings tab (hod), with words for the HOD.
export default function SignatureCard({ hod = false }) {
  const [sig, setSig] = useState(undefined);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    staffApi.getMySignature().then((r) => setSig(r.signature)).catch(() => setSig(null));
  }, []);
  async function pick(file) {
    if (!file) return;
    setBusy(true);
    setErr("");
    try {
      setSig((await staffApi.uploadMySignature(file)).signature);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    try {
      await staffApi.removeMySignature();
      setSig(null);
    } catch (e) {
      setErr(e.message);
    }
  }
  return (
    <div className="card" style={{ padding: 16, marginTop: 16 }}>
      <h2 style={{ fontSize: 18, marginTop: 0 }}>My signature</h2>
      <p className="dash-sub">
        Upload a clear picture of your signature (PNG or JPEG, on a white or transparent background).
        {hod
          ? " It goes on every course registration form you sign, beside the departmental seal; you need it before you can sign. It is the same signature as in your account settings, so it also appears beside your name on the forms of courses you coordinate."
          : " It appears beside your name on the course registration forms of courses you coordinate, and, if you are a head of department, on the forms you sign."}
      </p>
      {err && <p className="error-box">{err}</p>}
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        {sig?.url ? <img src={sig.url} alt="Your signature" style={{ height: 50, maxWidth: 180, objectFit: "contain", background: "#fff", border: "1px solid var(--border)", borderRadius: 4 }} /> : <span className="dash-sub">Not uploaded</span>}
        <input type="file" accept="image/png,image/jpeg" disabled={busy} onChange={(e) => pick(e.target.files[0])} />
        {sig && <button className="btn tiny" type="button" onClick={remove}>Remove</button>}
      </div>
    </div>
  );
}