import { useEffect, useState } from "react";
import Brand from "../components/Brand.jsx";
import { api } from "../lib/api.js";
import "./Home.css";

// The platform's front door. 2026-10-06: redesigned (deep-green hero, torn-paper
// photo frames, solution cards, FAQ) and the price list was removed - an
// institution now asks for a quote, worked out from its number of staff, number
// of students and mode of learning (hybrid or fully online). The request is
// emailed through routes/demoRequest.js.
//
// PHOTOS: put your licensed photos in client/public/images/home/ using the file
// names below. Until a photo is added, its frame shows a decorative panel.
const PHOTOS = {
  hero: "/images/home/hero.jpg", // a student studying / on a laptop, landscape or portrait
  learners: "/images/home/students-1.jpg", // a group of students laughing or working together
  campus: "/images/home/students-2.jpg", // students on campus, or a lecturer teaching
  lecturer: "/images/home/lecturer.jpg", // a lecturer or invigilator at a laptop
};

const SOLUTIONS = [
  {
    tag: "Teach",
    title: "Live classroom, unlimited whiteboard",
    body: "Stream a lecture with a genuinely infinite, scrolling whiteboard and a fast pen. Lectures are recorded so students can watch them back.",
    tone: "lav",
  },
  {
    tag: "Visualise",
    title: "A live 3D lab for the whole class",
    body: "Open a 3D model in your lecture and show it to every student at once: rotate it, highlight a structure, trace a nerve, play a movement. Anatomy and physiotherapy first, with more subjects on the way.",
    tone: "mint",
  },
  {
    tag: "Connect",
    title: "Notes that talk to the 3D",
    body: "Share a PDF or Word note, tap a sentence and the matching 3D view appears. Tap the model and it finds the place in your note. Students follow along without anything to set up.",
    tone: "sand",
  },
  {
    tag: "Engage",
    title: "Quick quizzes on the model",
    body: "Light up a structure and ask the class what it is, or describe a patient and ask which nerve is injured. Students answer on their phones and you see the results as they come in.",
    tone: "lav",
  },
  {
    tag: "Meet",
    title: "Staff meetings by voice, for hundreds",
    body: "Start an audio meeting for a department, a faculty or the whole school and send a link. Guests join with just a name, the host can admit people one by one, mute everyone, and raise-hand keeps it orderly.",
    tone: "mint",
  },
  {
    tag: "Review",
    title: "Kraist PDF Editor, for papers and proofs",
    body: "Comment on, sign and save peer-review papers and galley proofs in your browser with Kraist PDF Editor. Your PDFs never leave your computer, and it comes with the plan.",
    tone: "lav",
  },
  {
    tag: "Study",
    title: "Ossevia, for anyone",
    body: "A student or lecturer who is not on Varsitor can use the 3D lab with their own notes, and lecturers can teach a live class that students join free with a link. Plans start at $4 a month.",
    tone: "sand",
  },
  {
    tag: "Examine",
    title: "Exam proctoring that actually watches",
    body: "Camera and screen are monitored for the length of the exam, with integrity flags a person reviews - not just a locked-down browser.",
    tone: "sand",
  },
  {
    tag: "Grade",
    title: "AI-assisted grading, humans in charge",
    body: "Build a question bank once and let AI take the first pass on free-text answers. Every score stays reviewable by staff before it is final.",
    tone: "mint",
  },
  {
    tag: "Collaborate",
    title: "Co-lecturing and co-grading",
    body: "A course coordinator adds co-lecturers and invigilators to teach, proctor and grade alongside them on the same roster and queue.",
    tone: "sand",
  },
  {
    tag: "Administer",
    title: "Academic admin, not just exams",
    body: "Courses, departments and faculties with real role-based access. HOD, Dean, Registrar, Accounts and Institution admin each see their own slice.",
    tone: "lav",
  },
  {
    tag: "Learn",
    title: "A student portal that keeps records",
    body: "Grades, lecture recordings and results in one place a student can sign into any time - not only during an exam window.",
    tone: "mint",
  },
];

