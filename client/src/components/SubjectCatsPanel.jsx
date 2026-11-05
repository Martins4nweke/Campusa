import { useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";
import CollapsibleSection from "./CollapsibleSection.jsx";
import SubjectScores from "./SubjectScores.jsx";

// For a course lecturer: the CATs of their courses that belong to a Professional-programme subject. Shows
// nothing unless there is one. The CAT is entered here for the course; the main exam is the subject's.
// Closed by default (2026-11-05): the section opens with View, and each course's scores open with its own View.
export default function SubjectCatsPanel() {
  const [items, setItems] = useState(null);
  const [err, setErr] = useState(null);
  const [notice, setNotice] = useState(null);
  const [openKey, setOpenKey] = useState(null); // the one course whose scores are showing
  useEffect(() => { staffApi.subjectCats().then((r) => setItems(r.items)).catch(() => setItems([])); }, []);
  if (!items || items.length === 0) return null;
  return (
    <CollapsibleSection title={`Subject CATs for your courses (${items.length})`}
      subtitle="Courses that belong to a subject in a Professional programme (for example Anatomy). Enter each course's CAT here.">
      {err && <p className="dash-error">{err}</p>}
      {notice && <p className="dash-notice">{notice}</p>}
      {items.map((it) => {
        const key = `${it.offeringId}-${it.courseId}`;
        const open = openKey === key;
        return (
          <div key={key} style={{ marginBottom: 10 }}>
            <div className="row" style={{ gap: 8, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
              <span><b>{it.courseCode}</b> — {it.courseTitle} <span className="dash-sub">({it.subjectName}, {it.sessionName})</span></span>
              <button className="btn tiny" type="button" aria-expanded={open} onClick={() => setOpenKey(open ? null : key)}>{open ? "Hide" : "View"}</button>
            </div>
            {open && (
              <SubjectScores
                offering={{ id: it.offeringId, catParts: it.parts, parts: [], courses: [{ id: it.courseId, code: it.courseCode }] }}
                onlyCourseId={it.courseId} setError={setErr} setNotice={setNotice} />
            )}
          </div>
        );
      })}
    </CollapsibleSection>
  );
}
