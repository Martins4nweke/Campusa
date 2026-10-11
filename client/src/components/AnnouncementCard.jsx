import "./Announcements.css";

// One announcement, as students and staff read it (2026-10-04): where it
// came from (course / department / faculty / whole university), the
// title and text, then the sender's role signature at the end -
// "From HOD, Computer Science" - with the person's name and date.

const SCOPE_LABELS = { course: "Course", department: "Department", faculty: "Faculty", institution: "University", admission: "Admissions" };
const AUDIENCE_LABELS = { students: "Students", staff: "Staff", both: "Students and staff" };

export function scopeChip(a) {
  if (a.scope === "platform") return "Varsitor platform";
  if (a.scope === "course" || !a.scope) return a.course_code || a.target || "Course";
  if (a.scope === "institution") return "Whole university";
  if (a.scope === "admission") return "Admissions";
  return a.target || SCOPE_LABELS[a.scope];
}

export default function AnnouncementCard({ a, isNew = false, showAudience = false, showName = true }) {
  const scope = a.scope || "course";
  return (
    <article className={`ann-card scope-${scope}`}>
      <header className="ann-card-head">
        <span className={`ann-scope scope-${scope}`}>{scopeChip(a)}</span>
        {showAudience && a.audience && <span className="ann-audience">To: {AUDIENCE_LABELS[a.audience] || a.audience}</span>}
        {isNew && <span className="ann-new">New</span>}
      </header>
      <h3 className="ann-title">{a.title}</h3>
      <div className="ann-body">{a.body}</div>
      <footer className="ann-sign">
        <strong>— {a.signature || "From Lecturer"}</strong>
        <span>
          {showName && a.posted_by ? `${a.posted_by} · ` : ""}
          {new Date(a.created_at).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
        </span>
      </footer>
    </article>
  );
}