// Varsitor Tools (2026-11-27), shown on /about. Keep in step with the tiles in pages/Tools.jsx.
const TOOLS = [
  { tag: "3D lab", title: "Ossevia", body: "A live 3D medical lab. Lecturers prepare and teach with it; students open it inside their portal without a second sign-in." },
  { tag: "Schedule", title: "Timetable", body: "Course outlines, lecturer allocation and a department timetable for each programme, with clashes checked across every timetable a lecturer teaches on." },
  { tag: "Review", title: "Jesse", body: "A review workspace for systematic and scoping reviews: duplicates, title/abstract and full-text screening, agreement (kappa), PRISMA, data harmonisation and analysis." },
  { tag: "Trials", title: "Msiri", body: "Randomisation for clinical trials: random sequence generation and allocation concealment, cited as Msiri version 1.0." },
  { tag: "Plan", title: "Study planner", body: "Study design, sample size and power (Innokoye) and a statistical plan, each with its justification and wording for a proposal or manuscript." },
  { tag: "Publish", title: "Manuscript checker & Journal finder", body: "Check a manuscript against a journal's author guidelines, and find journals that suit your topic." },
  { tag: "References", title: "Sam", body: "Checks that each reference is real, that its details are right, and that it has not been retracted." },
  { tag: "Thesis", title: "Thesis checker", body: "Checks a thesis against the department's own format rules; the PG coordinator confirms final submissions." },
  { tag: "PDF", title: "Kraist PDF Editor", body: "Edit, annotate and sign PDFs in your browser, for papers, proofs and forms." },
];

// Prices in US dollars (2026-11-01). One place to edit: the cards below are built from this list. Keep it the same as
// the server's plan list (server/src/lib/plans.js and pricing.js). Academy and above include the Suite (Ossevia, staff
// meetings and Kraist PDF Editor); the Department plans can add it for the price in `suite`.
const PLAN_CARDS = [
  { name: "Department", staff: 15, students: "100", hours: "120", ai: "300", monthly: 59, annual: 570, suite: [25, 240] },
  { name: "Department Plus", staff: 30, students: "250", hours: "250", ai: "500", monthly: 122, annual: 1170, suite: [45, 430] },
  { name: "Department Max", staff: 60, students: "500", hours: "400", ai: "1,000", monthly: 199, annual: 1910, suite: [80, 770] },
  { name: "Academy", staff: 120, students: "1,000", hours: "600", ai: "1,500", monthly: 299, annual: 2880, featured: true },
  { name: "Campus", staff: 250, students: "Unlimited", hours: "1,000", ai: "2,500", monthly: 499, annual: 4800 },
  { name: "University", staff: 500, students: "Unlimited", hours: "2,000", ai: "4,000", monthly: 899, annual: 8640 },
  { name: "University Max", staff: 2000, students: "Unlimited", hours: "Quoted", ai: "Quoted", monthly: 1899, annual: 18200 },
];
const STUDY_URL = "https://divinetech-medvr.vercel.app";
const money = (n) => `$${Number(n).toLocaleString()}`;

