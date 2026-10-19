import { useCallback, useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";
import CollapsibleSection from "./CollapsibleSection.jsx";

// Assessment rules for the programmes of this department (MBBS / DPT and similar).
// Nothing changes for a programme until it is switched to "professional".

const blank = (v) => (v === null || v === undefined ? "" : String(v));
const num = (v) => (v === "" || v === null || v === undefined ? null : Number(v));

function ProgrammeForm({ programme, onSaved, setError, setNotice }) {
  const [f, setF] = useState(() => ({
    scheme: programme.scheme, catWeight: blank(programme.catWeight), subjectPassMark: blank(programme.subjectPassMark),
    courseFloor: blank(programme.courseFloor), examMinPercent: blank(programme.examMinPercent),
    catMinPercent: blank(programme.catMinPercent), distinctionMark: blank(programme.distinctionMark),
    promoMaxFailedSubjects: blank(programme.promoMaxFailedSubjects ?? 0), promoMaxResitCourses: blank(programme.promoMaxResitCourses),
    promoBlockIncomplete: programme.promoBlockIncomplete !== false, promoRequireFinal: programme.promoRequireFinal !== false,
  }));
  const [busy, setBusy] = useState(false);
  const cat = Number(f.catWeight);
  const catOk = f.catWeight !== "" && Number.isFinite(cat) && cat >= 0 && cat <= 100;
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const box = { width: 80 };
  const row = { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", margin: "6px 0" };
  const prof = f.scheme === "professional";
  const failedOk = f.promoMaxFailedSubjects !== "" && Number.isInteger(Number(f.promoMaxFailedSubjects)) && Number(f.promoMaxFailedSubjects) >= 0;
  const resitOk = f.promoMaxResitCourses === "" || (Number.isInteger(Number(f.promoMaxResitCourses)) && Number(f.promoMaxResitCourses) >= 0);
  const tick = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.checked }));
  return (
    <div className="card" style={{ marginTop: 10, padding: 12 }}>
      <b>{programme.name}</b>
      <div style={row}>
        <label className="dash-sub" style={{ margin: 0 }}>Assessment rules{" "}
          <select value={f.scheme} onChange={set("scheme")}>
            <option value="standard">Standard (as now)</option>
            <option value="professional">Professional (subjects with one shared main exam)</option>
          </select>
        </label>
      </div>
      {!prof ? (
        <p className="dash-sub" style={{ margin: "4px 0" }}>This programme keeps working exactly as it does today. Switch to Professional only when its subjects are set up.</p>
      ) : (
        <>
          <div style={row}>
            <label className="dash-sub" style={{ margin: 0 }}>CAT %{" "}<input type="number" min="0" max="100" step="any" style={box} value={f.catWeight} onChange={set("catWeight")} /></label>
            <span className="dash-sub">Main exam % = {catOk ? 100 - cat : "—"}</span>
            <label className="dash-sub" style={{ margin: 0 }}>Subject pass mark %{" "}<input type="number" min="0" max="100" step="any" style={box} value={f.subjectPassMark} onChange={set("subjectPassMark")} /></label>
            <label className="dash-sub" style={{ margin: 0 }}>Distinction from %{" "}<input type="number" min="0" max="100" step="any" style={box} placeholder="none" value={f.distinctionMark} onChange={set("distinctionMark")} /></label>
          </div>
          <div style={row}>
            <label className="dash-sub" style={{ margin: 0 }}>Course floor %{" "}<input type="number" min="0" max="100" step="any" style={box} placeholder="off" value={f.courseFloor} onChange={set("courseFloor")} /></label>
            <label className="dash-sub" style={{ margin: 0 }}>Main exam minimum %{" "}<input type="number" min="0" max="100" step="any" style={box} placeholder="off" value={f.examMinPercent} onChange={set("examMinPercent")} /></label>
            <label className="dash-sub" style={{ margin: 0 }}>CAT minimum %{" "}<input type="number" min="0" max="100" step="any" style={box} placeholder="off" value={f.catMinPercent} onChange={set("catMinPercent")} /></label>
          </div>
          <p className="dash-sub" style={{ margin: "4px 0" }}>
            A student passes a subject when the weighted total reaches the pass mark. The course floor means each course in a passed subject must still reach that mark, or the student clears that course by resit. The minimums are optional: leave them empty to switch them off.
          </p>
          <b className="dash-sub" style={{ display: "block", marginTop: 8 }}>Promotion</b>
          <div style={row}>
            <label className="dash-sub" style={{ margin: 0 }}>Failed subjects allowed{" "}<input type="number" min="0" step="1" style={box} value={f.promoMaxFailedSubjects} onChange={set("promoMaxFailedSubjects")} /></label>
            <label className="dash-sub" style={{ margin: 0 }}>Resit courses allowed{" "}<input type="number" min="0" step="1" style={box} placeholder="no limit" value={f.promoMaxResitCourses} onChange={set("promoMaxResitCourses")} /></label>
          </div>
          <div style={row}>
            <label className="dash-sub" style={{ margin: 0 }}><input type="checkbox" checked={f.promoBlockIncomplete} onChange={tick("promoBlockIncomplete")} /> An Incomplete subject (missing score) holds the student back</label>
            <label className="dash-sub" style={{ margin: 0 }}><input type="checkbox" checked={f.promoRequireFinal} onChange={tick("promoRequireFinal")} /> Every subject must have a final approved result</label>
          </div>
          <p className="dash-sub" style={{ margin: "4px 0" }}>
            Used when you promote this programme's students from the department's bulk promotion. Use 0 failed subjects to require every subject to be passed. For these students the subjects replace the department's carried-courses limit; the minimum CGPA still applies, and you can still force a promotion or a hold for any student.
          </p>
        </>
      )}
      <button className="btn tiny" disabled={busy || (prof && (!catOk || !failedOk || !resitOk))}
        onClick={async () => {
          setBusy(true); setError(null); setNotice(null);
          try {
            const body = prof
              ? { scheme: f.scheme, catWeight: cat, subjectPassMark: num(f.subjectPassMark), courseFloor: num(f.courseFloor),
                  examMinPercent: num(f.examMinPercent), catMinPercent: num(f.catMinPercent), distinctionMark: num(f.distinctionMark),
                  promoMaxFailedSubjects: Number(f.promoMaxFailedSubjects), promoMaxResitCourses: num(f.promoMaxResitCourses),
                  promoBlockIncomplete: f.promoBlockIncomplete, promoRequireFinal: f.promoRequireFinal }
              : { scheme: f.scheme };
            await staffApi.programmeAssessmentSave(programme.programmeId, body);
            setNotice(`Saved the rules for ${programme.name}.`);
            onSaved();
          } catch (err) { setError(err.message); } finally { setBusy(false); }
        }}>{busy ? "Saving…" : "Save"}</button>
    </div>
  );
}

export default function ProgrammeAssessmentPanel({ departmentId, departmentName }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const load = useCallback(() => staffApi.assessmentProgrammes().then(setList).catch((err) => setError(err.message)), []);
  useEffect(() => { load(); }, [load, departmentId]);
  const mine = (list?.programmes || []).filter((p) => p.departmentId === departmentId);
  // Only shown to someone who can manage this department's programmes.
  if (list && mine.length === 0) return null;
  return (
    <CollapsibleSection title={`Assessment rules for programmes — ${departmentName || "this department"}`}
      subtitle="CAT and main exam weights, the pass mark, and the optional course floor and minimums. These apply to programmes switched to Professional.">
      {error && <p className="dash-error">{error}</p>}
      {notice && <p className="dash-notice">{notice}</p>}
      {!list ? <p className="dash-sub">Loading…</p> : mine.map((p) => (
        <ProgrammeForm key={[p.programmeId, p.scheme, p.catWeight, p.subjectPassMark, p.courseFloor, p.promoMaxFailedSubjects, p.promoMaxResitCourses, p.promoBlockIncomplete, p.promoRequireFinal].join("|")} programme={p} onSaved={load} setError={setError} setNotice={setNotice} />
      ))}
    </CollapsibleSection>
  );
}
