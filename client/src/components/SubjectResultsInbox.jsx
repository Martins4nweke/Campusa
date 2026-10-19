import { useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";
import CollapsibleSection from "./CollapsibleSection.jsx";
import SubjectResultTable, { SummaryLine } from "./SubjectResultTable.jsx";

// Subject results (Professional programmes) waiting for the signed-in person's decision. Shows nothing
// unless something is waiting, so it can sit on the head of department, Dean, Exams and Records and
// Registrar/VC pages alike. Each person sees only what their role decides.
export default function SubjectResultsInbox() {
  const [items, setItems] = useState(null);
  const [open, setOpen] = useState(null);
  const [detail, setDetail] = useState(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [err, setErr] = useState(null);

  const load = async () => {
    try { setItems((await staffApi.subjectResultsInbox()).items); } catch { setItems([]); }
  };
  useEffect(() => { load(); }, []);

  const view = async (id) => {
    if (open === id) { setOpen(null); setDetail(null); return; }
    setErr(null); setNote("");
    try { setDetail(await staffApi.subjectResultDetail(id)); setOpen(id); } catch (e) { setErr(e.message); }
  };
  const act = async (id, kind) => {
    if (kind === "return" && !note.trim()) { setErr("Write a short note saying what must be fixed."); return; }
    setBusy(true); setErr(null); setMsg(null);
    try {
      const r = kind === "approve" ? await staffApi.subjectResultApprove(id) : await staffApi.subjectResultReturn(id, note.trim());
      setMsg(kind === "approve" ? `Approved. Now: ${r.stageLabel}.` : `Sent back. Now: ${r.stageLabel}.`);
      setOpen(null); setDetail(null); setNote("");
      await load();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  if (!items || (items.length === 0 && !msg)) return null;
  return (
    <CollapsibleSection title={items.length ? `Subject results awaiting your decision (${items.length})` : "Subject results"}
      subtitle="Professional programmes: results of subjects shared across departments, such as Anatomy for Physiotherapy students." defaultOpen>
      {msg && <p className="dash-notice">{msg}</p>}
      {err && <p className="dash-error">{err}</p>}
      {items.map((it) => (
        <div key={it.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
          <p style={{ margin: 0 }}>
            <strong>{it.subjectCode}</strong> — {it.subjectName} · {it.sessionName} · <strong>{it.programmeName}</strong>
            <span className="dash-sub" style={{ margin: "0 0 0 6px" }}>taught by {it.subjectDepartment}</span>
          </p>
          <SummaryLine summary={it.summary} />
          {it.returnNote && <p className="dash-notice" style={{ margin: 0 }}>Sent back to you: {it.returnNote}</p>}
          <div><button className="btn tiny" onClick={() => view(it.id)}>{open === it.id ? "Hide" : "Review"}</button></div>
          {open === it.id && detail && (
            <div>
              <SubjectResultTable lines={detail.lines} />
              {detail.snapshot?.settings && (
                <p className="dash-sub">Rules used: CAT {detail.snapshot.settings.catWeight}% / exam {detail.snapshot.settings.examWeight}%, pass mark {detail.snapshot.settings.subjectPassMark}%
                  {detail.snapshot.settings.courseFloor !== null ? `, each course at least ${detail.snapshot.settings.courseFloor}%` : ""}.</p>
              )}
              {detail.events.length > 0 && (
                <p className="dash-sub">History: {detail.events.map((e) => `${e.action}${e.by ? ` by ${e.by}` : ""}${e.note ? ` (“${e.note}”)` : ""}`).join(" → ")}</p>
              )}
              <p style={{ margin: "6px 0" }}><button className="btn tiny" onClick={() => staffApi.subjectSheet(it.id).catch((e) => setErr(e.message))}>Result sheet (PDF)</button></p>
              {detail.canAct && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <input placeholder="Note (needed only if sending back)" value={note} onChange={(e) => setNote(e.target.value)} style={{ flex: "1 1 240px" }} />
                  <button className="btn tiny primary" disabled={busy} onClick={() => act(it.id, "approve")}>{it.yourRole === "Registrar / VC" ? "Sign and finalise" : it.yourRole === "Exams and Records" ? "Record and pass on" : "Approve"}</button>
                  <button className="btn tiny" disabled={busy} onClick={() => act(it.id, "return")}>Send back one step</button>
                </div>
              )}
            </div>
          )}
        </div>
      ))}
    </CollapsibleSection>
  );
}
