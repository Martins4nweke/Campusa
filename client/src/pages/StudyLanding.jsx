import { useState } from "react";
import "./Home.css";
import "./StudyLanding.css";

// The Ossevia Study front door (2026-11-01): same look as the Varsitor home page, for people who are not signed in.
// Prices below match server/src/lib/pricing.js (PERSONAL_PLANS and AI_TOPUP). Subjects follow the lab's groups (9 Nov 2026):
// Anatomy, Biomechanics, Kinesiology, Neurology, Cardiorespiratory, Electrophysical agents, Clinical rehabilitation.
const HERO_IMG = "/images/medvr/lab.jpg";

const SUBJECTS = [
  { tag: "Anatomy", title: "Bones, muscles, nerves and vessels", body: "Rotate real 3D structures, switch layers on and off, and see where a muscle starts, ends and gets its nerve and blood supply.", tone: "mint" },
  { tag: "Clinical", title: "Neurology, heart and lungs, rehabilitation", body: "Find a lesion on the real brain, listen at the valves, place electrodes, position a burn and prescribe exercise, all on the same 3D body.", tone: "lav" },
  { tag: "Biomechanics", title: "See the forces", body: "Arrows show load, support and the movement of a joint, so you can see why a shoulder stays up or gives way.", tone: "sand" },
  { tag: "Kinesiology", title: "Movement you can play", body: "Press play and watch a muscle move its joint. Compare normal movement with what changes after an injury.", tone: "mint" },
];

const SOLUTIONS = [
  { tag: "Study", title: "Your notes beside a 3D lab", body: "Add a Word file, PDF, pictures or typed notes. They sit next to the model, ready to read and tap.", tone: "lav" },
  { tag: "Connect", title: "Tap a sentence, see it in 3D", body: "Tap a sentence in your notes and the matching 3D view opens. Tap the model and find the place in your note.", tone: "sand" },
  { tag: "Prepare", title: "Make 3D-ready, with AI (lecturers)", body: "Claude reads your note and links its phrases to 3D views. It can only choose views that exist in the lab, and each link is checked against your note.", tone: "mint" },
  { tag: "Teach", title: "Live lectures, students join free", body: "Start a live lecture and send your students a link. They join with just their name, with no account and nothing to pay. Video and voice work now. Sharing your 3D lab live with the class is coming next.", tone: "mint" },
  { tag: "Share", title: "Lesson files for your students", body: "Save a note as a lesson file and send it to your class. They open it in Ossevia Study. You can also download your original Word or PDF file again, exactly as you uploaded it.", tone: "sand" },
  { tag: "Private", title: "Your notes stay on your device", body: "Notes are kept in your own browser, not on our servers. Save them as lesson files to keep a copy or move to another device.", tone: "lav" },
];

const STEPS = [
  { label: "Step 1", title: "Create your account", body: "Sign up with your email, choose student or lecturer, and confirm with the 6-digit code we send you." },
  { label: "Step 2", title: "Add your notes", body: "Upload a file, or paste your own notes. Lecturers can press Make 3D-ready and let Claude link the phrases to 3D views." },
  { label: "Step 3", title: "Tap and learn", body: "Tap a sentence, rotate the model, play the movement. Your 14-day free trial starts the first time you open the lab." },
];

const TRUST = ["14 days free to try it", "Notes stay on your device", "Runs in the browser, nothing to install", "Pay by card, in dollars"];

const PLANS = [
  {
    key: "student", name: "Student", monthly: 4, annual: 38,
    blurb: "For students who study with their own notes.",
    items: ["The 3D lab with your own notes", "Tap a sentence, see it in 3D", "Open lesson files from your lecturer", "Anatomy, Biomechanics, Kinesiology, Neurology, Cardiorespiratory, Electrophysical agents and Clinical rehabilitation (Physiology and Dissection coming next)"],
  },
  {
    key: "lecturer", name: "Lecturer", monthly: 12, annual: 115, featured: true,
    blurb: "For lecturers who prepare notes for a class.",
    items: ["Everything in Student", "Live lectures: your students join free", "Make 3D-ready with AI: 10 a month", "Save lesson files to share with your students", "Download your original Word or PDF file"],
  },
];

