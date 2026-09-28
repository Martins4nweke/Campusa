import { useState } from "react";
import Brand from "../components/Brand.jsx";
import { api } from "../lib/api.js";
import "./Home.css";

// The platform's front door (see DECISIONS.md "Varsitor rename +
// homepage", and "Homepage: marketing, pricing, demo requests"). Grew
// from a plain feature list into a real marketing/pilot page once the
// platform started being pitched to institutions rather than just
// linked to existing users — pricing, the pilot path, and a working
// demo-request form (see routes/demoRequest.js) all needed a home
// somewhere, and this is the page that already exists for that job.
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
    title: "Co-lecturing and co-grading",
    body: "A course coordinator can add co-lecturers and invigilators to teach, proctor, and grade alongside them — shared visibility over the same roster, exam, and grading queue.",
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
];

const STAGES = [
  {
    label: "Stage 1",
    title: "Teach & examine",
    body: "Lecturers, courses, live classrooms, proctored exams, and grading. No admissions office or results chain required to start.",
  },
  {
    label: "Stage 2",
    title: "Add one department",
    body: "A single pilot department brings in an HOD and a formal results-approval chain — CGPA and transcripts activate for that department.",
  },
  {
    label: "Stage 3",
    title: "Full institution",
    body: "Registrar-run admissions, Accounts-confirmed fees, Dean and Exams & Records sign-off, graduation, and institution-wide reporting.",
  },
];

const TIERS = [
  {
    name: "Pilot",
    price: "Free",
    period: "90 days · up to 200 students",
    body: "One department testing the platform before committing.",
    included: [
      "Course, classroom & exam modules",
      "Self-registered lecturers",
      "Proctored exams + AI-assisted grading",
      "No card required",
    ],
    cta: "Start a pilot",
  },
  {
    name: "Standard",
    price: "$1,800",
    period: "per year · up to 2,000 students",
    body: "A full institution running exams, classrooms, and academic admin.",
    included: [
      "Everything in Pilot",
      "Full academic admin chain",
      "CGPA & transcripts",
      "All staff roles, unlimited courses",
    ],
    cta: "Request a demo",
    featured: true,
  },
  {
    name: "Enterprise",
    price: "Custom",
    period: "multi-campus & certification bodies",
    body: "Multiple institutions under one account, at scale.",
    included: [
      "Everything in Standard",
      "Multiple institutions, one account",
      "Dedicated onboarding",
      "Priority support & custom SLA",
    ],
    cta: "Talk to us",
  },
];

const CONTACT = {
  email: "u19394595@tuks.co.za",
  phone: "+234 810 453 8287",
  address: "Plot 32 No. 5-1-Cliff Avenue, Eke Layout Ugbene 2, Trans-Ekulu, Enugu, Nigeria",
};

