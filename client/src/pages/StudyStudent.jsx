import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { studyApi } from "../lib/studyApi.js";

// Ossevia validation study (stage 94): the anonymous student survey. No sign-in, no name.
const wrap = { minHeight: "100vh", display: "flex", justifyContent: "center", padding: 16 };
const card = { width: "100%", maxWidth: 640, padding: 22, display: "flex", flexDirection: "column", gap: 14, alignSelf: "flex-start" };
const DEVICES = ["Phone", "Laptop", "Tablet", "Shared screen only"];

export default function StudyStudent() {
  const { code } = useParams();
  const [items, setItems] = useState(null);
  const [a, setA] = useState({});
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { studyApi.researchStudentInfo(code).then((r) => setItems(r.items)).catch((e) => setError(e.message)); }, [code]);
  async function send() {
    setBusy(true); setError(null);
    try { await studyApi.researchStudentSend(code, a); setDone(true); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return (
    <div style={wrap}>
      <div className="card" style={card}>
        <h2 style={{ margin: 0 }}>Quick student survey</h2>
        {done ? <p className="dash-notice" style={{ margin: 0 }}>Thank you. Your answers were sent without your name.</p> : (
          <>
            <p style={{ margin: 0 }}>This takes about 2 minutes. It is anonymous. Taking part is your choice, and it does not affect your marks. Answer from 1 (strongly disagree) to 5 (strongly agree).</p>
            {error && <p className="error-box">{error}</p>}
            {!items && !error && <p>Loading…</p>}
            {items && items.map((it) => (
              <fieldset key={it.id} style={{ border: "1px solid var(--border)", borderRadius: 8, padding: 10 }}>
                <legend style={{ fontWeight: 600, padding: "0 6px" }}>{it.text}</legend>
                <div style={{ display: "flex", gap: 14 }}>{[1, 2, 3, 4, 5].map((n) => <label key={n} style={{ display: "flex", gap: 4 }}><input type="radio" name={it.id} checked={a[it.id] === n} onChange={() => setA({ ...a, [it.id]: n })} /> {n}</label>)}</div>
              </fieldset>
            ))}
            {items && (
              <>
                <div className="field"><label>What helped you most? What was hardest or did not work?</label><textarea rows={3} value={a.J7 || ""} onChange={(e) => setA({ ...a, J7: e.target.value })} /></div>
                <div className="field"><label>Year of study</label><input value={a.year || ""} onChange={(e) => setA({ ...a, year: e.target.value })} /></div>
                <div className="field"><label>Device you used</label>
                  <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>{DEVICES.map((d) => <label key={d} style={{ display: "flex", gap: 4 }}><input type="radio" name="dev" checked={a.device === d} onChange={() => setA({ ...a, device: d })} /> {d}</label>)}</div>
                </div>
                <button className="btn primary" disabled={busy} onClick={send}>Send</button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
