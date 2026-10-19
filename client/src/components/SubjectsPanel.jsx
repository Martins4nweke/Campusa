import { useCallback, useEffect, useMemo, useState } from "react";
import { staffApi } from "../lib/staffApi.js";
import CollapsibleSection from "./CollapsibleSection.jsx";
import SubjectScores from "./SubjectScores.jsx";
import SubjectOnlineExam from "./SubjectOnlineExam.jsx";
import SubjectResults from "./SubjectResults.jsx";

// Subjects for professional programmes (MBBS / DPT and similar), on the HOD page.
// A subject (e.g. Anatomy) belongs to this department. Each session it has an
// "offering": the courses linked to it, how its ONE main exam is delivered
// (manual / online / hybrid) and the exam's parts. Main exam scores and the
// approval steps come in a later step.

const MODE_LABEL = { manual: "Manual (exam outside Varsitor, scores typed or uploaded)", online: "Online (exam in Varsitor)", hybrid: "Hybrid (part online, part manual)" };
const CAT_LABEL = { manual: "Manual (CAT done outside Varsitor, scores typed or uploaded)", online: "Online (CAT in Varsitor)", hybrid: "Hybrid (part online, part manual)" };
const sumWeights = (parts) => parts.reduce((s, p) => s + (Number(p.weightPercent) || 0), 0);

