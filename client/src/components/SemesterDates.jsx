import { useCallback, useEffect, useState } from "react";
import { deliveryApi } from "../lib/deliveryApi.js";
import "./InClass.css";
import "./Delivery.css";

// Lecture delivery (2026-11-16, part 2): semester start, end and break weeks. scope "institution" = the institution
// admin's dates for everyone; scope "department" = an HOD's own dates for the department (or use the institution's),
// plus the department's location-check switch.
const weekCount = (a, b) => (a && b && b >= a ? Math.ceil(((Date.parse(b) - Date.parse(a)) / 86400000 + 1) / 7) : 0);
const fmt = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "");

export default function SemesterDates({ scope = "institution", departmentId, onSaved }) {
  const [data, setData] = useState(null);
  const [sessionId, setSessionId] = useState("");
  const [term, setTerm] = useState(null);
  const [own, setOwn] = useState(false);
  const [form, setForm] = useState({ startsOn: "", endsOn: "", breakWeeks: [] });
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (sid, t) => {
    try {
      const r = await deliveryApi.calendar({ sessionId: sid, term: t, departmentId: scope === "department" ? departmentId : undefined });
      setData(r);
      setSessionId(r.session?.id || "");
      setTerm(r.term || "");
      const mine = scope === "department" ? r.department : r.institution;
      setOwn(!!mine);
      const base = mine || r.effective;
      setForm({ startsOn: base?.startsOn || "", endsOn: base?.endsOn || "", breakWeeks: base?.breakWeeks || [] });
      setErr("");
    } catch (e) {
      setErr(e.message);
    }
  }, [scope, departmentId]);
  useEffect(() => {
    load();
  }, [load]);

  const total = weekCount(form.startsOn, form.endsOn);
  const canEdit = scope === "department" ? data?.canEditDepartment : data?.canEditInstitution;

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    setNote("");
    try {
      await deliveryApi.saveCalendar({ scope, departmentId, sessionId, term, ...form });
      setNote("Saved.");
      await load(sessionId, term);
      onSaved?.();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }
  async function useInstitution() {
    if (!window.confirm("Use the institution's semester dates for this department again?")) return;
    try {
      await deliveryApi.saveCalendar({ scope: "department", departmentId, sessionId, term, remove: true });
      await load(sessionId, term);
      onSaved?.();
    } catch (e) {
      setErr(e.message);
    }
  }
  async function toggleLocation() {
    try {
      const r = await deliveryApi.setLocationCheck(departmentId, !data.locationCheck);
      setData((d) => ({ ...d, locationCheck: r.locationCheck }));
    } catch (e) {
      setErr(e.message);
    }
  }

  if (!data) return <div className="card builder-card">{err ? <div className="error-box">{err}</div> : <p className="dash-sub">Loading...</p>}</div>;
  if (!data.sessions.length) return <div className="card builder-card"><span className="eyebrow">Semester dates</span><p className="dash-sub">Add an academic session first.</p></div>;

  const inst = data.institution;
  const showForm = scope === "institution" || own;
  return (
    <div className="card builder-card dl-dates">
      <span className="eyebrow">Semester dates</span>
      <p className="dash-sub" style={{ margin: "2px 0 8px" }}>
        {scope === "institution"
          ? "Used to work out how many lecture hours each course should have delivered. Departments can set their own."
          : "Set by the institution admin. You can set different dates for your department."}
      </p>
      <div className="ic-when">
        <label>Session
          <select value={sessionId} onChange={(e) => load(e.target.value, "")}>
            {data.sessions.map((s) => <option key={s.id} value={s.id}>{s.name}{s.isCurrent ? " (current)" : ""}</option>)}
          </select>
        </label>
        <label>Semester
          <input value={term ?? ""} placeholder="First" onChange={(e) => setTerm(e.target.value)} onBlur={() => load(sessionId, term)} />
        </label>
      </div>

      {scope === "department" && !own && (
        <div className="dl-inherit">
          <span>{inst ? <>Using the institution's dates: <strong>{fmt(inst.startsOn)} to {fmt(inst.endsOn)}</strong>{inst.breakWeeks.length ? `, breaks in week ${inst.breakWeeks.map((b) => b.week).join(", ")}` : ""}.</> : "The institution admin has not set dates for this semester yet."}</span>
          {canEdit && <button className="btn tiny" type="button" onClick={() => setOwn(true)}>Set our own dates</button>}
        </div>
      )}

      {showForm && (
        <form onSubmit={save} className="ic-form" style={{ marginTop: 8 }}>
          <div className="ic-when">
            <label>Starts<input type="date" value={form.startsOn} disabled={!canEdit} onChange={(e) => setForm({ ...form, startsOn: e.target.value })} required /></label>
            <label>Ends<input type="date" value={form.endsOn} min={form.startsOn} disabled={!canEdit} onChange={(e) => setForm({ ...form, endsOn: e.target.value })} required /></label>
          </div>
          {total > 0 && <span className="dash-sub" style={{ margin: 0 }}>{total} weeks, {total - form.breakWeeks.length} teaching weeks.</span>}
          <div>
            <span className="dash-sub" style={{ margin: 0 }}>Break weeks (no lectures expected)</span>
            <div className="dl-breaks">
              {form.breakWeeks.map((b, i) => (
                <span key={i} className="dl-break">
                  Week
                  <input type="number" min="1" max={total || 40} value={b.week} disabled={!canEdit} aria-label="Break week number" onChange={(e) => setForm({ ...form, breakWeeks: form.breakWeeks.map((x, j) => (j === i ? { ...x, week: e.target.value } : x)) })} />
                  <input value={b.label} placeholder="Mid-semester" disabled={!canEdit} aria-label="What the break is" onChange={(e) => setForm({ ...form, breakWeeks: form.breakWeeks.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
                  {canEdit && <button type="button" className="ic-link" aria-label="Remove this break week" onClick={() => setForm({ ...form, breakWeeks: form.breakWeeks.filter((_, j) => j !== i) })}>✕</button>}
                </span>
              ))}
              {canEdit && <button type="button" className="ic-link" onClick={() => setForm({ ...form, breakWeeks: [...form.breakWeeks, { week: "", label: "" }] })}>+ add a break week</button>}
            </div>
          </div>
          {err && <div className="error-box" role="alert">{err}</div>}
          {note && <p className="dash-notice" style={{ margin: 0 }}>{note}</p>}
          {canEdit && (
            <div className="ic-actions">
              <button className="btn primary" disabled={busy}>{busy ? "Saving..." : "Save dates"}</button>
              {scope === "department" && own && data.department && <button className="btn" type="button" onClick={useInstitution}>Use the institution's dates</button>}
              {scope === "department" && own && !data.department && <button className="btn" type="button" onClick={() => setOwn(false)}>Cancel</button>}
            </div>
          )}
        </form>
      )}
      {!showForm && err && <div className="error-box" role="alert">{err}</div>}

      {scope === "department" && (
        <div className="dl-loc">
          <div>
            <strong>Location check for check-ins: {data.locationCheck ? "On" : "Off"}</strong>
            <div className="dash-sub" style={{ margin: 0 }}>
              On for every department unless you turn it off. The lecturer's phone records where the class is when they press Start, and students must be within about 200 m to check in. A lecturer can skip it for one lecture (for a room where phones get no location). Students whose phones won't share their location are told to ask the lecturer to tick them.
            </div>
          </div>
          {data.canEditDepartment && <button className="btn" type="button" onClick={toggleLocation}>{data.locationCheck ? "Turn off" : "Turn on"}</button>}
        </div>
      )}
    </div>
  );
}