function Pricing() {
  const [yearly, setYearly] = useState(true);
  return (
    <section className="vp" id="pricing">
      <span className="kicker light">Pricing</span>
      <h2 className="display light">Clear prices that grow with your institution.</h2>
      <p className="vp-lede">
        Each plan covers the number of staff and students shown, and you can change plan whenever you grow.
        Academy and above include the whole Suite: the live 3D lab (Ossevia), staff meetings and Kraist PDF Editor.
      </p>
      <div className="vp-toggle" role="tablist" aria-label="Billing period">
        <button type="button" className={!yearly ? "on" : ""} onClick={() => setYearly(false)}>Monthly</button>
        <button type="button" className={yearly ? "on" : ""} onClick={() => setYearly(true)}>Yearly <small>save about 20%</small></button>
      </div>
      <div className="vp-grid">
        {PLAN_CARDS.map((p) => (
          <article className={`vp-card${p.featured ? " featured" : ""}`} key={p.name}>
            {p.featured && <span className="vp-flag">Most chosen</span>}
            <h3>{p.name}</h3>
            <div className="vp-price">
              <span className="vp-amount">{money(yearly ? p.annual : p.monthly)}</span>
              <span className="vp-per">/ {yearly ? "year" : "month"}</span>
            </div>
            <ul>
              <li>Up to {p.staff.toLocaleString()} staff</li>
              <li>{p.students === "Unlimited" ? "Unlimited students" : `${p.students} students`}</li>
              <li>{p.hours === "Quoted" ? "Live lecture hours sized to you" : `${p.hours} hours of online live lectures a month`}</li>
              <li>{p.ai === "Quoted" ? "AI marking sized to you" : `${p.ai} AI-marked exams a month`}</li>
              <li>{p.suite ? `Suite add-on: ${money(yearly ? p.suite[1] : p.suite[0])} ${yearly ? "a year" : "a month"}` : "Suite included"}</li>
            </ul>
            <a href="#quote" className="btn-solid small">Request a quote</a>
          </article>
        ))}
      </div>
      <div className="vp-extra">
        <div>
          <h3>Enterprise</h3>
          <p>More than 2,000 staff or 20,000 students, several campuses, or special needs? We quote for you.</p>
        </div>
        <div>
          <h3>Need more staff?</h3>
          <p>Add staff to any plan: $1.00 per staff a month up to 500 more, then $0.70.</p>
        </div>
        <div>
          <h3>Just you?</h3>
          <p>
            Lecturers: $12 a month or $115 a year, with the whole Suite. Students: $4 a month or $38 a year for the 3D lab.
            Both start with 14 days free. <a href={STUDY_URL}>See Ossevia</a>.
          </p>
        </div>
      </div>
      <p className="vp-fine">Prices are in US dollars. Card payment is being switched on; until then, pay by bank transfer through your quote.</p>
    </section>
  );
}

const STAGES = [
  {
    label: "Stage 1",
    title: "Teach & examine",
    body: "Lecturers, courses, live classrooms, proctored exams and grading. No admissions office or results chain required to start.",
  },
  {
    label: "Stage 2",
    title: "Add one department",
    body: "A single pilot department brings in an HOD and a formal results-approval chain. CGPA and transcripts activate for that department.",
  },
  {
    label: "Stage 3",
    title: "Full institution",
    body: "Registrar-run admissions, Accounts-confirmed fees, Dean and Exams & Records sign-off, graduation and institution-wide reporting.",
  },
];

const TRUST = [
  "Two-step sign-in for staff",
  "Private, time-limited file links",
  "Data held in Europe (Frankfurt and Ireland)",
  "Built around POPIA and NDPA principles",
];

const HOW = [
  { n: "1", title: "Tell us about your institution", body: "How many staff, how many students, and whether you teach hybrid or fully online." },
  { n: "2", title: "We prepare your quote", body: "Sized to your institution and to the stage you want to start at, and sent to your email." },
  { n: "3", title: "Start with a pilot", body: "Begin with one department, see it working, then grow into a full institution at your pace." },
];

const FAQ = [
  {
    q: "What does Varsitor do?",
    a: "Varsitor brings proctored exams, live classrooms with recordings, grading, academic administration and a student portal into one platform, with role-based access for every office in a university.",
  },
  {
    q: "What does the Suite include?",
    a: "The Suite is three tools that come with Academy and above: the live 3D lab (Ossevia) with notes and quizzes, staff audio meetings for hundreds of people, and the Kraist PDF Editor for papers and proofs. On a Department plan you can add it for a small monthly fee.",
  },
  {
    q: "How is the price worked out?",
    a: "Pick a plan by the number of staff and students you have; the prices are on this page in US dollars, monthly or yearly. For a larger institution, or a mix that does not fit a plan, fill in the quote form and we will reply by email, usually within a day or two.",
  },
  {
    q: "Can we start small?",
    a: "Yes. Many institutions begin with the course, classroom and exam modules, or with a single pilot department, and add formal academic administration later without re-platforming.",
  },
  {
    q: "Does it work for hybrid and fully online teaching?",
    a: "Both. Lecturers teach live and record lectures, students take proctored exams remotely after a device check, and staff monitor and grade from their dashboards.",
  },
  {
    q: "Where is our data kept and how is it protected?",
    a: "The server runs in Frankfurt and the database and files are held in Ireland. Passwords are stored as one-way hashes, staff can turn on two-step sign-in, files open only through private time-limited links, and administrative actions are logged. A security and privacy overview is available on request.",
  },
  {
    q: "Does it work on a phone?",
    a: "Yes. Varsitor runs in the browser on computers and phones, and can be installed to the home screen like an app.",
  },
];