function PartsEditor({ offering, component, onSaved, setError }) {
  const isCat = component === "cat";
  const current = isCat ? offering.catParts : offering.parts;
  const mode = isCat ? offering.catMode : offering.examMode;
  const [parts, setParts] = useState(current);
  const [busy, setBusy] = useState(false);
  const locked = !isCat && offering.scoresEntered > 0;
  useEffect(() => setParts(current), [current]);
  const total = sumWeights(parts);
  const allowed = mode === "hybrid" ? ["online", "manual"] : [mode];
  const set = (i, patch) => setParts((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const save = async () => {
    setBusy(true); setError(null);
    try {
      const body = parts.map((p) => ({
        name: p.name, mode: p.mode, maxScore: Number(p.maxScore), weightPercent: Number(p.weightPercent),
        minPercent: p.minPercent === "" || p.minPercent === null || p.minPercent === undefined ? null : Number(p.minPercent),
      }));
      const r = await staffApi.subjectOfferingParts(offering.id, body, component);
      onSaved(r.offering);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <div style={{ marginTop: 10 }}>
      <div className="eyebrow" style={{ marginBottom: 4 }}>{isCat ? "CAT parts" : "Main exam parts"}</div>
      <div style={{ overflowX: "auto" }}>
        <table className="data-table">
          <thead><tr><th>Part</th><th>Where</th><th>Out of</th><th>Weight %</th><th>Minimum % (optional)</th><th /></tr></thead>
          <tbody>
            {parts.map((p, i) => (
              <tr key={p.id || i}>
                <td><input value={p.name} disabled={locked} onChange={(e) => set(i, { name: e.target.value })} style={{ width: 150 }} /></td>
                <td>
                  <select value={p.mode} disabled={locked || allowed.length === 1} onChange={(e) => set(i, { mode: e.target.value })}>
                    {allowed.map((m) => <option key={m} value={m}>{m === "online" ? "Online" : "Manual"}</option>)}
                  </select>
                </td>
                <td><input type="number" min="1" step="any" value={p.maxScore} disabled={locked} onChange={(e) => set(i, { maxScore: e.target.value })} style={{ width: 70 }} /></td>
                <td><input type="number" min="1" max="100" step="any" value={p.weightPercent} disabled={locked} onChange={(e) => set(i, { weightPercent: e.target.value })} style={{ width: 70 }} /></td>
                <td><input type="number" min="0" max="100" step="any" value={p.minPercent ?? ""} disabled={locked} onChange={(e) => set(i, { minPercent: e.target.value })} style={{ width: 70 }} /></td>
                <td>{!locked && parts.length > 1 && <button className="btn tiny" onClick={() => setParts((ps) => ps.filter((_, j) => j !== i))}>Remove</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="dash-sub" style={{ margin: "6px 0", color: Math.abs(total - 100) < 1e-9 ? undefined : "#b3261e" }}>
        Weights add up to {total}%{Math.abs(total - 100) < 1e-9 ? "." : " — they must add up to 100%."}
        {" "}Each part's score is entered out of its own “Out of” mark; Varsitor scales it to its weight.
      </p>
      {locked ? (
        <p className="dash-sub">Scores are already entered, so the parts can no longer change.</p>
      ) : (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {mode === "hybrid" && (
            <button className="btn tiny" onClick={() => setParts((ps) => [...ps, { name: "", mode: "manual", maxScore: 100, weightPercent: 10, minPercent: null }])}>+ Add part</button>
          )}
          <button className="btn tiny" disabled={busy || Math.abs(total - 100) > 1e-9} onClick={save}>{busy ? "Saving…" : "Save parts"}</button>
        </div>
      )}
    </div>
  );
}

function CoursePicker({ offering, onSaved, setError }) {
  const [open, setOpen] = useState(false);
  const [available, setAvailable] = useState([]);
  const [picked, setPicked] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("");
  const start = async () => {
    setError(null);
    try {
      const r = await staffApi.subjectOfferingAvailableCourses(offering.id);
      setAvailable(r.courses);
      setPicked(new Set(offering.courses.map((c) => c.id)));
      setOpen(true);
    } catch (err) { setError(err.message); }
  };
  const save = async () => {
    setBusy(true); setError(null);
    try {
      const r = await staffApi.subjectOfferingCourses(offering.id, [...picked]);
      onSaved(r.offering); setOpen(false);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const shown = available.filter((c) => !filter.trim() || `${c.code} ${c.title} ${c.programmeName || ""}`.toLowerCase().includes(filter.trim().toLowerCase()));
  return (
    <div style={{ marginTop: 10 }}>
      <div className="eyebrow" style={{ marginBottom: 4 }}>Courses in this subject ({offering.courses.length})</div>
      {offering.courses.length === 0 ? <p className="dash-sub">No courses linked yet.</p> : (
        <div style={{ overflowX: "auto" }}>
          <table className="data-table">
            <thead><tr><th>Code</th><th>Title</th><th>Taught by</th><th>Programme</th><th>Credit units</th></tr></thead>
            <tbody>
              {offering.courses.map((c) => (
                <tr key={c.id}><td>{c.code}</td><td>{c.title}</td><td>{c.departmentName || "—"}</td><td>{c.programmeName || "Shared by programmes"}</td><td>{c.creditUnits ?? "—"}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!open ? (
        <button className="btn tiny" style={{ marginTop: 6 }} onClick={start}>Link / unlink courses</button>
      ) : (
        <div style={{ marginTop: 8 }}>
          <input placeholder="Search by code, title or programme" value={filter} onChange={(e) => setFilter(e.target.value)} style={{ width: "100%", maxWidth: 360, marginBottom: 6 }} />
          <div style={{ maxHeight: 220, overflowY: "auto", border: "1px solid var(--border)", borderRadius: 7, padding: 6 }}>
            {shown.length === 0 && <p className="dash-sub">No courses found for this session.</p>}
            {shown.map((c) => (
              <label key={c.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "3px 0" }}>
                <input type="checkbox" checked={picked.has(c.id)} onChange={() => setPicked((s) => { const n = new Set(s); n.has(c.id) ? n.delete(c.id) : n.add(c.id); return n; })} />
                <span><b>{c.code}</b> — {c.title} <span className="dash-sub">({c.departmentName || "no department"}{c.programmeName ? `, ${c.programmeName}` : ""})</span></span>
              </label>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
            <button className="btn tiny" disabled={busy} onClick={save}>{busy ? "Saving…" : `Save ${picked.size} course${picked.size === 1 ? "" : "s"}`}</button>
            <button className="btn tiny" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

function OfferingCard({ offering, sessions, subjectOfferings, onChanged, onRemoved, setError, setNotice }) {
  const [copyTo, setCopyTo] = useState("");
  const [override, setOverride] = useState(offering.catWeightOverride ?? "");
  const [busy, setBusy] = useState(false);
  useEffect(() => setOverride(offering.catWeightOverride ?? ""), [offering.catWeightOverride]);
  const locked = offering.scoresEntered > 0;
  const freeSessions = sessions.filter((s) => s.id !== offering.academicSessionId && !subjectOfferings.some((o) => o.academicSessionId === s.id));

  const act = async (fn, okMsg) => {
    setBusy(true); setError(null); setNotice(null);
    try { const r = await fn(); if (okMsg) setNotice(typeof okMsg === "function" ? okMsg(r) : okMsg); return r; }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <div className="card" style={{ marginTop: 12, padding: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <b>{offering.sessionName}{offering.term ? ` — ${offering.term}` : ""}</b>
        {!locked && <button className="btn tiny" disabled={busy} onClick={async () => { if (await act(() => staffApi.subjectOfferingDelete(offering.id))) onRemoved(offering.id); }}>Delete this session</button>}
      </div>

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", marginTop: 8 }}>
        <label className="dash-sub" style={{ margin: 0 }}>CAT is{" "}
          <select value={offering.catMode} disabled={busy}
            onChange={async (e) => { const r = await act(() => staffApi.subjectOfferingUpdate(offering.id, { catMode: e.target.value })); if (r) onChanged(r.offering); }}>
            {Object.entries(CAT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="dash-sub" style={{ margin: 0 }}>Main exam is{" "}
          <select value={offering.examMode} disabled={busy || locked}
            onChange={async (e) => { const r = await act(() => staffApi.subjectOfferingUpdate(offering.id, { examMode: e.target.value })); if (r) onChanged(r.offering); }}>
            {Object.entries(MODE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="dash-sub" style={{ margin: 0 }}>CAT weight for this subject %{" "}
          <input type="number" min="0" max="100" step="any" placeholder="programme setting" value={override} style={{ width: 160 }}
            onChange={(e) => setOverride(e.target.value)}
            onBlur={async () => {
              const v = override === "" ? null : Number(override);
              if (v === offering.catWeightOverride) return;
              const r = await act(() => staffApi.subjectOfferingUpdate(offering.id, { catWeightOverride: v }), "Saved.");
              if (r) onChanged(r.offering);
            }} />
        </label>
      </div>
      <p className="dash-sub" style={{ margin: "4px 0 0" }}>
        {offering.catWeightOverride === null
          ? "The CAT/exam split follows each student's programme setting (for example 30/70)."
          : `This subject uses ${offering.catWeightOverride}% CAT and ${100 - offering.catWeightOverride}% main exam for every programme.`}
        {locked && " Scores are already entered, so the exam mode can no longer change."}
      </p>

      <PartsEditor offering={offering} component="cat" onSaved={onChanged} setError={setError} />
      <PartsEditor offering={offering} component="main" onSaved={onChanged} setError={setError} />
      <CoursePicker offering={offering} onSaved={onChanged} setError={setError} />
      {true ? (
        <button className="btn tiny" style={{ marginTop: 6 }} disabled={busy}
          onClick={async () => {
            const r = await act(() => staffApi.subjectOfferingSyncCourses(offering.id),
              (x) => x.linked.length || x.missing.length
                ? `Linked ${x.linked.length} course${x.linked.length === 1 ? "" : "s"}${x.missing.length ? `; not opened in this session yet: ${x.missing.join(", ")}` : ""}.`
                : "Nothing to link: every course from the earlier session is already here.");
            if (r) onChanged(r.offering);
          }}>Link missing courses</button>
      ) : null}
      <SubjectOnlineExam offering={offering} setError={setError} setNotice={setNotice} />
      <SubjectScores offering={offering} setError={setError} setNotice={setNotice} />
      <SubjectResults offering={offering} setError={setError} setNotice={setNotice} />

      {freeSessions.length > 0 && (
        <div style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <span className="dash-sub">Carry this setup into another session:</span>
          <select value={copyTo} onChange={(e) => setCopyTo(e.target.value)}>
            <option value="">Choose a session…</option>
            {freeSessions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <button className="btn tiny" disabled={!copyTo || busy}
            onClick={async () => {
              const r = await act(() => staffApi.subjectOfferingCopyForward(offering.id, copyTo),
                (x) => `Copied. ${x.linked.length} course${x.linked.length === 1 ? "" : "s"} linked${x.missing.length ? `; not found in the new session yet: ${x.missing.join(", ")}` : ""}.`);
              if (r) { setCopyTo(""); onChanged(null); }
            }}>Copy forward</button>
        </div>
      )}
    </div>
  );
}

function SubjectDetail({ subjectId, onBack, setError, setNotice }) {
  const [data, setData] = useState(null);
  const [newSession, setNewSession] = useState("");
  const [newMode, setNewMode] = useState("manual");
  const [newCatMode, setNewCatMode] = useState("manual");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => staffApi.subjectDetail(subjectId).then(setData).catch((err) => setError(err.message)), [subjectId, setError]);
  useEffect(() => { load(); }, [load]);
  // New sessions start with the department's normal delivery choices.
  useEffect(() => {
    if (!data?.subject?.departmentId) return;
    staffApi.subjectsDefaults(data.subject.departmentId).then((d) => { setNewMode(d.examMode); setNewCatMode(d.catMode); }).catch(() => {});
  }, [data?.subject?.departmentId]);
  if (!data) return <p className="dash-sub">Loading…</p>;
  const used = new Set(data.offerings.map((o) => o.academicSessionId));
  const free = data.sessions.filter((s) => !used.has(s.id));
  const replace = (o) => { if (!o) { load(); return; } setData((d) => ({ ...d, offerings: d.offerings.map((x) => (x.id === o.id ? o : x)) })); };
  return (
    <div>
      <button className="btn tiny" onClick={onBack}>← All subjects</button>
      <h3 style={{ margin: "8px 0 2px" }}>{data.subject.code} — {data.subject.name}</h3>
      <p className="dash-sub" style={{ marginTop: 0 }}>Owned by {data.subject.departmentName}. Whoever heads this department enters the main exam scores.</p>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <select value={newSession} onChange={(e) => setNewSession(e.target.value)}>
          <option value="">Add a session…</option>
          {free.map((s) => <option key={s.id} value={s.id}>{s.name}{s.isCurrent ? " (current)" : ""}</option>)}
        </select>
        <label className="dash-sub" style={{ margin: 0 }}>CAT{" "}
          <select value={newCatMode} onChange={(e) => setNewCatMode(e.target.value)}>
            {Object.entries(CAT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="dash-sub" style={{ margin: 0 }}>Main exam{" "}
          <select value={newMode} onChange={(e) => setNewMode(e.target.value)}>
            {Object.entries(MODE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <button className="btn tiny" disabled={!newSession || busy}
          onClick={async () => {
            setBusy(true); setError(null);
            try { await staffApi.subjectOfferingCreate(subjectId, { academicSessionId: newSession, examMode: newMode, catMode: newCatMode }); setNewSession(""); await load(); }
            catch (err) { setError(err.message); } finally { setBusy(false); }
          }}>Add session</button>
      </div>

      {data.offerings.length === 0 && <p className="dash-sub" style={{ marginTop: 10 }}>No sessions yet. Add the current session, choose how the main exam is delivered, then link the courses.</p>}
      {data.offerings.map((o) => (
        <OfferingCard key={o.id} offering={o} sessions={data.sessions} subjectOfferings={data.offerings}
          onChanged={replace} onRemoved={(id) => setData((d) => ({ ...d, offerings: d.offerings.filter((x) => x.id !== id) }))}
          setError={setError} setNotice={setNotice} />
      ))}
    </div>
  );
}

function DeliveryDefaults({ departmentId, setError, setNotice }) {
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setD(null); staffApi.subjectsDefaults(departmentId).then(setD).catch((err) => setError(err.message)); }, [departmentId, setError]);
  if (!d) return null;
  const save = async (next) => {
    setBusy(true); setError(null); setNotice(null);
    try { const r = await staffApi.subjectsDefaultsSave(departmentId, next); setD(r); setNotice("Saved. New sessions of this department's subjects will start with these choices."); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const offline = d.catMode === "manual" && d.examMode === "manual";
  return (
    <div className="card" style={{ padding: 12, marginBottom: 12 }}>
      <div className="eyebrow" style={{ marginBottom: 4 }}>How this department normally delivers assessments</div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <label className="dash-sub" style={{ margin: 0 }}>CATs{" "}
          <select value={d.catMode} disabled={busy} onChange={(e) => save({ catMode: e.target.value, examMode: d.examMode })}>
            {Object.entries(CAT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="dash-sub" style={{ margin: 0 }}>Main exams{" "}
          <select value={d.examMode} disabled={busy} onChange={(e) => save({ catMode: d.catMode, examMode: e.target.value })}>
            {Object.entries(MODE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        {!offline && <button className="btn tiny" disabled={busy} onClick={() => save({ catMode: "manual", examMode: "manual" })}>Everything offline</button>}
      </div>
      <p className="dash-sub" style={{ margin: "6px 0 0" }}>
        {offline
          ? "Everything is done outside Varsitor. Staff type or upload the scores, and Varsitor works out the results and carries them through approval to the transcript."
          : "You can change this for any single subject and session below."}
      </p>
    </div>
  );
}

export default function SubjectsPanel({ departmentId, departmentName }) {
  const [list, setList] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [showNew, setShowNew] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const load = useCallback(() => staffApi.subjectsList().then(setList).catch((err) => setError(err.message)), []);
  useEffect(() => { setOpenId(null); load(); }, [departmentId, load]);

  const mine = useMemo(() => (list ? list.subjects.filter((s) => s.departmentId === departmentId) : []), [list, departmentId]);
  const canManage = !!list && list.departments.some((d) => d.id === departmentId);

  // Only a head of department (or the Institution admin) can use this; for anyone else the section stays out of the way.
  if (list && !canManage && mine.length === 0) return null;

  return (
    <CollapsibleSection title={`Subjects — ${departmentName || "this department"}`}
      subtitle="For programmes such as MBBS and DPT, where one main exam covers a whole subject (for example Anatomy). Each course keeps its own CAT; the subject's main exam is shared. Your department enters the main exam scores for every programme it teaches.">
      {error && <p className="dash-error">{error}</p>}
      {notice && <p className="dash-notice">{notice}</p>}
      {!list ? <p className="dash-sub">Loading…</p> : openId ? (
        <SubjectDetail subjectId={openId} onBack={() => { setOpenId(null); load(); }} setError={setError} setNotice={setNotice} />
      ) : (
        <>
          {canManage && <DeliveryDefaults departmentId={departmentId} setError={setError} setNotice={setNotice} />}
          {mine.length === 0 ? <p className="dash-sub">No subjects yet in this department.</p> : (
            <table className="data-table">
              <thead><tr><th>Code</th><th>Subject</th><th>Sessions</th><th /></tr></thead>
              <tbody>
                {mine.map((s) => (
                  <tr key={s.id}>
                    <td>{s.code}</td><td>{s.name}{s.archived ? " (archived)" : ""}</td><td>{s.offerings}</td>
                    <td><button className="btn tiny" onClick={() => { setError(null); setNotice(null); setOpenId(s.id); }}>Open</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {canManage && (
            <>
              <button className="btn" style={{ marginTop: 10 }} onClick={() => setShowNew((v) => !v)}>{showNew ? "Cancel" : "+ New subject"}</button>
              {showNew && (
                <form className="new-exam-form" onSubmit={async (e) => {
                  e.preventDefault(); setBusy(true); setError(null);
                  try { const r = await staffApi.subjectCreate({ departmentId, code, name }); setCode(""); setName(""); setShowNew(false); await load(); setOpenId(r.id); }
                  catch (err) { setError(err.message); } finally { setBusy(false); }
                }}>
                  <input placeholder="Subject code, e.g. ANA" value={code} onChange={(e) => setCode(e.target.value)} required maxLength={30} />
                  <input placeholder="Subject name, e.g. Anatomy" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
                  <button className="btn" disabled={busy}>{busy ? "Creating…" : "Create subject"}</button>
                </form>
              )}
            </>
          )}
        </>
      )}
    </CollapsibleSection>
  );
}