const FAQ = [
  { q: "What is Ossevia Study?", a: "Ossevia Study is a 3D study lab with your own notes beside it. Add a note, tap a sentence, and the matching 3D view opens. It covers Anatomy, Biomechanics, Kinesiology, Neurology, Cardiorespiratory, Electrophysical agents and Clinical rehabilitation. Physiology and Dissection are coming next." },
  { q: "Is it really free for 14 days?", a: "Yes. Your free trial starts the first time you open the lab. You do not need to enter a card. Lecturers get 3 Make 3D-ready conversions during the trial." },
  { q: "Where are my notes kept?", a: "In your own browser, on the device you use. We do not store your notes on our servers. To keep a copy or move to another device, save your notes as lesson files." },
  { q: "What does Make 3D-ready do?", a: "Claude reads one of your typed or Word notes and links its phrases to the 3D views in the lab. It can only pick views that exist, and every link is checked against your note. Each use takes one conversion. Lecturers get 10 a month, and you can buy 10 more for $4." },
  { q: "Do students need an account to join a live lecture?", a: "No. A lecturer starts a live lecture and sends a link. Students open it, type their name and join. Only the lecturer needs a plan." },
  { q: "Do students need AI or an extra payment?", a: "No. Students open the lesson file their lecturer shares and use the lab as it is. Make 3D-ready is for lecturers." },
  { q: "How do I pay?", a: "By card, monthly or yearly, with prices in US dollars. Yearly is cheaper." },
  { q: "Is this medical advice?", a: "No. Ossevia Study is a teaching and learning tool. It does not give medical advice and is not for diagnosing or treating anyone." },
  { q: "Does it work on a phone?", a: "Yes. It runs in the browser on phones, tablets and computers." },
];

const usd = (n) => `$${n}`;

