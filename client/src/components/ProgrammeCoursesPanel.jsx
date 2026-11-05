import { useCallback, useEffect, useMemo, useState } from "react";
import { staffApi } from "../lib/staffApi.js";
import CollapsibleSection from "./CollapsibleSection.jsx";

// Programme courses (2026-11-05): every course in a programme (its own and those served by other departments),
// the professional exam each belongs to (a default per level, with exceptions per course), and Excel downloads
// of the course list and of every subject with its courses.
const ORD = ["", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th", "10th", "11th", "12th"];
const field = { border: "1px solid var(--border)", borderRadius: 7, padding: "6px 8px", fontSize: 13, background: "var(--surface, #fff)" };

export default function ProgrammeCoursesPanel({ departmentId, programmes }) {
  const mine = useMemo(() => programmes.filter((p) => p.departmentId === departmentId), [programmes, departmentId]);
  const [pid, setPid] = useState("");
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [levelDraft, setLevelDraft] = useState({});
  const [pick, setPick] = useState([]);
  const [levelFilter, setLevelFilter] = useState("");
  const [examPick, setExamPick] = useState("");
  const [busy, setBusy] = useState("");
  const [autoMsg, setAutoMsg] = useState("");

  useEffect(() => { if (!mine.some((p) => p.id === pid)) setPid(mine[0]?.id || ""); }, [mine, pid]);
  const load = useCallback(async () => {
    if (!pid) { setData(null); return; }
    try {
      const d = await staffApi.hodProgrammeCourses(pid);
      setData(d);
      setLevelDraft(Object.fromEntries(Object.entries(d.levelExams || {}).map(([k, v]) => [k, String(v)])));
      setErr("");
    } catch (e) { setErr(e.message); }
  }, [pid]);
  useEffect(() => { setPick([]); setMsg(""); setAutoMsg(""); load(); }, [load]);

  if (!mine.length) return null;
  const range = data?.programme?.examRange;
  const examName = data?.programme?.examName || "";
  const exams = range ? Array.from({ length: range.last - range.first + 1 }, (_, i) => range.first + i) : [];
  const examText = (n) => `${ORD[n] || n} ${examName}`.trim();
  const courses = data?.courses || [];
  const levels = [...new Set(courses.map((c) => c.level ?? "none"))];
  const shown = levelFilter ? courses.filter((c) => String(c.level ?? "none") === levelFilter) : courses;
  const picked = pick.filter((id) => courses.some((c) => c.id === id));
  const allShown = shown.length > 0 && shown.every((c) => pick.includes(c.id));

  async function run(label, fn, done) {
    setBusy(label); setErr(""); setMsg("");
    try { await fn(); if (done) setMsg(done); } catch (e) { setErr(e.message); } finally { setBusy(""); }
  }
  const saveLevels = () => run("levels", async () => {
    const out = {};
    for (const lv of levels) if (lv !== "none") out[lv] = levelDraft[lv] ? Number(levelDraft[lv]) : null;
    await staffApi.hodSetLevelExams(pid, out);
    await load();
  }, "Level defaults saved.");
  const setExam = (exam) => run("exam", async () => {
    await staffApi.hodSetCourseExams(pid, picked, exam);
    setPick([]);
    await load();
  }, exam === null ? `${picked.length} course${picked.length === 1 ? "" : "s"} now follow the level default.` : `${picked.length} course${picked.length === 1 ? "" : "s"} set to ${examText(exam)}.`);
  const rosterNote = (r) => (r ? `${r.added} course place${r.added === 1 ? "" : "s"} added for ${r.students} student${r.students === 1 ? "" : "s"}${r.overLimit ? `; ${r.overLimit} not added: ${r.message}` : ""}.` : "");
  const setAuto = (enabled, nightly) => run("auto", async () => {
    const r = await staffApi.hodSetAutoRoster(pid, enabled, nightly);
    setAutoMsg(enabled ? `Automatic rosters on. ${rosterNote(r.result)}` : "Automatic rosters off. Nobody was removed from any roster.");
    await load();
  });
  const syncNow = () => run("sync", async () => {
    const r = await staffApi.hodSyncAutoRoster(pid);
    setAutoMsg(`Synced. ${rosterNote(r.result)}`);
    await load();
  });
  const download = (kind) => {
    const p = mine.find((x) => x.id === pid);
    const base = (p?.name || "programme").replace(/[^A-Za-z0-9]+/g, "-");
    return run(kind, () => staffApi.hodProgrammeXlsx(pid, kind, `${base}-${kind === "subjects" ? "subjects" : "course-list"}.xlsx`));
  };

  return (
    <CollapsibleSection title="Programme courses and downloads">
      <p className="dash-sub" style={{ marginTop: 0 }}>
        Every course in a programme: its own courses and those other departments serve to it. Set which professional exam each course belongs to, then download the course list or the subject list in Excel.
      </p>
      <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
        <select style={field} value={pid} onChange={(e) => setPid(e.target.value)} aria-label="Programme">
          {mine.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button className="btn" type="button" disabled={!data || !!busy} onClick={() => download("courses")}>{busy === "courses" ? "Preparing…" : "Download course list (Excel)"}</button>
        <button className="btn" type="button" disabled={!data || !!busy} onClick={() => download("subjects")}>{busy === "subjects" ? "Preparing…" : "Download subject list (Excel)"}</button>
      </div>
      {msg && <p className="dash-notice">{msg}</p>}
      {err && <p className="error-box">{err}</p>}
      {!data && !err && <p className="dash-sub">Loading…</p>}
      {data && (
        <>
          <h4 style={{ margin: "12px 0 6px" }}>Automatic rosters</h4>
          <p className="dash-sub" style={{ margin: "0 0 6px" }}>
            When on, every student of this programme is put on all the programme's courses for their level, including service courses, so no course roster upload is needed.
            It updates when a student signs up, changes programme or level, or is promoted, and when a course joins the programme. It only adds: nobody is ever removed,
            and courses a student didn't register or pass stay on their list. Rosters uploaded by hand still work.
          </p>
          <div className="row" style={{ gap: 12, flexWrap: "wrap", alignItems: "center" }}>
            <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input type="checkbox" checked={!!data.autoRoster?.enabled} disabled={!!busy} onChange={(e) => setAuto(e.target.checked, e.target.checked && !!data.autoRoster?.nightly)} />
              Automatic rosters for this programme
            </label>
            <label style={{ display: "flex", gap: 6, alignItems: "center", opacity: data.autoRoster?.enabled ? 1 : 0.5 }}>
              <input type="checkbox" checked={!!data.autoRoster?.nightly} disabled={!data.autoRoster?.enabled || !!busy} onChange={(e) => setAuto(true, e.target.checked)} />
              Also check every night (optional)
            </label>
            <button className="btn tiny" type="button" disabled={!data.autoRoster?.enabled || !!busy} onClick={syncNow}>{busy === "sync" ? "Syncing…" : "Sync rosters now"}</button>
            {data.autoRoster?.syncedAt && <span className="dash-sub" style={{ fontSize: 12 }}>Last synced {new Date(data.autoRoster.syncedAt).toLocaleString()}</span>}
          </div>
          {autoMsg && <p className="dash-notice" style={{ marginTop: 6 }}>{autoMsg}</p>}

          <h4 style={{ margin: "16px 0 6px" }}>Professional exam for each level</h4>
          {!range ? (
            <p className="dash-sub">This programme has no professional exam numbers yet. Set them under "Programmes in your department" to use this.</p>
          ) : (
            <div className="row" style={{ gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              {levels.filter((l) => l !== "none").map((lv) => (
                <label key={lv} className="dash-sub" style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  {lv}L
                  <select style={field} value={levelDraft[lv] || ""} onChange={(e) => setLevelDraft((d) => ({ ...d, [lv]: e.target.value }))}>
                    <option value="">None</option>
                    {exams.map((n) => <option key={n} value={n}>{examText(n)}</option>)}
                  </select>
                </label>
              ))}
              <button className="btn tiny primary" type="button" disabled={!!busy} onClick={saveLevels}>{busy === "levels" ? "Saving…" : "Save level defaults"}</button>
            </div>
          )}

          <h4 style={{ margin: "16px 0 6px" }}>Courses ({courses.length})</h4>
          <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
            <select style={field} value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)} aria-label="Show one level">
              <option value="">All levels</option>
              {levels.map((l) => <option key={l} value={String(l)}>{l === "none" ? "No level" : `${l}L`}</option>)}
            </select>
            <button className="btn tiny" type="button" onClick={() => setPick((cur) => [...new Set([...cur, ...shown.map((c) => c.id)])])}>Select all{levelFilter ? " shown" : ""}</button>
            <button className="btn tiny" type="button" disabled={!picked.length} onClick={() => setPick([])}>Clear</button>
            {range && (
              <>
                <select style={field} value={examPick} onChange={(e) => setExamPick(e.target.value)} aria-label="Professional exam to set">
                  <option value="">Professional exam…</option>
                  {exams.map((n) => <option key={n} value={n}>{examText(n)}</option>)}
                </select>
                <button className="btn tiny primary" type="button" disabled={!picked.length || !examPick || !!busy} onClick={() => setExam(Number(examPick))}>Set professional exam ({picked.length})</button>
                <button className="btn tiny" type="button" disabled={!picked.length || !!busy} onClick={() => setExam(null)}>Use level default ({picked.length})</button>
              </>
            )}
          </div>
          <div style={{ overflowX: "auto" }}>
            <table className="results-table">
              <thead>
                <tr>
                  <th><input type="checkbox" aria-label="Tick every course shown" checked={allShown}
                    onChange={() => setPick((cur) => (allShown ? cur.filter((id) => !shown.some((c) => c.id === id)) : [...new Set([...cur, ...shown.map((c) => c.id)])]))} /></th>
                  <th>Code</th><th>Title</th><th>Units</th><th>C/E</th><th>Level</th><th>Semester</th><th>Professional exam</th><th>Subject</th><th>Taught by</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((c) => (
                  <tr key={c.id}>
                    <td><input type="checkbox" aria-label={`Tick ${c.code}`} checked={pick.includes(c.id)} onChange={() => setPick((cur) => (cur.includes(c.id) ? cur.filter((x) => x !== c.id) : [...cur, c.id]))} /></td>
                    <td className="mono">{c.code}</td>
                    <td>{c.title}</td>
                    <td>{c.units ?? "-"}</td>
                    <td><strong>{c.status}</strong></td>
                    <td>{c.level ? `${c.level}L` : "-"}</td>
                    <td>{c.term || "-"}</td>
                    <td>{c.exam || "-"}{c.examSource && <span className="dash-sub" style={{ fontSize: 11 }}> · {c.examSource === "set" ? "set" : "from level"}</span>}</td>
                    <td>{c.subjectId ? `${c.subjectCode}` : "-"}</td>
                    <td>{c.teachingDepartment}{c.served ? <span className="dash-sub" style={{ fontSize: 11 }}> · service</span> : null}</td>
                  </tr>
                ))}
                {shown.length === 0 && <tr><td colSpan={10} className="data-table-empty">{courses.length ? "No courses at this level." : "No courses in this programme yet."}</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </CollapsibleSection>
  );
}