const CONTACT = {
  person: "Pamela Ukeoma",
  emails: ["info@divinetech.Africa", "pamelaukeoma@gmail.com"],
  phone: "+234 703 354 8032",
  address: "Plot 32 No. 5-1-Cliff Avenue, Eke Layout Ugbene 2, Trans-Ekulu, Enugu, Nigeria",
};

const STAFF_RANGES = [
  ["1-25", "1 - 25 staff"],
  ["26-100", "26 - 100 staff"],
  ["101-300", "101 - 300 staff"],
  ["301-1000", "301 - 1,000 staff"],
  ["1000+", "More than 1,000 staff"],
];

// A photo in a torn-paper frame. If the file is not there yet, a decorative
// panel is shown instead so the page never looks broken.
function Photo({ src, alt, className = "", children }) {
  const [missing, setMissing] = useState(false);
  return (
    <div className={`torn ${className}`}>
      {!missing ? (
        <img src={src} alt={alt} loading="lazy" onError={() => setMissing(true)} />
      ) : (
        <div className="torn-fallback" role="img" aria-label={alt}>
          <svg viewBox="0 0 120 120" width="96" height="96" fill="none" aria-hidden="true">
            <circle cx="60" cy="60" r="56" stroke="currentColor" strokeWidth="2" opacity=".35" />
            <path d="M24 52 60 36l36 16-36 16-36-16Z" fill="currentColor" opacity=".9" />
            <path d="M42 62v14c0 6 8 12 18 12s18-6 18-12V62L60 70 42 62Z" fill="currentColor" opacity=".6" />
          </svg>
        </div>
      )}
      {children}
    </div>
  );
}

function Chip({ icon, children, className = "" }) {
  return (
    <div className={`chip ${className}`}>
      <span className="chip-icon" aria-hidden="true">{icon}</span>
      {children}
    </div>
  );
}

