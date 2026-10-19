import { useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";
import CollapsibleSection from "./CollapsibleSection.jsx";
import SubjectScores from "./SubjectScores.jsx";

// For a course lecturer: the CATs of their courses that belong to a Professional-programme subject. Shows
// nothing unless there is one. The CAT is entered here for the course; the main exam is the subject's.
export default function SubjectCatsPanel() {
  const [items, setItems] = useState(null);
  const [err, setErr] = useState(null);
  const [notice, setNotice] = useState(null);
  useEffect(() => { staffApi.subjectCats().then((r) => setItems(r.items)).catch(() => setItems([])); }, []);
  if (!items || items.length === 0) return null;
  return (
    <CollapsibleSection title={`Subject CATs for your courses (${items.length})`}
      subtitle="Courses that belong to a subject in a Professional programme (for example Anatomy). Enter each course's CAT here." defaultOpen={items.some((i) => i.isCurrent)}>
      {err && <p className="dash-error">{err}</p>}
      {notice && <p className="dash-notice">{notice}</p>}
      {items.map((it) => (
        <div key={`${it.offeringId}-${it.courseId}`} style={{ marginBottom: 10 }}>
          <b>{it.courseCode}</b> — {it.courseTitle} <span className="dash-sub">({it.subjectName}, {it.sessionName})</span>
          <SubjectScores
            offering={{ id: it.offeringId, catParts: it.parts, parts: [], courses: [{ id: it.courseId, code: it.courseCode }] }}
            onlyCourseId={it.courseId} setError={setErr} setNotice={setNotice} />
        </div>
      ))}
    </CollapsibleSection>
  );
}
