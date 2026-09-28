import Brand from "../components/Brand.jsx";
import "./Home.css";

// The platform's front door (see DECISIONS.md "Varsitor rename +
// homepage"). Used to be the exam-code entry screen itself — fine when
// this was a single-purpose proctoring tool, wrong now that the same
// platform also runs live classrooms, grading, and academic admin.
// Exam-code entry moved to /join; a direct staff-shared link
// (/j/:linkedCode) still skips this page entirely and goes straight to
// Join, so nothing changes for a student who clicks a link they were
// sent.
const FEATURES = [
  {
    title: "Live classroom, unlimited whiteboard",
    body: "Stream a lecture with a genuinely infinite, scrolling whiteboard and a fast, low-latency pen — never boxed into a fixed page, and recorded automatically so students can watch it back.",
  },
  {
    title: "Exam proctoring that actually watches",
    body: "Camera and screen monitored for the length of the exam, with automatic integrity flags an invigilator reviews — not just a locked-down browser.",
  },
  {
    title: "AI-assisted grading",
    body: "Build a question bank once and let AI grading handle the first pass on free-text answers, with every score still reviewable by staff before it's final.",
  },
  {
    title: "Academic admin, not just exams",
    body: "Courses, departments, and faculties with real role-based access — HOD, Dean, Registrar, Accounts, and Institution admin all see exactly their own slice.",
  },
  {
    title: "A student portal that keeps records",
    body: "Grades, past lecture recordings, and results in one place a student can sign into anytime — not just during an exam window.",
  },
  {
    title: "Everything, in one message inbox",
    body: "Course chat, exam chat, and direct messages surface as live notifications the moment they arrive — no refreshing to find out something needs your attention.",
  },
];

export default function Home() {
  return (
    <div className="home-shell">
      <header className="home-top">
        <Brand size={26} />
      </header>

      <section className="home-hero">
        <span className="eyebrow">Academic operations platform</span>
        <h1>Run exams, live classrooms, and academic admin in one place.</h1>
        <p className="home-lede">
          Varsitor started as an exam-invigilation tool and grew into the system an
          institution actually runs on — proctored exams, live teaching, grading, and the
          department-to-registrar chain of academic administration.
        </p>

        <div className="home-cta-row">
          <a className="btn primary" href="/staff/login">Staff &amp; institution sign in</a>
          <a className="btn" href="/student/login">Student sign in</a>
        </div>
        <p className="home-join-note">
          Have an exam code? <a href="/join">Join without an account →</a>
        </p>
      </section>

      <section className="home-features">
        <span className="eyebrow home-features-eyebrow">What's inside</span>
        <div className="home-feature-grid">
          {FEATURES.map((f) => (
            <div className="home-feature-tile" key={f.title}>
              <h3>{f.title}</h3>
              <p>{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="home-footer">
        <span>New to Varsitor? Your institution's coordinator can add you — reach out to them to get started.</span>
      </footer>
    </div>
  );
}