function QuoteForm() {
  const [form, setForm] = useState({
    name: "", email: "", institutionName: "", role: "", country: "",
    staffRange: "", studentCount: "", learningMode: "", message: "", website: "",
  });
  const [status, setStatus] = useState("idle"); // idle | sending | sent | error
  const [error, setError] = useState("");

  const update = (field, value) => setForm((f) => ({ ...f, [field]: value }));

  async function onSubmit(e) {
    e.preventDefault();
    if (!form.name || !form.email || !form.institutionName) {
      setStatus("error");
      setError("Please fill in your name, email and institution.");
      return;
    }
    if (!form.staffRange) { setStatus("error"); setError("Please choose how many staff your institution has."); return; }
    if (!form.studentCount || Number(String(form.studentCount).replace(/[,\s]/g, "")) < 1) { setStatus("error"); setError("Please enter the approximate number of students."); return; }
    if (!form.learningMode) { setStatus("error"); setError("Please choose hybrid or fully online."); return; }
    setStatus("sending");
    setError("");
    try {
      await api.demoRequest({ ...form, requestType: "quote" });
      setStatus("sent");
    } catch (err) {
      setStatus("error");
      setError(err.message || "Something went wrong - please try again.");
    }
  }

  if (status === "sent") {
    return (
      <div className="quote-sent">
        <h3>Request received.</h3>
        <p>
          Thank you. We will prepare your quote and email it to <strong>{form.email}</strong>, usually within one business day.
          A confirmation is on its way to your inbox.
        </p>
      </div>
    );
  }

  return (
    <form className="quote-form" onSubmit={onSubmit} noValidate>
      <div className="quote-row">
        <label>
          Full name
          <input value={form.name} onChange={(e) => update("name", e.target.value)} placeholder="Your name" autoComplete="name" />
        </label>
        <label>
          Work email
          <input type="email" value={form.email} onChange={(e) => update("email", e.target.value)} placeholder="you@institution.edu" autoComplete="email" />
        </label>
      </div>
      <div className="quote-row">
        <label>
          Institution
          <input value={form.institutionName} onChange={(e) => update("institutionName", e.target.value)} placeholder="Institution name" />
        </label>
        <label>
          Country <span className="optional">(optional)</span>
          <input value={form.country} onChange={(e) => update("country", e.target.value)} placeholder="e.g. Nigeria" autoComplete="country-name" />
        </label>
      </div>
      <div className="quote-row">
        <label>
          Your role <span className="optional">(optional)</span>
          <input value={form.role} onChange={(e) => update("role", e.target.value)} placeholder="e.g. Registrar, IT Director" />
        </label>
        <label>
          Number of staff
          <select value={form.staffRange} onChange={(e) => update("staffRange", e.target.value)}>
            <option value="">Choose a range</option>
            {STAFF_RANGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>
      <label>
        Approximate number of students
        <input
          inputMode="numeric"
          value={form.studentCount}
          onChange={(e) => update("studentCount", e.target.value.replace(/[^\d,]/g, ""))}
          placeholder="e.g. 3,500"
        />
      </label>

      <fieldset className="quote-mode">
        <legend>Mode of learning</legend>
        <label className={`mode-card${form.learningMode === "hybrid" ? " on" : ""}`}>
          <input type="radio" name="mode" value="hybrid" checked={form.learningMode === "hybrid"} onChange={() => update("learningMode", "hybrid")} />
          <span className="mode-title">Hybrid</span>
          <span className="mode-sub">Campus teaching plus online classes and exams</span>
        </label>
        <label className={`mode-card${form.learningMode === "online" ? " on" : ""}`}>
          <input type="radio" name="mode" value="online" checked={form.learningMode === "online"} onChange={() => update("learningMode", "online")} />
          <span className="mode-title">Fully online</span>
          <span className="mode-sub">Teaching, exams and administration all online</span>
        </label>
      </fieldset>

      <label>
        Anything else we should know? <span className="optional">(optional)</span>
        <textarea rows={3} value={form.message} onChange={(e) => update("message", e.target.value)} placeholder="A pilot for one department, exam-only proctoring, a full rollout..." />
      </label>
      {/* Honeypot - hidden from real visitors; a bot that fills every field fills this too. */}
      <label className="quote-honeypot" aria-hidden="true">
        Website
        <input tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => update("website", e.target.value)} />
      </label>

      {status === "error" && <p className="quote-error" role="alert">{error}</p>}

      <button className="btn-solid" type="submit" disabled={status === "sending"}>
        {status === "sending" ? "Sending..." : "Request a quote"}
      </button>
      <p className="quote-fine">We use these details only to prepare your quote and reply to you.</p>
    </form>
  );
}