export default function StudyLanding() {
  const [yearly, setYearly] = useState(false);
  const [imgOk, setImgOk] = useState(true);
  return (
    <div className="home-shell study-landing">
      <header className="home-top">
        <div className="home-top-inner">
          <a className="sl-brand" href="/" aria-label="Ossevia Study home">
            <img src="/medvr-mark.svg" alt="" width="30" height="30" />
            <span>Ossevia Study</span>
          </a>
          <nav className="home-nav" aria-label="Main">
            <a href="#subjects">Subjects</a>
            <a href="#solutions">Solutions</a>
            <a href="#prices">Prices</a>
            <a href="#faq">Questions</a>
            <a href="/start" className="home-nav-signin">Sign in</a>
            <a href="/start" className="btn-solid small">Start free</a>
          </nav>
        </div>
      </header>

      <section className="hero">
        <div className="hero-inner">
          <div className="hero-copy">
            <span className="hero-eyebrow">Ossevia Study</span>
            <h1>Study your notes in 3D. Anatomy, Biomechanics, Kinesiology, Neurology, Cardiorespiratory, Electrophysical agents and Clinical rehabilitation.</h1>
            <p>
              Put your own notes beside a live 3D lab. Tap a sentence and see it on the model: the muscle, the nerve, the
              joint, the movement. Made for students, and for the lecturers who teach them.
            </p>
            <div className="hero-cta">
              <a className="btn-light" href="/start">Start your 14-day free trial</a>
              <a className="btn-ghost" href="/start">Sign in</a>
            </div>
            <p className="hero-join">No card needed to start. <a href="#prices">See the prices →</a></p>
          </div>
          <div className="hero-art">
            <div className="torn hero-photo tone-green">
              {imgOk ? (
                <img src={HERO_IMG} alt="A 3D model of the shoulder in the Ossevia lab" onError={() => setImgOk(false)} />
              ) : (
                <div className="torn-fallback" role="img" aria-label="3D lab" />
              )}
              <div className="chip chip-a"><span className="chip-icon" aria-hidden="true">◔</span>Tap a sentence</div>
              <div className="chip chip-b"><span className="chip-icon" aria-hidden="true">✓</span>See it in 3D</div>
            </div>
          </div>
        </div>
      </section>

      <section className="trust" aria-label="Why Ossevia Study">
        <ul>{TRUST.map((t) => <li key={t}><span aria-hidden="true">✓</span>{t}</li>)}</ul>
      </section>

      <section className="solutions" id="subjects">
        <span className="kicker">What you can study</span>
        <h2 className="display">Four subjects, one 3D lab.</h2>
        <p className="section-lede">We are starting with the subjects that need to be seen to be understood. More will follow.</p>
        <div className="solution-grid four">
          {SUBJECTS.map((s) => (
            <article className={`solution-card tone-${s.tone}`} key={s.tag}>
              <span className="solution-tag">{s.tag}</span>
              <h3>{s.title}</h3>
              <p>{s.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="solutions" id="solutions">
        <span className="kicker">Our solutions</span>
        <h2 className="display">Built around how you study and teach.</h2>
        <p className="section-lede">Simple tools that work together, with nothing to set up.</p>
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

      <section className="stages" id="how">
        <span className="kicker">How it works</span>
        <h2 className="display">From sign-up to your first 3D view in minutes.</h2>
        <ol className="stage-row">
          {STEPS.map((s) => (
            <li className="stage-card" key={s.label}>
              <span className="stage-label">{s.label}</span>
              <h3>{s.title}</h3>
              <p>{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="prices" id="prices">
        <span className="kicker light">Prices</span>
        <h2 className="display light">Simple prices. Try it free for 14 days.</h2>
        <p className="prices-lede">Pay by card in US dollars. Choose yearly to pay less.</p>
        <div className="bill-toggle" role="group" aria-label="Billing">
          <button type="button" className={!yearly ? "on" : ""} onClick={() => setYearly(false)}>Monthly</button>
          <button type="button" className={yearly ? "on" : ""} onClick={() => setYearly(true)}>Yearly</button>
        </div>
        <div className="plan-grid">
          {PLANS.map((p) => {
            const save = p.monthly * 12 - p.annual;
            return (
              <article className={`plan-card${p.featured ? " featured" : ""}`} key={p.key}>
                {p.featured && <span className="plan-flag">For lecturers</span>}
                <h3>{p.name}</h3>
                <p className="plan-blurb">{p.blurb}</p>
                <div className="plan-price">
                  <span className="plan-amount">{usd(yearly ? p.annual : p.monthly)}</span>
                  <span className="plan-per">{yearly ? "a year" : "a month"}</span>
                </div>
                <p className="plan-save">{yearly ? `Saves ${usd(save)} a year` : `or ${usd(p.annual)} a year (save ${usd(save)})`}</p>
                <ul>{p.items.map((i) => <li key={i}>{i}</li>)}</ul>
                <a className="btn-solid" href="/start">Start 14 days free</a>
              </article>
            );
          })}
        </div>
        <div className="topup-card">
          <div>
            <strong>Need more Make 3D-ready conversions?</strong>
            <p>Buy 10 more for $4. They do not expire.</p>
          </div>
          <a className="btn-ghost" href="/start">Lecturers: sign in to top up</a>
        </div>
        <p className="prices-fine">The free trial starts the first time you open the lab. Lecturers get 3 Make 3D-ready conversions during the trial.</p>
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
        <h2 className="display small">Ready to see it in 3D?</h2>
        <p className="section-lede" style={{ marginBottom: 26 }}>Questions? Write to <a href="mailto:info@divinetech.Africa" style={{ color: "var(--g-700)", fontWeight: 600 }}>info@divinetech.Africa</a></p>
        <a className="btn-solid" href="/start">Start your 14-day free trial</a>
      </section>

      <footer className="home-footer">
        <span>Ossevia Study is a teaching and learning tool. It is not medical advice and is not for diagnosing or treating anyone.</span>
      </footer>
    </div>
  );
}