function DemoRequestForm() {
  const [form, setForm] = useState({ name: "", email: "", institutionName: "", role: "", message: "", website: "" });
  const [status, setStatus] = useState("idle"); // idle | sending | sent | error
  const [error, setError] = useState("");

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  async function onSubmit(e) {
    e.preventDefault();
    if (!form.name || !form.email || !form.institutionName) {
      setStatus("error");
      setError("Please fill in your name, email, and institution.");
      return;
    }
    setStatus("sending");
    setError("");
    try {
      await api.demoRequest(form);
      setStatus("sent");
    } catch (err) {
      setStatus("error");
      setError(err.message || "Something went wrong — please try again.");
    }
  }

  if (status === "sent") {
    return (
      <div className="demo-form-sent">
        <h3>Request received.</h3>
        <p>We'll be in touch at {form.email} shortly — usually within a business day.</p>
      </div>
    );
  }

  return (
    <form className="demo-form" onSubmit={onSubmit}>
      <div className="demo-form-row">
        <label>
          Full name
          <input value={form.name} onChange={(e) => update("name", e.target.value)} placeholder="Your name" />
        </label>
        <label>
          Email
          <input
            type="email"
            value={form.email}
            onChange={(e) => update("email", e.target.value)}
            placeholder="you@institution.edu"
          />
        </label>
      </div>
      <div className="demo-form-row">
        <label>
          Institution
          <input
            value={form.institutionName}
            onChange={(e) => update("institutionName", e.target.value)}
            placeholder="Institution name"
          />
        </label>
        <label>
          Your role <span className="optional">(optional)</span>
          <input value={form.role} onChange={(e) => update("role", e.target.value)} placeholder="e.g. Registrar, IT Director" />
        </label>
      </div>
      <label>
        What are you looking to do? <span className="optional">(optional)</span>
        <textarea
          rows={3}
          value={form.message}
          onChange={(e) => update("message", e.target.value)}
          placeholder="A pilot for one department, exam-only proctoring, a full rollout..."
        />
      </label>
      {/* Honeypot — hidden from real visitors via CSS, a bot filling every field fills this too. */}
      <label className="demo-form-honeypot" aria-hidden="true">
        Website
        <input tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => update("website", e.target.value)} />
      </label>

      {status === "error" && <p className="demo-form-error">{error}</p>}

      <button className="btn primary" type="submit" disabled={status === "sending"}>
        {status === "sending" ? "Sending…" : "Request a demo"}
      </button>
    </form>
  );
}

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
          <a className="btn primary" href="#demo">Request a demo</a>
          <a className="btn" href="/staff/login">Staff &amp; institution sign in</a>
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

      <section className="home-stages">
        <span className="eyebrow home-features-eyebrow">Adopt it in stages — not all at once</span>
        <p className="home-stages-lede">
          An institution can start with only the course, classroom, and exam modules, and layer in
          formal academic administration later, department by department, without re-platforming.
        </p>
        <div className="home-stages-row">
          {STAGES.map((s) => (
            <div className="home-stage-tile" key={s.label}>
              <span className="home-stage-label mono">{s.label}</span>
              <h3>{s.title}</h3>
              <p>{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="home-pricing" id="pricing">
        <span className="eyebrow home-features-eyebrow">Subscription</span>
        <h2 className="home-section-title">Pricing that matches how you adopt it</h2>
        <div className="home-pricing-row">
          {TIERS.map((t) => (
            <div className={`home-pricing-tile${t.featured ? " featured" : ""}`} key={t.name}>
              {t.featured && <span className="home-pricing-badge">Most common</span>}
              <h3>{t.name}</h3>
              <div className="home-pricing-price">{t.price}</div>
              <div className="home-pricing-period">{t.period}</div>
              <p className="home-pricing-body">{t.body}</p>
              <ul className="home-pricing-list">
                {t.included.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <a className={`btn${t.featured ? " primary" : ""} home-pricing-cta`} href="#demo">
                {t.cta}
              </a>
            </div>
          ))}
        </div>
        <p className="home-pricing-note">
          Billing is arranged directly with your institution once a pilot proves out — no card required to start.
        </p>
      </section>

      <section className="home-demo" id="demo">
        <span className="eyebrow home-features-eyebrow">Get started</span>
        <h2 className="home-section-title">Request a demo</h2>
        <p className="home-demo-lede">
          Tell us about your institution and what you're looking to do — we'll follow up to set up a pilot.
        </p>
        <DemoRequestForm />
      </section>

      <section className="home-contact" id="contact">
        <span className="eyebrow home-features-eyebrow">Contact</span>
        <div className="home-contact-grid">
          <div>
            <div className="home-contact-label">Email</div>
            <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>
          </div>
          <div>
            <div className="home-contact-label">Phone</div>
            <a href={`tel:${CONTACT.phone.replace(/\s+/g, "")}`}>{CONTACT.phone}</a>
          </div>
          <div>
            <div className="home-contact-label">Address</div>
            <span>{CONTACT.address}</span>
          </div>
        </div>
      </section>

      <footer className="home-footer">
        <span>New to Varsitor? Your institution's coordinator can add you — reach out to them to get started.</span>
      </footer>
    </div>
  );
}