// Videos the platform admin chose for the home page ("Show on the home page" in Platform admin -> Tutorial
// videos): showcase videos for universities considering Varsitor. Applicant how-tos ("Public") stay on the help
// and apply pages. The section and its menu link appear only when at least one is chosen.
const API_BASE = import.meta.env.VITE_API_URL || "/api";
function usePublicVideos() {
  const [videos, setVideos] = useState([]);
  useEffect(() => {
    let alive = true;
    fetch(`${API_BASE}/public/home-videos`)
      .then((r) => (r.ok ? r.json() : { tutorials: [] }))
      .then((d) => alive && setVideos(d.tutorials || []))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return videos;
}

function HomeVideos({ videos }) {
  const [openId, setOpenId] = useState(null);
  if (!videos.length) return null;
  return (
    <section className="videos" id="videos">
      <span className="kicker">See it in action</span>
      <h2 className="display">Watch how it works.</h2>
      <p className="section-lede">Short videos that walk through Varsitor, step by step.</p>
      <div className="video-grid">
        {videos.map((t) => {
          const open = openId === t.id;
          return (
            <article className={`video-card${open ? " open" : ""}`} key={t.id}>
              {t.topic && <span className="solution-tag">{t.topic}</span>}
              <h3>{t.title}</h3>
              {t.description && <p>{t.description}</p>}
              {open ? (
                <div className="video-player">
                  {t.kind === "file" && t.url && <video controls autoPlay preload="metadata" src={t.url} />}
                  {t.kind === "link" && t.embedUrl && (
                    <div className="video-embed">
                      <iframe src={t.embedUrl} title={t.title} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen />
                    </div>
                  )}
                  {t.kind === "link" && !t.embedUrl && t.url && (
                    <a className="btn-solid small" href={t.url} target="_blank" rel="noopener noreferrer">Open video</a>
                  )}
                  {!t.url && <p>This video can't be played right now. Try again shortly.</p>}
                  <button type="button" className="video-close" onClick={() => setOpenId(null)}>Close</button>
                </div>
              ) : (
                <button type="button" className="btn-solid small" onClick={() => setOpenId(t.id)}>▶ Watch</button>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

export default function Home() {
  const videos = usePublicVideos();
  return (
    <div className="home-shell">
      <header className="home-top">
        <div className="home-top-inner">
          <Brand size={26} />
          <nav className="home-nav" aria-label="Main">
            <a href="#solutions">Solutions</a>
            <a href="#tools">Tools</a>
            {videos.length > 0 && <a href="#videos">How-to videos</a>}
            <a href="#pricing">Pricing</a>
            <a href="#stages">How to start</a>
            <a href="#faq">Questions</a>
            <a href="/staff/login" className="home-nav-signin">Staff sign in</a>
            <a href="/student/login" className="home-nav-signin">Student sign in</a>
            <a href="#quote" className="btn-solid small">Request a quote</a>
          </nav>
        </div>
      </header>

      <section className="hero">
        <div className="hero-inner">
          <div className="hero-copy">
            <span className="hero-eyebrow">Varsitor</span>
            <h1>Where great teaching, fair exams and academic records come together.</h1>
            <p>
              Varsitor began as an exam-invigilation tool and grew into the platform an
              institution runs on: proctored exams, live teaching, grading, and the
              department-to-registrar chain of academic administration.
            </p>
            <div className="hero-cta">
              <a className="btn-light" href="#quote">Request a quote</a>
              <a className="btn-ghost" href="/staff/login">Staff &amp; institution sign in</a>
              <a className="btn-ghost" href="/student/login">Student sign in</a>
            </div>
            <p className="hero-join">
              Have an exam code? <a href="/join">Join without an account →</a>
            </p>
          </div>
          <div className="hero-art">
            <Photo src={PHOTOS.hero} alt="A student studying with headphones" className="hero-photo tone-orange">
              <Chip className="chip-a" icon="◔">Live classroom</Chip>
              <Chip className="chip-b" icon="✓">Exam integrity checked</Chip>
            </Photo>
          </div>
        </div>
      </section>

      <section className="trust" aria-label="Trust">
        <ul>
          {TRUST.map((t) => (
            <li key={t}><span aria-hidden="true">✓</span>{t}</li>
          ))}
        </ul>
      </section>

      <section className="solutions" id="solutions">
        <span className="kicker">Our solutions</span>
        <h2 className="display">Each tool built around the learner.</h2>
        <p className="section-lede">
          Different tools, one purpose: make teaching and learning better. They are built to work
          together, and to work for the people inside them.
        </p>
        <div className="solution-grid">
          {SOLUTIONS.map((s) => (
            <article className={`solution-card tone-${s.tone}`} key={s.title}>
              <span className="solution-tag">{s.tag}</span>
              <h3>{s.title}</h3>
              <p>{s.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="solutions" id="tools">
        <span className="kicker">Varsitor Tools</span>
        <h2 className="display">Tools for research, teaching and records.</h2>
        <p className="section-lede">
          Every tool is open to staff and students on Varsitor, inside the same sign-in.
        </p>
        <div className="solution-grid">
          {TOOLS.map((t, i) => (
            <article className={`solution-card tone-${["mint", "sand", "lav"][i % 3]}`} key={t.title}>
              <span className="solution-tag">{t.tag}</span>
              <h3>{t.title}</h3>
              <p>{t.body}</p>
            </article>
          ))}
        </div>
      </section>

      <HomeVideos videos={videos} />

      <section className="stages" id="stages">
        <span className="kicker">Adopt it in stages</span>
        <h2 className="display">Start where you are. Grow when you are ready.</h2>
        <p className="section-lede">
          An institution can begin with only the course, classroom and exam modules, and layer in
          formal academic administration later, department by department.
        </p>
        <ol className="stage-row">
          {STAGES.map((s) => (
            <li className="stage-card" key={s.label}>
              <span className="stage-label">{s.label}</span>
              <h3>{s.title}</h3>
              <p>{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <Pricing />

      <section className="community">
        <div className="community-photos">
          <Photo src={PHOTOS.learners} alt="Students laughing together over their work" className="community-photo tone-lav" />
          <Photo src={PHOTOS.campus} alt="Students and a lecturer on campus" className="community-photo small tone-green" />
        </div>
        <div className="community-copy">
          <span className="kicker">Made for real campuses</span>
          <h2 className="display">Built for how African universities actually work.</h2>
          <ul className="community-list">
            <li>Runs in the browser on phones and computers, and installs to the home screen.</li>
            <li>Exam sessions ride out a dropped connection and pick up where the student left off.</li>
            <li>Every office, from lecturer to Registrar, sees only what its job needs.</li>
            <li>Answer records stay as the academic record, under your own exam-script policy.</li>
          </ul>
        </div>
      </section>

      <section className="quote" id="quote">
        <div className="quote-intro">
          <span className="kicker light">Get a quote</span>
          <h2 className="display light">A quote built around your institution.</h2>
          <p>
            The prices above are a guide. For your exact quote we look at the number of staff, the number of
            students and your mode of learning, then send it to your email.
          </p>
          <ol className="how-steps">
            {HOW.map((h) => (
              <li key={h.n}>
                <span className="how-n">{h.n}</span>
                <div>
                  <strong>{h.title}</strong>
                  <p>{h.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <div className="quote-card">
          <h3>Request a quote</h3>
          <QuoteForm />
        </div>
      </section>

      <section className="faq" id="faq">
        <h2 className="display center">Questions, answered.</h2>
        <div className="faq-list">
          {FAQ.map((f) => (
            <details key={f.q}>
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="contact" id="contact">
        <h2 className="display small">See what's possible.</h2>
        <div className="contact-grid">
          <div>
            <div className="contact-label">Contact</div>
            <span>{CONTACT.person}</span>
          </div>
          <div>
            <div className="contact-label">Email</div>
            {CONTACT.emails.map((e) => (
              <div key={e}><a href={`mailto:${e}`}>{e}</a></div>
            ))}
          </div>
          <div>
            <div className="contact-label">Phone</div>
            <a href={`tel:${CONTACT.phone.replace(/\s+/g, "")}`}>{CONTACT.phone}</a>
          </div>
          <div>
            <div className="contact-label">Address</div>
            <span>{CONTACT.address}</span>
          </div>
        </div>
        <a className="btn-solid" href="#quote">Request a quote</a>
      </section>

      <footer className="home-footer">
        <span>New to Varsitor? Your institution's coordinator can add you - reach out to them to get started.</span>
      </footer>
    </div>
  );
}
