import { useEffect, useMemo, useRef, useState } from "react";
import { staffApi } from "../lib/staffApi.js";

// Score entry for one offering: pick a part (CAT or main exam), type the scores out of the part's own
// maximum, or download the sheet / upload a filled one. Blank means "not entered" (shown as Incomplete),
// never zero. Online parts get their scores from the online exam, so they are read-only here.
export default function SubjectScores({ offering, setError, setNotice, onlyCourseId = null }) {
  const parts = useMemo(
    () => [...offering.catParts.map((p) => ({ ...p, component: "cat", label: `CAT — ${p.name}` })), ...offering.parts.map((p) => ({ ...p, component: "main", label: `Main exam — ${p.name}` }))],
    [offering.catParts, offering.parts]);
  const [open, setOpen] = useState(false);
  const [partId, setPartId] = useState("");
  const [courseId, setCourseId] = useState(onlyCourseId || "");
  const [data, setData] = useState(null);
  const [edits, setEdits] = useState({});
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const part = parts.find((p) => p.id === partId);
  const isCat = part?.component === "cat";
  const readOnly = !part || part.mode !== "manual" || (data && data.locked) || (isCat && !courseId);

  useEffect(() => { if (!partId && parts.length) setPartId(parts[0].id); }, [parts, partId]);
  useEffect(() => { if (!courseId && offering.courses.length) setCourseId(onlyCourseId || offering.courses[0].id); }, [offering.courses, courseId, onlyCourseId]);

  const load = async (id, cid) => {
    if (!id) return;
    setError(null);
    try { setData(await staffApi.subjectScores(offering.id, id, cid)); setEdits({}); }
    catch (err) { setError(err.message); setData(null); }
  };
  useEffect(() => { if (open && partId && (!isCat || courseId)) load(partId, isCat ? courseId : undefined); /* eslint-disable-next-line */ }, [open, partId, courseId, offering.courses.length]);

  const dirty = Object.keys(edits).length;
  const shown = (data?.students || []).filter((s) => !filter.trim() || `${s.matricNumber} ${s.fullName} ${s.programmeName || ""}`.toLowerCase().includes(filter.trim().toLowerCase()));
  const value = (s) => (s.matricNumber in edits ? edits[s.matricNumber] : s.score === null ? "" : String(s.score));
  const overMax = (s) => { const v = value(s); return v !== "" && (!Number.isFinite(Number(v)) || Number(v) < 0 || Number(v) > part.maxScore); };
  const anyBad = (data?.students || []).some(overMax);

  const save = async () => {
    setBusy(true); setError(null); setNotice(null);
    try {
      const entries = Object.entries(edits).map(([matricNumber, score]) => ({ matricNumber, score }));
      const r = await staffApi.subjectScoresSave(offering.id, partId, entries, isCat ? courseId : undefined);
      setNotice(`Saved ${r.saved} score${r.saved === 1 ? "" : "s"}${r.skipped.length ? `; ${r.skipped.length} skipped` : ""}.`);
      await load(partId, isCat ? courseId : undefined);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const upload = async (file) => {
    if (!file) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const r = await staffApi.subjectScoresUpload(offering.id, partId, file, isCat ? courseId : undefined);
      setNotice(`Uploaded: ${r.saved} saved${r.skipped.length ? `; ${r.skipped.length} skipped (${r.skipped.slice(0, 3).map((x) => `${x.matricNumber}: ${x.reason}`).join(" · ")}${r.skipped.length > 3 ? " …" : ""})` : ""}.`);
      await load(partId, isCat ? courseId : undefined);
    } catch (err) { setError(err.message); } finally { setBusy(false); if (fileRef.current) fileRef.current.value = ""; }
  };
  const sheet = () => {
    const rows = [["matric_number", "full_name", "programme", "score"], ...(data?.students || []).map((s) => [s.matricNumber, s.fullName, s.programmeName || "", s.score ?? ""])];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `scores-${(part?.name || "part").replace(/\s+/g, "-")}${isCat && courseId ? "-" + (offering.courses.find((c) => c.id === courseId)?.code || "course").replace(/\s+/g, "") : ""}.csv`;
    a.click(); URL.revokeObjectURL(a.href);
  };

  return (
    <div style={{ marginTop: 12 }}>
      <div className="eyebrow" style={{ marginBottom: 4 }}>Scores</div>
      {!open ? (
        <button className="btn tiny" onClick={() => setOpen(true)}>Enter or upload scores</button>
      ) : (
        <div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <select value={partId} onChange={(e) => { if (dirty && !window.confirm("Discard the scores you have typed but not saved?")) return; setPartId(e.target.value); }}>
              {parts.map((p) => <option key={p.id} value={p.id}>{p.label} (out of {p.maxScore}{p.mode === "online" ? ", online" : ""})</option>)}
            </select>
            {isCat && !onlyCourseId && (
              <select value={courseId} onChange={(e) => setCourseId(e.target.value)}>
                {offering.courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
              </select>
            )}
            <input placeholder="Search student" value={filter} onChange={(e) => setFilter(e.target.value)} style={{ maxWidth: 220 }} />
            <button className="btn tiny" onClick={() => { if (dirty && !window.confirm("Close and lose unsaved scores?")) return; setOpen(false); }}>Close</button>
          </div>
          {part && part.mode === "online" && <p className="dash-sub">This part is taken from the online exam, so its scores come from there and cannot be typed.</p>}
          {data?.locked && <p className="dash-notice">These scores have been confirmed and sent on for approval. They can be changed again only if an approver sends them back.</p>}
          {data && !data.locked && data.students.some((s) => s.locked) && <p className="dash-sub">Students marked "Sent on" belong to a programme whose results are already with the approvers.</p>}
          {isCat && <p className="dash-sub">CAT scores belong to the course: each course keeps its own CAT.</p>}
          {data && data.excluded > 0 && <p className="dash-sub">{data.excluded} student{data.excluded === 1 ? "" : "s"} on these courses {data.excluded === 1 ? "is" : "are"} in Standard programmes and keep normal course results, so they are not listed here.</p>}
          {data && data.students.length === 0 && <p className="dash-sub">No students yet. Link courses that have rosters of students from Professional programmes.</p>}
          {data && data.students.length > 0 && (
            <>
              <div style={{ overflowX: "auto", maxHeight: 360, overflowY: "auto", marginTop: 6 }}>
                <table className="data-table">
                  <thead><tr><th>Matric number</th><th>Name</th><th>Programme</th><th>Score / {part?.maxScore}</th></tr></thead>
                  <tbody>
                    {shown.map((s) => (
                      <tr key={s.matricNumber}>
                        <td>{s.matricNumber}</td><td>{s.fullName}</td><td>{s.programmeName || "—"}</td>
                        <td>
                          <input type="number" min="0" max={part?.maxScore} step="any" disabled={readOnly || busy || s.locked} value={value(s)}
                            placeholder={s.locked ? "Sent on" : readOnly && s.score === null ? "Incomplete" : ""}
                            style={{ width: 90, borderColor: overMax(s) ? "var(--danger, #c0392b)" : undefined }}
                            onChange={(e) => setEdits((x) => ({ ...x, [s.matricNumber]: e.target.value }))} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 8 }}>
                {!readOnly && <button className="btn tiny" disabled={busy || !dirty || anyBad} onClick={save}>{busy ? "Saving…" : dirty ? `Save ${dirty} change${dirty === 1 ? "" : "s"}` : "No changes"}</button>}
                <button className="btn tiny" onClick={sheet}>Download sheet (CSV)</button>
                {!readOnly && (
                  <label className="btn tiny" style={{ cursor: "pointer" }}>
                    Upload filled sheet
                    <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls" hidden disabled={busy} onChange={(e) => upload(e.target.files?.[0])} />
                  </label>
                )}
                {anyBad && <span className="dash-error" style={{ margin: 0 }}>A score is outside 0–{part?.maxScore}.</span>}
              </div>
              <p className="dash-sub" style={{ margin: "4px 0 0" }}>Leave a box empty if the student has no score yet: it shows as Incomplete, never as zero. Upload needs the columns matric_number and score.</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
