import { useCallback, useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";

// The subject's main exam when it is delivered online: pick the exam (built in the normal exam builder under
// any of the subject's courses), then bring its marks into the subject's score sheet. Students registered on
// any course of the subject can sit it with the same code.
const when = (d) => (d ? new Date(d).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "—");

function PartRow({ part, link, offeringId, reload, setError, setNotice }) {
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const free = link.candidates.filter((c) => !c.linkedPartId || c.linkedPartId === part.id);
  const run = async (fn) => {
    setBusy(true); setError(null); setNotice(null);
    try { await fn(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <div className="card" style={{ marginTop: 8, padding: 10 }}>
      <b>{part.name}</b> <span className="dash-sub">(out of {part.maxScore})</span>
      {part.exam ? (
        <>
          <p style={{ margin: "6px 0 2px" }}>
            Exam <b>{part.exam.code}</b> — {part.exam.title} <span className="dash-sub">(built under {part.exam.courseCode})</span>
          </p>
          <p className="dash-sub" style={{ margin: 0 }}>
            {part.exam.published ? "Published" : "Not published yet"} · opens {when(part.exam.startsAt)} · closes {when(part.exam.endsAt)} · out of {part.exam.marks} marks ·
            {" "}{part.exam.submitted} submitted{part.exam.awaitingMarking ? `, ${part.exam.awaitingMarking} still being marked` : ""} · up to {part.exam.maxStudents} students
          </p>
          <p className="dash-sub" style={{ margin: "4px 0" }}>
            Students give the code <b>{part.exam.code}</b> (or use the invitation link). The people who built it mark it and watch it live as usual.
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
            <button className="btn tiny" disabled={busy} onClick={() => run(async () => {
              const r = await staffApi.subjectExamScoresSync(offeringId, part.id);
              setResult(r);
              setNotice(`Brought in ${r.saved} score${r.saved === 1 ? "" : "s"}.`);
            })}>{busy ? "Working…" : "Bring in scores"}</button>
            <button className="btn tiny" disabled={busy} onClick={() => run(async () => { await staffApi.subjectExamLinkSave(offeringId, part.id, null); setResult(null); await reload(); })}>Unlink exam</button>
          </div>
          {result && (
            <div style={{ marginTop: 8 }}>
              <p className="dash-sub" style={{ margin: 0 }}>
                {result.saved} brought in (scaled to {result.partMax}) · {result.notSat} have not sat it · {result.pending.length} waiting for marking
                {result.skipped.length ? ` · ${result.skipped.length} unchanged because their result was already sent on` : ""}.
                Anyone not brought in stays Incomplete, never zero. Run it again after marking or a regrade.
              </p>
              {result.pending.length > 0 && (
                <p className="dash-sub" style={{ margin: "2px 0" }}>
                  Waiting for marking: {result.pending.slice(0, 8).map((p) => `${p.fullName || p.matricNumber} (${p.unmarked})`).join(", ")}{result.pending.length > 8 ? " …" : ""}
                </p>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          {free.length === 0 ? (
            <p className="dash-sub" style={{ margin: "6px 0 0" }}>
              No exam has been built under this subject's courses yet. Build it in the exam builder under any of them (the lecturer who coordinates that course can do this), then come back and link it here.
            </p>
          ) : (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 6 }}>
              <select value={pick} onChange={(e) => setPick(e.target.value)}>
                <option value="">Choose the exam…</option>
                {free.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.title} ({c.courseCode}, {c.marks} marks)</option>)}
              </select>
              <button className="btn tiny" disabled={busy || !pick} onClick={() => run(async () => {
                const r = await staffApi.subjectExamLinkSave(offeringId, part.id, pick);
                setNotice(`Linked. ${r.students} students on the subject's courses can now sit it.`);
                setPick(""); await reload();
              })}>Link exam</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function SubjectOnlineExam({ offering, setError, setNotice }) {
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState(null);
  const hasOnline = offering.parts.some((p) => p.mode === "online");
  const reload = useCallback(async () => {
    try { setLink(await staffApi.subjectExamLink(offering.id)); } catch (err) { setError(err.message); }
  }, [offering.id, setError]);
  useEffect(() => { if (open) reload(); }, [open, reload]);
  if (!hasOnline) return null;
  return (
    <div style={{ marginTop: 10 }}>
      <div className="eyebrow" style={{ marginBottom: 4 }}>Online main exam</div>
      <p className="dash-sub" style={{ margin: "0 0 6px" }}>
        One exam serves the whole subject: link it here, and students on any of the subject's courses sit it. Quizzes and tests set by each course's lecturer stay as they are.
      </p>
      {!open ? (
        <button className="btn tiny" onClick={() => setOpen(true)}>Link the exam and bring in scores</button>
      ) : !link ? <p className="dash-sub">Loading…</p> : (
        <>
          {link.onlineParts.map((p) => <PartRow key={p.id + (p.exam?.id || "")} part={p} link={link} offeringId={offering.id} reload={reload} setError={setError} setNotice={setNotice} />)}
          {link.otherParts > 0 && <p className="dash-sub" style={{ marginTop: 6 }}>The other part{link.otherParts === 1 ? "" : "s"} of the main exam are typed or uploaded under "Enter or upload scores".</p>}
          <button className="btn tiny" style={{ marginTop: 6 }} onClick={() => setOpen(false)}>Close</button>
        </>
      )}
    </div>
  );
}
