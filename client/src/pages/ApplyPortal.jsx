import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  applicantApi,
  getApplicantToken,
  getApplicantInstitution,
  setApplicantSession,
  clearApplicantSession,
} from "../lib/applicantApi.js";
import "./Onboarding.css";
import TutorialsView, { PublicTutorialsLink } from "../components/TutorialsView.jsx";
import "./Apply.css";
import { logoSrc } from "../lib/useInstitutionLogo.js";
import PasswordInput from "../components/PasswordInput.jsx";

// Admission portal (2026-09-29) — the link the university sends to
// intending applicants: /apply/<university short name>. No matric
// number: applicants register with email + password, browse programmes
// (degree awarded, duration, school fees, required subjects), fill in
// and submit one application, and come back here to track its status.

const COUNTRIES = ["Nigeria", "Ghana", "Benin", "Cameroon", "Togo", "Niger", "Chad", "Other"];

function money(amount, currency = "NGN") {
  if (amount == null) return "—";
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, currencyDisplay: "narrowSymbol", maximumFractionDigits: 0 }).format(amount);
  } catch {
    return `${currency} ${Number(amount).toLocaleString()}`;
  }
}

function ageFrom(dob) {
  if (!dob) return null;
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age -= 1;
  return age;
}

export default function ApplyPortal() {
  const { short } = useParams();
  const [info, setInfo] = useState(null);
  const [infoError, setInfoError] = useState(null);
  const [me, setMe] = useState(null);
  const [signedIn, setSignedIn] = useState(
    () => !!getApplicantToken() && (getApplicantInstitution() || "").toLowerCase() === (short || "").toLowerCase()
  );

  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 8000);
    applicantApi
      .info(short)
      .then(setInfo)
      .catch((err) => setInfoError(err.message === "Failed to fetch" ? "Can't reach the server — check your connection and try again." : err.message))
      .finally(() => clearTimeout(t));
    return () => clearTimeout(t);
  }, [short]);

  function loadMe() {
    return applicantApi
      .me()
      .then(setMe)
      .catch(() => {
        clearApplicantSession();
        setSignedIn(false);
      });
  }

  useEffect(() => {
    if (signedIn) loadMe();
  }, [signedIn]); // eslint-disable-line react-hooks/exhaustive-deps

  function onSignedIn(token) {
    setApplicantSession(token, short);
    setSignedIn(true);
  }

  function signOut() {
    clearApplicantSession();
    setMe(null);
    setSignedIn(false);
  }

  if (infoError) {
    return (
      <div className="onboard-shell">
        <div className="card onboard-card">
          <h1>Admission portal</h1>
          <div className="error-box">{infoError}</div>
        </div>
      </div>
    );
  }
  if (!info) {
    return (
      <div className="onboard-shell">
        <p className="onboard-lede">Loading…</p>
        {slow && <p className="dash-sub">This is taking longer than usual. If it doesn't load, refresh the page.</p>}
      </div>
    );
  }

  return (
    <div className={`apply-shell theme-${info.theme || "crimson"}`}>
      <header className="apply-header">
        <div className="apply-brand">
          {info.institution.logoPath && (
            <img src={logoSrc(info.institution.logoPath)} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} />
          )}
          <div>
            <div className="apply-inst">{info.institution.name}</div>
            <div className="apply-sub">
              Admission portal{info.sessionName ? ` · ${info.sessionName} session` : ""}
            </div>
          </div>
        </div>
        {signedIn && me && (
          <div className="apply-account">
            <span>{me.applicant.email}</span>
            <button className="btn" onClick={signOut}>Sign out</button>
          </div>
        )}
      </header>

      <main className="apply-main">
        {!signedIn ? (
          <Landing info={info} short={short} onSignedIn={onSignedIn} />
        ) : !me ? (
          <p className="onboard-lede">Loading your application…</p>
        ) : (
          <Dashboard info={info} me={me} setMe={setMe} />
        )}
      </main>
      <ContactFooter info={info} />
    </div>
  );
}

// ---------------------------------------------------------------------
// Contact the Admissions Office (set in Admission setup). Empty fields
// are hidden; nothing shows when none is set.
// ---------------------------------------------------------------------
function contactParts(contact) {
  const c = contact || {};
  const phones = String(c.phone || "").split(/[,/]/).map((x) => x.trim()).filter(Boolean);
  return { phones, email: c.email || null, address: c.address || null };
}
const telHref = (n) => `tel:${n.replace(/[^0-9+]/g, "")}`;

function ContactIcon({ name }) {
  const paths = {
    phone: "M6.6 10.8a15.2 15.2 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.6a1 1 0 0 1-.25 1z",
    email: "M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm9 7.2L4.4 7H3.9v.6L12 13l8.1-5.4V7h-.5z",
    address: "M12 2a7 7 0 0 1 7 7c0 5.25-7 13-7 13S5 14.25 5 9a7 7 0 0 1 7-7zm0 9.5A2.5 2.5 0 1 0 12 6.5a2.5 2.5 0 0 0 0 5z",
  };
  return (
    <svg className="apply-contact-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path d={paths[name]} fill="currentColor" />
    </svg>
  );
}

function ContactCard({ contact }) {
  const { phones, email, address } = contactParts(contact);
  if (!phones.length && !email && !address) return null;
  return (
    <div className="card apply-contact">
      <span className="apply-contact-eyebrow">Need help?</span>
      <h3>Contact the Admissions Office</h3>
      <ul>
        {phones.length > 0 && (
          <li>
            <ContactIcon name="phone" />
            <div>
              <span className="apply-contact-label">Phone</span>
              {phones.map((n) => <a key={n} href={telHref(n)}>{n}</a>)}
            </div>
          </li>
        )}
        {email && (
          <li>
            <ContactIcon name="email" />
            <div>
              <span className="apply-contact-label">Email</span>
              <a href={`mailto:${email}`}>{email}</a>
            </div>
          </li>
        )}
        {address && (
          <li>
            <ContactIcon name="address" />
            <div>
              <span className="apply-contact-label">Address</span>
              <address>{address}</address>
            </div>
          </li>
        )}
      </ul>
    </div>
  );
}

function ContactFooter({ info }) {
  const { phones, email, address } = contactParts(info.contact);
  return (
    <footer className="apply-footer">
      <div className="apply-footer-inner">
        <div className="apply-footer-name">
          <strong>{info.institution.name}</strong>
          <span>Admissions Office</span>
        </div>
        {(phones.length > 0 || email || address) && (
          <ul className="apply-footer-contact">
            {phones.length > 0 && (
              <li>
                <ContactIcon name="phone" />
                <span>{phones.map((n, i) => <span key={n}>{i > 0 && ", "}<a href={telHref(n)}>{n}</a></span>)}</span>
              </li>
            )}
            {email && (
              <li>
                <ContactIcon name="email" />
                <a href={`mailto:${email}`}>{email}</a>
              </li>
            )}
            {address && (
              <li>
                <ContactIcon name="address" />
                <address>{address}</address>
              </li>
            )}
          </ul>
        )}
      </div>
    </footer>
  );
}

// ---------------------------------------------------------------------
// Signed out: programmes + create account / sign in
// ---------------------------------------------------------------------
const LEVELS = [
  { key: "undergraduate", label: "Undergraduate" },
  { key: "postgraduate", label: "Postgraduate" },
];
const PREF_KEY = "apply_pref_programme"; // programme picked on the landing page, pre-selected in the form later

const programmeLevel = (p) => (p.level === "postgraduate" ? "postgraduate" : "undergraduate");

// Application fee by class: undergraduate and postgraduate programmes each
// have their own fee (0 = free). Shown only once a programme is chosen.
function applicationFeeFor(info, programme) {
  if (!programme) return 0;
  const v = programmeLevel(programme) === "postgraduate" ? info.applicationFeePostgraduate : info.applicationFee;
  return v != null && Number(v) > 0 ? Number(v) : 0;
}
const anyApplicationFee = (info) =>
  (info.applicationFee != null && info.applicationFee > 0) || (info.applicationFeePostgraduate != null && info.applicationFeePostgraduate > 0);

function FeeNote({ info, programme }) {
  const fee = applicationFeeFor(info, programme);
  return (
    <div className="apply-fee-note">
      <div className="apply-fee-note-head">
        <span>Application fee · {levelLabel(programme)}</span>
        <strong>{fee > 0 ? money(fee, info.currency) : "Free"}</strong>
      </div>
      {fee > 0 && (
        <p>
          Pay into {info.bank.name || "the university account"}
          {info.bank.accountName ? ` — ${info.bank.accountName}` : ""}
          {info.bank.accountNumber ? `, account ${info.bank.accountNumber}` : ""}, then upload the receipt with your application.
        </p>
      )}
    </div>
  );
}
const levelLabel = (p) => (programmeLevel(p) === "postgraduate" ? "Postgraduate" : "Undergraduate");
const feeLabel = (p) => (programmeLevel(p) === "postgraduate" ? "School fees (first year)" : "School fees (100 Level)");
const isPostgrad = (p) => programmeLevel(p) === "postgraduate";

// "Second Class Upper (2:1) or better · CGPA 3.50 / 5.0 or better"
function pgMinimums(p, degreeClasses) {
  const parts = [];
  const cls = (degreeClasses || []).find((c) => c.key === p.minDegreeClass);
  if (cls) parts.push(`${cls.label} or better`);
  if (p.minCgpa != null) parts.push(`CGPA ${Number(p.minCgpa).toFixed(2)} / ${p.minCgpaScale || 5}.0 or better`);
  return parts;
}

function formatDate(d) {
  if (!d) return "";
  return new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
}

// Plain-English reason the portal is closed (null while it's open).
function closedNote(info) {
  if (info.applicationsOpen) return null;
  if (info.closeDate) {
    const end = new Date(info.closeDate);
    end.setHours(23, 59, 59, 999);
    if (Date.now() > end.getTime()) return `Applications closed on ${formatDate(info.closeDate)}.`;
  }
  return "Applications are not open at the moment.";
}

function scrollToId(id) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
}

function Landing({ info, short, onSignedIn }) {
  const note = closedNote(info);
  const hasFee = anyApplicationFee(info);
  const adverts = (info.adverts || []).filter((a) => info.programmes.some((p) => p.id === a.programmeId));
  const [pick, setPick] = useState(null); // { id, at } — a programme chosen from an advert
  const [chosenId, setChosenId] = useState(null); // programme currently shown in the finder
  const chosen = info.programmes.find((p) => p.id === chosenId) || null;

  // "Apply for …" on an advert: pre-select that programme (the finder and
  // later the application form use it), then take the applicant to sign-up.
  function applyFor(programmeId) {
    try {
      sessionStorage.setItem(PREF_KEY, programmeId);
    } catch {
      /* storage unavailable */
    }
    setPick({ id: programmeId, at: Date.now() });
    scrollToId("apply-signup");
  }

  return (
    <>
      <div className={`apply-lead${adverts.length ? " has-ads" : ""}`}>
        <Hero info={info} note={note} />
        {adverts.length > 0 && <AdvertPanel adverts={adverts} info={info} onApply={applyFor} />}
      </div>
      <div className="apply-landing">
        <section>
          <ProgrammeFinder info={info} featuredIds={adverts.map((a) => a.programmeId)} pick={pick} onChoose={setChosenId} />
          <HowItWorks hasFee={hasFee} />
        </section>
        <aside>
          <AuthCard short={short} open={info.applicationsOpen} closedNote={note} onSignedIn={onSignedIn} info={info} chosen={chosen} />
          <ContactCard contact={info.contact} />
        </aside>
      </div>
    </>
  );
}

function Hero({ info, note }) {
  const open = info.applicationsOpen;
  let left = null;
  if (open && info.closeDate) {
    const end = new Date(info.closeDate);
    end.setHours(23, 59, 59, 999);
    left = Math.ceil((end.getTime() - Date.now()) / 86400000);
  }
  return (
    <section className="apply-hero">
      <span className="apply-hero-eyebrow">{info.sessionName ? `${info.sessionName} admissions` : "Admissions"}</span>
      <h1>Begin your journey at {info.institution.name}</h1>
      <p>
        Choose your programme, create an account and apply online. Your application, your entrance test and your
        admission status are all in one place.
      </p>
      <div className="apply-hero-pills">
        <span className={`apply-pill ${open ? "open" : "closed"}`}>
          <i />
          {open ? "Applications open" : "Applications closed"}
        </span>
        {open && info.closeDate && (
          <span className="apply-pill">
            Closes {formatDate(info.closeDate)}
            {left != null && left >= 0 && left <= 30 ? ` · ${left} day${left === 1 ? "" : "s"} left` : ""}
          </span>
        )}
      </div>
      <PublicTutorialsLink />
      {!open && note && (
        <p className="apply-hero-note">
          {note} If you have already applied, sign in to track your application.
        </p>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------
// Programme adverts (2026-10-04): up to 3, set by the Admissions HOD.
// Top right beside the welcome panel on a laptop; under it on a phone.
// Several change by themselves every 7 seconds (see AdvertPanel).
// ---------------------------------------------------------------------
const API_BASE = import.meta.env.VITE_API_URL || "/api";

function splitFact(f) {
  const i = f.indexOf(":");
  if (i > 0 && i < f.length - 1) return { label: f.slice(0, i).trim(), value: f.slice(i + 1).trim() };
  return { label: "", value: f };
}

const ADVERT_INTERVAL_MS = 7000;

function prefersReducedMotion() {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

// One advert slide. All slides sit in the same spot (stacked), so the card
// keeps the height of the tallest one and nothing below it jumps.
function AdvertSlide({ ad, info, onApply, state }) {
  const programme = info.programmes.find((p) => p.id === ad.programmeId);
  const facts = (ad.facts || []).map(splitFact);
  const buttonText = ad.buttonText || `Apply for ${programme?.degreeAwarded || "this programme"}`;
  const hidden = state !== "active";
  return (
    <div className={`apply-ad-slide ${state}`} aria-hidden={hidden} inert={hidden}>
      {ad.imagePath ? (
        <div className="apply-ad-image" style={{ backgroundImage: `url(${API_BASE}${ad.imagePath})` }}>
          {ad.ribbon && <span className="apply-ad-ribbon">{ad.ribbon}</span>}
        </div>
      ) : (
        <div className={`apply-ad-band${ad.mark ? "" : " plain"}`}>
          {ad.mark && <span className="apply-ad-mark">{ad.mark}</span>}
          {ad.ribbon && <span className="apply-ad-ribbon">{ad.ribbon}</span>}
        </div>
      )}
      <div className="apply-ad-body">
        {ad.schoolName && (
          <div className="apply-ad-school">
            <span className="apply-ad-school-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 9.5 12 5l9 4.5-9 4.5-9-4.5Z" />
                <path d="M7 11.8V16c0 1.2 2.2 2.5 5 2.5s5-1.3 5-2.5v-4.2" />
                <path d="M21 9.5V15" />
              </svg>
            </span>
            <span className="apply-ad-school-text">
              <strong>{ad.schoolName}</strong>
              <small>{info.institution.name}</small>
            </span>
          </div>
        )}
        <h2>{ad.headline}</h2>
        {ad.description && <p>{ad.description}</p>}
        {facts.length > 0 && (
          <dl className="apply-ad-facts">
            {facts.map((f, i) => (
              <div key={i}>
                {f.label && <dt>{f.label}</dt>}
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="apply-ad-foot">
          {ad.applyBy && <span className="apply-ad-deadline">Apply by {formatDate(`${ad.applyBy}T00:00:00`)}</span>}
          {info.applicationsOpen && (
            <button type="button" className="btn primary" onClick={() => onApply(ad.programmeId)}>{buttonText}</button>
          )}
        </div>
      </div>
    </div>
  );
}

// Adverts change by themselves every 7 seconds with a smooth slide-and-fade
// (like a bank's home page); the bar under them fills up to show when the
// next one comes. Left/right arrows, the bars and a swipe on a phone change
// them by hand. Changing stops only while the pointer rests on the advert
// (so it can be read) and for people whose device asks for reduced motion.
function AdvertPanel({ adverts, info, onApply }) {
  const count = adverts.length;
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState("next");
  const [hovering, setHovering] = useState(false);
  const [reduced] = useState(prefersReducedMotion);
  const [cycle, setCycle] = useState(0); // restarts the progress bar after a manual change
  const touchX = useRef(null);
  const auto = count > 1 && !reduced;

  const go = useCallback(
    (to, dir) => {
      setDirection(dir);
      setIndex(((to % count) + count) % count);
      setCycle((c) => c + 1);
    },
    [count]
  );
  const next = useCallback(() => go(index + 1, "next"), [go, index]);
  const prev = useCallback(() => go(index - 1, "prev"), [go, index]);

  useEffect(() => {
    if (!auto || hovering) return undefined;
    const t = setTimeout(next, ADVERT_INTERVAL_MS);
    return () => clearTimeout(t);
  }, [auto, hovering, next, cycle]);

  function stateOf(i) {
    if (i === index) return "active";
    const before = (i - index + count) % count === count - 1;
    return direction === "next" ? (before ? "leaving-left" : "waiting-right") : before ? "waiting-left" : "leaving-right";
  }

  function onKeyDown(e) {
    if (count < 2) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      next();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      prev();
    }
  }

  return (
    <aside
      className={`apply-ad${count > 1 ? " multi" : ""}`}
      aria-label="Featured programmes"
      aria-roledescription="carousel"
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
      onKeyDown={onKeyDown}
      onTouchStart={(e) => {
        touchX.current = e.touches[0].clientX;
      }}
      onTouchEnd={(e) => {
        if (touchX.current == null || count < 2) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        touchX.current = null;
        if (dx < -40) next();
        else if (dx > 40) prev();
      }}
    >
      <div className="apply-ad-stage" aria-live={auto && !hovering ? "off" : "polite"}>
        {adverts.map((ad, i) => (
          <AdvertSlide key={ad.id} ad={ad} info={info} onApply={onApply} state={count === 1 ? "active" : stateOf(i)} />
        ))}
        {count > 1 && (
          <>
            <button type="button" className="apply-ad-arrow left" aria-label="Previous programme" onClick={prev}>
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
            <button type="button" className="apply-ad-arrow right" aria-label="Next programme" onClick={next}>
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </>
        )}
      </div>
      {count > 1 && (
        <div className="apply-ad-pager">
          <span>Featured {index + 1} of {count}</span>
          <div className="apply-ad-dots" role="tablist" aria-label="Choose a featured programme">
            {adverts.map((a, i) => (
              <button
                key={a.id}
                type="button"
                role="tab"
                aria-selected={i === index}
                aria-label={a.headline}
                className={i === index ? "on" : ""}
                onClick={() => go(i, i > index ? "next" : "prev")}
              >
                {i === index && (
                  <i
                    key={cycle}
                    className={`apply-ad-progress${auto ? " run" : ""}`}
                    style={auto ? { animationDuration: `${ADVERT_INTERVAL_MS}ms`, animationPlayState: hovering ? "paused" : "running" } : undefined}
                  />
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}

function ProgrammeFinder({ info, featuredIds = [], pick = null, onChoose = () => {} }) {
  const featured = new Set(featuredIds);
  // Featured (advertised) programmes first within each level.
  const rank = (p) => (featured.has(p.id) ? 0 : 1);
  const groups = LEVELS.map((l) => ({
    ...l,
    items: info.programmes.filter((p) => programmeLevel(p) === l.key).sort((a, b) => rank(a) - rank(b)),
  })).filter((g) => g.items.length > 0);
  const [level, setLevel] = useState(groups[0]?.key || "undergraduate");
  const [selectedId, setSelectedId] = useState("");

  // A programme chosen from an advert: switch to its level and show it.
  useEffect(() => {
    if (!pick) return;
    const p = info.programmes.find((x) => x.id === pick.id);
    if (!p) return;
    setLevel(programmeLevel(p));
    setSelectedId(p.id);
  }, [pick, info.programmes]);

  // Tell the page which programme is showing (the sign-up card shows its fee).
  useEffect(() => {
    onChoose(selectedId || null);
  }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (groups.length === 0) {
    return (
      <div className="card apply-finder" id="apply-programme-finder">
        <h2 className="apply-h2" style={{ marginTop: 0 }}>Programmes</h2>
        <p className="dash-sub" style={{ marginBottom: 0 }}>No programmes are open for application yet.</p>
      </div>
    );
  }

  const current = groups.find((g) => g.key === level) || groups[0];
  const selected = current.items.find((p) => p.id === selectedId) || null;
  const byFaculty = new Map();
  const featuredItems = current.items.filter((p) => featured.has(p.id));
  if (featuredItems.length) byFaculty.set("Featured programmes", featuredItems);
  for (const p of current.items) {
    if (featured.has(p.id)) continue;
    const key = p.facultyName || "Other programmes";
    if (!byFaculty.has(key)) byFaculty.set(key, []);
    byFaculty.get(key).push(p);
  }

  function changeLevel(key) {
    setLevel(key);
    setSelectedId("");
    try {
      sessionStorage.removeItem(PREF_KEY);
    } catch {
      /* storage unavailable */
    }
  }

  function choose(id) {
    setSelectedId(id);
    try {
      if (id) sessionStorage.setItem(PREF_KEY, id);
      else sessionStorage.removeItem(PREF_KEY);
    } catch {
      /* storage unavailable */
    }
  }

  return (
    <div className="card apply-finder" id="apply-programme-finder">
      <span className="eyebrow">Find your programme</span>
      <h2 className="apply-h2" style={{ marginTop: 6 }}>What would you like to study?</h2>

      {groups.length > 1 ? (
        <div className="apply-level-tabs" role="tablist">
          {groups.map((g) => (
            <button key={g.key} type="button" role="tab" aria-selected={g.key === current.key} className={g.key === current.key ? "active" : ""} onClick={() => changeLevel(g.key)}>
              {g.label} <span>{g.items.length}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="apply-level-tabs single">
          <span className="apply-level-only">{current.label} programmes</span>
        </div>
      )}

      <label className="apply-select-label" htmlFor="apply-programme-select">{current.label} programme</label>
      <select id="apply-programme-select" className="apply-select" value={selectedId} onChange={(e) => choose(e.target.value)}>
        <option value="">Choose a programme…</option>
        {[...byFaculty.entries()].map(([faculty, items]) => (
          <optgroup key={faculty} label={faculty}>
            {items.map((p) => (
              <option key={p.id} value={p.id}>{p.degreeAwarded} — {p.departmentName}</option>
            ))}
          </optgroup>
        ))}
      </select>

      {selected ? (
        <div className="apply-detail">
          <span className={`apply-level-badge ${programmeLevel(selected)}`}>{levelLabel(selected)}</span>
          {featured.has(selected.id) && <span className="apply-featured-tag">Featured</span>}
          <h3>{selected.degreeAwarded}</h3>
          <p className="dash-sub" style={{ marginBottom: 14 }}>
            {selected.departmentName}{selected.facultyName ? ` · ${selected.facultyName}` : ""}
          </p>
          <div className="apply-stats">
            <div className="apply-stat">
              <span>Duration</span>
              <strong>{selected.durationYears} year{selected.durationYears === 1 ? "" : "s"}</strong>
            </div>
            <div className="apply-stat">
              <span>{feeLabel(selected)}</span>
              <strong>{selected.schoolFee != null ? money(selected.schoolFee, info.currency) : "To be announced"}</strong>
            </div>
          </div>
          <FeeNote info={info} programme={selected} />
          {isPostgrad(selected) && (
            <div className="apply-reqs">
              <div>
                <h4>Entry requirements</h4>
                <ul>
                  {pgMinimums(selected, info.lists.degreeClasses).map((t) => <li key={t}>{t}</li>)}
                  <li>A first degree from a recognised institution</li>
                </ul>
              </div>
              <div>
                <h4>You will need</h4>
                <ul>
                  <li>Academic transcript</li>
                  <li>Two academic referees</li>
                  <li>Research proposal (optional)</li>
                </ul>
              </div>
            </div>
          )}
          {!isPostgrad(selected) && (selected.requiredJambSubjects.length > 0 || selected.requiredWaecSubjects.length > 0) && (
            <div className="apply-reqs">
              {selected.requiredJambSubjects.length > 0 && (
                <div>
                  <h4>JAMB subjects</h4>
                  <ul>{selected.requiredJambSubjects.map((s) => <li key={s}>{s}</li>)}</ul>
                </div>
              )}
              {selected.requiredWaecSubjects.length > 0 && (
                <div>
                  <h4>WAEC (credit or better)</h4>
                  <ul>{selected.requiredWaecSubjects.map((s) => <li key={s}>{s}</li>)}</ul>
                </div>
              )}
            </div>
          )}
          {info.applicationsOpen && (
            <button type="button" className="btn primary" onClick={() => scrollToId("apply-signup")}>
              Apply for this programme
            </button>
          )}
        </div>
      ) : (
        <p className="apply-hint">Select a programme to see its duration, fees and entry requirements.</p>
      )}
    </div>
  );
}

function HowItWorks({ hasFee }) {
  const steps = [
    ["Create your account", "Use your email address and a password. No matric number is needed."],
    ["Complete your application", "Choose your programme, fill in your details and upload your documents."],
    hasFee ? ["Pay the application fee", "The fee for your programme (undergraduate or postgraduate) shows when you choose it. Pay into the university account and upload your receipt."] : null,
    ["Take the entrance test", "Once you are eligible, the test appears in your portal."],
    ["Track your admission", "Sign in any time to see where your application stands."],
  ].filter(Boolean);
  return (
    <div className="card apply-how">
      <span className="eyebrow">How it works</span>
      <ol>
        {steps.map(([title, text]) => (
          <li key={title}>
            <strong>{title}</strong>
            <span>{text}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function AuthCard({ short, open, closedNote, onSignedIn, info = null, chosen = null }) {
  const [mode, setMode] = useState(open ? "register" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === "forgot") {
        const res = await applicantApi.forgotPassword(short, email);
        setNotice(res.message);
      } else {
        const res = mode === "register" ? await applicantApi.register(short, email, password) : await applicantApi.login(short, email, password);
        onSignedIn(res.token);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card apply-auth" id="apply-signup">
      <span className="eyebrow">{mode === "register" ? "New applicant" : mode === "login" ? "Returning applicant" : "Forgot password"}</span>
      <h1 style={{ marginTop: 8, fontSize: 22 }}>
        {mode === "register" ? "Create your account" : mode === "login" ? "Sign in" : "Reset your password"}
      </h1>
      <p className="onboard-lede" style={{ marginBottom: 16 }}>
        {mode === "register"
          ? "No matric number needed — just your email and a password. You'll use them to apply and to check your admission status."
          : mode === "login"
            ? "Sign in to continue your application or check your admission status."
            : "Enter your email and we'll send you a reset link."}
      </p>
      {chosen && info && open && mode === "register" && (
        <div className="apply-auth-chosen">
          <span>You're applying for</span>
          <strong>{chosen.degreeAwarded}</strong>
          <em>
            Application fee:{" "}
            {applicationFeeFor(info, chosen) > 0 ? money(applicationFeeFor(info, chosen), info.currency) : "free"}
          </em>
        </div>
      )}
      {!open && closedNote && mode !== "forgot" && <div className="apply-banner closed">{closedNote} New accounts can't be created right now, but you can sign in if you already have one.</div>}
      {error && <div className="error-box">{error}</div>}
      {notice && <p className="dash-notice">{notice}</p>}
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="ap-email">Email address (Gmail preferred)</label>
          <input id="ap-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </div>
        {mode !== "forgot" && (
          <div className="field">
            <label htmlFor="ap-pass">Password {mode === "register" && "(at least 8 characters)"}</label>
            <PasswordInput
              id="ap-pass"
             
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              required
            />
          </div>
        )}
        <button className="btn primary" type="submit" disabled={busy} style={{ width: "100%", justifyContent: "center" }}>
          {busy ? "Please wait…" : mode === "register" ? "Create account" : mode === "login" ? "Sign in" : "Send reset link"}
        </button>
      </form>
      <div className="apply-auth-switch">
        {mode !== "login" && <button type="button" className="btn tiny" onClick={() => setMode("login")}>I already have an account</button>}
        {mode !== "register" && open && <button type="button" className="btn tiny" onClick={() => setMode("register")}>Create an account</button>}
        {mode === "login" && <button type="button" className="btn tiny" onClick={() => setMode("forgot")}>Forgot password?</button>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// Signed in: status + application form (or summary once submitted)
// ---------------------------------------------------------------------
// Signed-in applicants see four tabs only (2026-09-29, Uchay: "on the
// applicants side only Take test and results should be there and
// admission status" — plus the application itself).
function Dashboard({ info, me, setMe }) {
  const app = me.application;
  const submitted = app?.status === "submitted";
  const [tab, setTab] = useState(submitted ? "status" : "application");
  const status = app?.trackingStatus || { stage: "none", label: "No application yet", detail: "Choose a programme and fill in the form under My application." };
  const [resent, setResent] = useState(null);

  async function resend() {
    try {
      const res = await applicantApi.resendVerification();
      setResent(res.sent ? "We've sent a new confirmation link — check your inbox (and spam folder)." : "Email isn't set up on this portal yet — contact the admissions office.");
    } catch (err) {
      setResent(err.message);
    }
  }

  // A programme with no entrance test has nothing to take or show under Take test and Results.
  const tabs = [
    ["application", "My application"],
    ["test", "Take test"],
    ["results", "Results"],
    ["status", "Admission status"],
    ["tutorials", "Tutorials"],
  ].filter(([key]) => !(me.noEntranceTest && (key === "test" || key === "results")));

  return (
    <div className="apply-dashboard">
      <nav className="apply-tabs">
        {tabs.map(([key, label]) => (
          <button key={key} type="button" className={tab === key ? "active" : ""} onClick={() => setTab(key)}>{label}</button>
        ))}
      </nav>

      {tab === "application" && (
        <>
          {!me.applicant.emailVerified && (
            <div className="apply-banner closed">
              Please confirm your email address — we sent a link to {me.applicant.email}. You can fill in the form now, but you can't submit until it's confirmed.{" "}
              <button type="button" className="btn tiny" onClick={resend}>Resend link</button>
              {resent && <div style={{ marginTop: 6 }}>{resent}</div>}
            </div>
          )}
          {submitted ? (
            <ApplicationSummary info={info} app={app} />
          ) : !me.applicationsOpen ? (
            <div className="apply-banner closed">Applications are closed, so the form can't be changed or submitted.</div>
          ) : (
            <ApplicationForm info={info} me={me} setMe={setMe} />
          )}
        </>
      )}

      {tab === "test" && <TakeTest submitted={submitted} />}

      {tab === "tutorials" && <TutorialsView path="/applicant/tutorials" token={getApplicantToken()} />}

      {tab === "results" && <Results result={me.entranceResult} submitted={submitted} />}

      {tab === "status" && (
        <div className={`card apply-status stage-${status.stage}`}>
          <span className="eyebrow">Admission status</span>
          <div className="apply-status-label">{status.label}</div>
          <p className="dash-sub" style={{ marginBottom: 0 }}>{status.detail}</p>
          {app?.applicationNumber && (
            <p style={{ marginTop: 10, marginBottom: 0 }}>
              Application number: <strong className="mono">{app.applicationNumber}</strong>
              <span className="dash-sub" style={{ display: "block", marginBottom: 0 }}>Quote it whenever you contact the admissions office.</span>
            </p>
          )}
        </div>
      )}

      {tab === "status" && submitted && <AdmissionOffer onChanged={() => applicantApi.me().then(setMe).catch(() => {})} />}

      {tab === "status" && submitted && !app.paymentConfirmed && app.feeRejectedReason && (
        <FeeReceiptFix app={app} onDone={(application) => setMe({ ...me, application })} />
      )}

      {tab === "status" && <Messages />}
    </div>
  );
}

// After an offer: accept it, then pay the acceptance fee and the school fees, all here (2026-10-21). Each payment is
// a bank payment; the applicant uploads the receipt and Accounts confirms it. When both are confirmed the matric
// number is issued automatically (or after the department HOD approves, if the institution asked for that).
function AdmissionOffer({ onChanged }) {
  const [offer, setOffer] = useState(undefined);
  const [error, setError] = useState(null);
  const load = useCallback(() => {
    applicantApi.admission().then((r) => setOffer(r.offer)).catch((err) => setError(err.message));
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  function changed(next) {
    setOffer(next);
    onChanged?.();
  }
  if (error) return <p className="dash-error">{error}</p>;
  if (!offer || offer.status === "withdrawn") return null;
  return (
    <section className="card apply-section">
      <h3>Your admission offer</h3>
      <p className="dash-sub" style={{ marginTop: 0 }}>
        {offer.programmeName || offer.departmentName} · {offer.sessionName} · {offer.institutionName}
      </p>
      <OfferSteps offer={offer} />
      {offer.status === "admitted" ? (
        <div className="apply-status stage-offered" style={{ padding: 12, borderRadius: 8 }}>
          <div className="apply-status-label">Admitted</div>
          <p style={{ margin: "6px 0 0" }}>
            Your matric number: <strong className="mono">{offer.matricNumber}</strong>
          </p>
          <p className="dash-sub" style={{ marginBottom: 0 }}>We have emailed you how to sign in to the student portal. Welcome!</p>
        </div>
      ) : (
        <>
          <LetterAndAccept offer={offer} onDone={changed} />
          {offer.status !== "offer_sent" && <FeesToPay offer={offer} onDone={changed} />}
          {offer.status === "forwarded_to_hod" && (
            <p className="dash-sub">Both payments are confirmed. Your department's HOD is completing your admission; your matric number will appear here.</p>
          )}
        </>
      )}
    </section>
  );
}

function OfferSteps({ offer }) {
  const f = offer.fees;
  const steps = [
    ["Accept the offer", offer.status !== "offer_sent"],
    ["Pay the acceptance fee", f.acceptanceFee.confirmed],
    ["Pay the school fees", f.schoolFees.confirmed],
    ["Get your matric number", offer.status === "admitted"],
  ];
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, margin: "4px 0 14px" }}>
      {steps.map(([label, done], i) => {
        const current = !done && steps.slice(0, i).every(([, d]) => d);
        return (
          <span
            key={label}
            style={{
              padding: "4px 10px",
              borderRadius: 999,
              fontSize: 13,
              border: "1px solid",
              borderColor: done ? "#1e7d3a" : current ? "currentColor" : "#ccc",
              color: done ? "#1e7d3a" : current ? undefined : "#888",
              fontWeight: current ? 600 : 400,
            }}
          >
            {done ? "✓" : `${i + 1}.`} {label}
          </span>
        );
      })}
    </div>
  );
}

function LetterAndAccept({ offer, onDone }) {
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  async function download() {
    setError(null);
    try {
      const url = URL.createObjectURL(await applicantApi.offerLetter());
      const a = document.createElement("a");
      a.href = url;
      a.download = "offer-letter.pdf";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) {
      setError(err.message);
    }
  }
  async function accept(e) {
    e.preventDefault();
    if (!file) return setError("Choose your signed acceptance letter.");
    setBusy(true);
    setError(null);
    try {
      onDone((await applicantApi.acceptOffer(file)).offer);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div style={{ marginBottom: 12 }}>
      {error && <p className="dash-error">{error}</p>}
      <div className="apply-actions" style={{ justifyContent: "flex-start", marginTop: 0 }}>
        <button className="btn" type="button" onClick={download}>Download offer letter</button>
        {offer.acceptanceLetterUrl && (
          <a className="btn" href={offer.acceptanceLetterUrl} target="_blank" rel="noreferrer">Your signed letter</a>
        )}
      </div>
      {offer.status === "offer_sent" && (
        <form onSubmit={accept} style={{ marginTop: 10 }}>
          <p style={{ margin: "0 0 6px" }}>
            Print the offer letter, sign it, then upload a scan or photo of it to accept.
            {offer.acceptBy && <> Accept by <strong>{new Date(offer.acceptBy).toLocaleDateString()}</strong>.</>}
          </p>
          <div className="apply-grid">
            <label className="apply-field">
              Signed acceptance letter (PDF, JPEG or PNG)
              <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            </label>
          </div>
          <div className="apply-actions" style={{ justifyContent: "flex-start" }}>
            <button className="btn primary" type="submit" disabled={busy}>{busy ? "Uploading…" : "Accept the offer"}</button>
          </div>
        </form>
      )}
    </div>
  );
}

function FeesToPay({ offer, onDone }) {
  const f = offer.fees;
  return (
    <div>
      <h4 style={{ margin: "8px 0 4px" }}>Pay your fees</h4>
      <p className="dash-sub" style={{ marginTop: 0 }}>
        Pay into {f.bank.accountName || "the university's account"}
        {f.bank.bankName ? `, ${f.bank.bankName}` : ""}
        {f.bank.accountNumber ? <>, account <strong className="mono">{f.bank.accountNumber}</strong></> : null}. Write{" "}
        <strong className="mono">{f.paymentCode}</strong> as the payment description, then upload the receipt here. Accounts checks each receipt.
      </p>
      <FeeRow kind="acceptance" title="Acceptance fee" fee={f.acceptanceFee} currency={f.currency} locked={false} onDone={onDone} />
      <FeeRow
        kind="school"
        title="School fees (first year)"
        fee={f.schoolFees}
        currency={f.currency}
        locked={!f.acceptanceFee.confirmed}
        lockedNote="Pay this after Accounts confirms your acceptance fee."
        onDone={onDone}
      />
      {offer.completionNote && f.acceptanceFee.confirmed && f.schoolFees.confirmed && (
        <p className="dash-sub">Both payments are confirmed. The university is finishing your admission; your matric number will appear here.</p>
      )}
    </div>
  );
}

function FeeRow({ kind, title, fee, currency, locked, lockedNote, onDone }) {
  const [file, setFile] = useState(null);
  const [reference, setReference] = useState(fee.receiptReference || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [open, setOpen] = useState(false);
  async function send(e) {
    e.preventDefault();
    if (!file) return setError("Choose the receipt file.");
    setBusy(true);
    setError(null);
    try {
      onDone((await applicantApi.uploadAdmissionReceipt(kind, file, reference)).offer);
      setOpen(false);
      setFile(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  const state = fee.confirmed
    ? "Confirmed by Accounts ✓"
    : fee.rejectedReason
      ? "Receipt not accepted — upload a new one"
      : fee.receiptUploaded
        ? "Receipt sent — waiting for Accounts"
        : locked
          ? lockedNote
          : "Not paid yet";
  const showForm = !fee.confirmed && !locked && (open || !fee.receiptUploaded || fee.rejectedReason);
  return (
    <div style={{ borderTop: "1px solid var(--line, #e3e3e3)", padding: "10px 0" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <strong>{title}: {money(fee.amount, currency)}</strong>
        <span>{state}</span>
      </div>
      {fee.rejectedReason && !fee.confirmed && (
        <p className="apply-missing" style={{ margin: "6px 0" }}>
          <strong>Accounts said:</strong> {fee.rejectedReason}
        </p>
      )}
      {fee.receiptUploaded && (
        <p className="dash-sub" style={{ margin: "4px 0" }}>
          {fee.receiptUrl ? <a href={fee.receiptUrl} target="_blank" rel="noreferrer">Your receipt</a> : "Receipt"}
          {fee.receiptReference ? ` · reference ${fee.receiptReference}` : ""}
          {fee.receiptAt ? ` · sent ${new Date(fee.receiptAt).toLocaleDateString()}` : ""}
          {!fee.confirmed && !fee.rejectedReason && !open && (
            <>
              {" · "}
              <button type="button" className="btn tiny" onClick={() => setOpen(true)}>Replace</button>
            </>
          )}
        </p>
      )}
      {fee.amount == null && !fee.confirmed && <p className="dash-sub" style={{ margin: "4px 0" }}>The amount is not set yet — ask the admissions office.</p>}
      {showForm && (
        <form onSubmit={send}>
          {error && <p className="dash-error">{error}</p>}
          <div className="apply-grid">
            <label className="apply-field">
              Payment reference on the receipt
              <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. teller or transaction number" />
            </label>
            <label className="apply-field">
              Receipt (PDF, JPEG or PNG)
              <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            </label>
          </div>
          <div className="apply-actions" style={{ justifyContent: "flex-start" }}>
            <button className="btn primary" type="submit" disabled={busy}>{busy ? "Uploading…" : "Send receipt to Accounts"}</button>
          </div>
        </form>
      )}
    </div>
  );
}

// Accounts rejected the application fee receipt: upload a correct one.
function FeeReceiptFix({ app, onDone }) {
  const [file, setFile] = useState(null);
  const [reference, setReference] = useState(app.paymentReference || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  async function send(e) {
    e.preventDefault();
    if (!file) return setError("Choose the receipt file.");
    setBusy(true);
    setError(null);
    try {
      const r = await applicantApi.uploadFeeReceipt(file, reference);
      onDone(r.application);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="card apply-section" onSubmit={send}>
      <h3>Upload a correct payment receipt</h3>
      <p className="apply-missing" style={{ marginTop: 0 }}>
        <strong>Accounts could not confirm your application fee:</strong> {app.feeRejectedReason}
      </p>
      {error && <p className="dash-error">{error}</p>}
      <div className="apply-grid">
        <label className="apply-field">
          Payment reference on the receipt
          <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. teller or transaction number" />
        </label>
        <label className="apply-field">
          Receipt (PDF, JPEG or PNG)
          <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        </label>
      </div>
      <div className="apply-actions">
        <button className="btn primary" type="submit" disabled={busy}>{busy ? "Uploading…" : "Send new receipt to Accounts"}</button>
      </div>
    </form>
  );
}

// Messages from the admissions office (exam date, venue, link…) — the same
// text that was emailed, kept here in case the email went to spam.
function Messages() {
  const [messages, setMessages] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    applicantApi.messages().then((r) => setMessages(r.messages)).catch((err) => setError(err.message));
  }, []);
  if (error) return <p className="dash-error">{error}</p>;
  if (!messages) return null;
  return (
    <section className="card apply-messages">
      <h3>Messages from the admissions office{messages.length ? ` (${messages.length})` : ""}</h3>
      {messages.length === 0 ? (
        <p className="dash-sub" style={{ marginBottom: 0 }}>No messages yet. Notices about the entrance exam and your admission will appear here and in your email.</p>
      ) : (
        <ul>
          {messages.map((m) => (
            <li key={m.id}>
              <div className="apply-message-head">
                <strong>{m.subject}</strong>
                <span className="dash-sub" style={{ marginBottom: 0 }}>{new Date(m.sentAt).toLocaleString()}</span>
              </div>
              <Linkified text={m.body} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Linkified({ text }) {
  const parts = String(text).split(/(https?:\/\/[^\s]+)/g);
  return (
    <p className="apply-message-body">
      {parts.map((part, i) =>
        /^https?:\/\//.test(part) ? (
          <a key={i} href={part} target="_blank" rel="noreferrer">{part}</a>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </p>
  );
}

function TakeTest({ submitted }) {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    applicantApi.tests().then(setData).catch((err) => setError(err.message));
  }, []);

  async function start(test) {
    setBusy(test.id);
    setError(null);
    try {
      const { session } = await applicantApi.startTest(test.id);
      if (session.status === "submitted" || session.status === "auto_submitted") navigate(`/session/${session.id}/submitted`);
      else if (session.started_at) navigate(`/session/${session.id}/exam`);
      else navigate(`/session/${session.id}/device-check`);
    } catch (err) {
      setError(err.message);
      setBusy(null);
    }
  }

  if (!submitted) return <div className="card apply-section"><p className="dash-sub" style={{ margin: 0 }}>Submit your application first. Once it's accepted for the entrance test, the test will appear here.</p></div>;
  if (error) return <div className="error-box">{error}</div>;
  if (!data) return <p className="dash-sub">Loading…</p>;

  return (
    <div className="card apply-section">
      <h3>Entrance test</h3>
      {data.tests.length === 0 ? (
        <p className="dash-sub" style={{ margin: 0 }}>
          You haven't been scheduled for a test yet. Once your application is confirmed, the test will appear here — watch your email for the date and time.
        </p>
      ) : (
        <>
          <p className="dash-sub">
            <strong>Venue:</strong> Online (on Varsitor, in this portal).<br />
            <strong>Time:</strong> as shown in the table below, in your own time zone.<br />
            <strong>Rules:</strong> keep no phone or any other electronic device with you or within sight, apart from the device you are using for the test. Your laptop or phone camera must be working. A laptop is preferred; use a phone only if you do not have access to a laptop.<br />
            You'll do a quick device check before the test starts. Your exam number is <strong className="mono">{data.applicationNumber}</strong>.
          </p>
          <table className="data-table">
            <thead><tr><th>Test</th><th>Opens</th><th>Closes</th><th>Duration</th><th></th></tr></thead>
            <tbody>
              {data.tests.map((t) => {
                const now = Date.now();
                const notYet = now < new Date(t.startsAt).getTime();
                const closed = now > new Date(t.endsAt).getTime();
                const done = t.sessionStatus === "submitted" || t.sessionStatus === "auto_submitted";
                return (
                  <tr key={t.id}>
                    <td><strong>{t.title}</strong></td>
                    <td>{new Date(t.startsAt).toLocaleString()}</td>
                    <td>{new Date(t.endsAt).toLocaleString()}</td>
                    <td>{t.durationMinutes} min</td>
                    <td>
                      {done ? (
                        <span className="apply-doc-ok">✓ Submitted</span>
                      ) : closed && !t.sessionStarted ? (
                        <span className="dash-sub">Closed</span>
                      ) : notYet ? (
                        <span className="dash-sub">Not open yet</span>
                      ) : (
                        <button type="button" className="btn primary" disabled={busy === t.id} onClick={() => start(t)}>
                          {busy === t.id ? "Opening…" : t.sessionStarted ? "Continue test" : "Start test"}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}

function Results({ result, submitted }) {
  if (!submitted) return <div className="card apply-section"><p className="dash-sub" style={{ margin: 0 }}>Submit your application first.</p></div>;
  if (!result?.released) {
    return (
      <div className="card apply-section">
        <h3>Entrance exam result</h3>
        <p className="dash-sub" style={{ margin: 0 }}>Results haven't been released yet. We'll email you, and your result will appear here.</p>
      </div>
    );
  }
  const passed = result.outcome === "passed";
  const below = result.outcome === "below_cutoff";
  return (
    <div className={`card apply-status stage-${passed ? "offered" : below ? "not_offered" : "scored"}`}>
      <span className="eyebrow">Entrance exam result</span>
      {result.score == null ? (
        <p style={{ margin: "6px 0 0" }}>No score is recorded for you. If you sat the test, please contact the admissions office.</p>
      ) : (
        <>
          <div className="apply-status-label">{result.score} / {result.max}</div>
          {result.cutoff != null && (
            <p style={{ margin: 0 }}>
              Cut-off for your programme: <strong>{result.cutoff}</strong> —{" "}
              {passed ? <strong style={{ color: "#2f7d4f" }}>you passed.</strong> : <strong style={{ color: "#b0413e" }}>below the cut-off.</strong>}
            </p>
          )}
        </>
      )}
    </div>
  );
}

function blankJamb(programme) {
  const subjects = programme?.requiredJambSubjects || [];
  return [0, 1, 2, 3].map((i) => ({ subject: subjects[i] || (i === 0 ? "Use of English" : ""), score: "" }));
}

function blankWaec(programme) {
  const subjects = programme?.requiredWaecSubjects || [];
  return [0, 1, 2, 3, 4].map((i) => ({ subject: subjects[i] || "", grade: "", sitting: 1, optional: false }));
}

function formFrom(app, applicantEmail, programmes) {
  const programme = programmes.find((p) => p.id === app?.programmeId);
  const jamb = app?.jambSubjects?.length ? app.jambSubjects.map((r) => ({ subject: r.subject || "", score: r.score ?? "" })) : blankJamb(programme);
  while (jamb.length < 4) jamb.push({ subject: "", score: "" });
  const waec = app?.waecResults?.length ? app.waecResults : blankWaec(programme);
  const compulsory = waec.filter((r) => !r.optional).map((r) => ({ ...r, sitting: r.sitting || 1 }));
  while (compulsory.length < 5) compulsory.push({ subject: "", grade: "", sitting: 1, optional: false });
  const optional = waec.filter((r) => r.optional).map((r) => ({ ...r, sitting: r.sitting || 1 }));
  const country = app?.country || "Nigeria";
  return {
    programmeId: app?.programmeId || "",
    firstName: app?.firstName || "",
    middleName: app?.middleName || "",
    surname: app?.surname || "",
    certificateName: app?.certificateName || "",
    countryChoice: COUNTRIES.includes(country) ? country : "Other",
    countryOther: COUNTRIES.includes(country) ? "" : country,
    stateOfOrigin: app?.stateOfOrigin || "",
    stateOfResidence: app?.stateOfResidence || "",
    gender: app?.gender || "",
    dateOfBirth: app?.dateOfBirth || "",
    contactAddress: app?.contactAddress || "",
    guardianName: app?.guardianName || "",
    guardianPhone: app?.guardianPhone || "",
    email: app?.email || applicantEmail,
    phone: app?.phone || "",
    jambRegNumber: app?.jambRegNumber || "",
    jamb,
    waecExamNumber: app?.waecExamNumber || "",
    waecSittings: app?.waecSittings || 1,
    compulsory,
    optional,
    paymentReference: app?.paymentReference || "",
    // Postgraduate only
    firstDegreeTitle: app?.firstDegreeTitle || "",
    firstDegreeInstitution: app?.firstDegreeInstitution || "",
    firstDegreeYear: app?.firstDegreeYear ?? "",
    firstDegreeClass: app?.firstDegreeClass || "",
    firstDegreeCgpa: app?.firstDegreeCgpa ?? "",
    firstDegreeCgpaScale: app?.firstDegreeCgpaScale || 5,
    referees: [0, 1].map((i) => ({ ...BLANK_REFEREE, ...((app?.referees || [])[i] || {}) })),
  };
}

const BLANK_REFEREE = { name: "", institution: "", position: "", email: "", phone: "" };

function payloadFrom(form) {
  return {
    programmeId: form.programmeId || null,
    firstName: form.firstName,
    middleName: form.middleName,
    surname: form.surname,
    certificateName: form.certificateName,
    country: form.countryChoice === "Other" ? form.countryOther : form.countryChoice,
    stateOfOrigin: form.stateOfOrigin,
    stateOfResidence: form.stateOfResidence,
    gender: form.gender,
    dateOfBirth: form.dateOfBirth || null,
    contactAddress: form.contactAddress,
    guardianName: form.guardianName,
    guardianPhone: form.guardianPhone,
    email: form.email,
    phone: form.phone,
    jambRegNumber: form.jambRegNumber,
    jambSubjects: form.jamb.map((r) => ({ subject: r.subject, score: r.score === "" ? null : Number(r.score) })),
    waecExamNumber: form.waecExamNumber,
    waecSittings: form.waecSittings,
    waecResults: [
      ...form.compulsory.map((r) => ({ ...r, sitting: form.waecSittings === 2 ? r.sitting : 1, optional: false })),
      ...form.optional.filter((r) => r.subject).map((r) => ({ ...r, sitting: form.waecSittings === 2 ? r.sitting : 1, optional: true })),
    ],
    paymentReference: form.paymentReference,
    firstDegreeTitle: form.firstDegreeTitle,
    firstDegreeInstitution: form.firstDegreeInstitution,
    firstDegreeYear: form.firstDegreeYear === "" ? null : Number(form.firstDegreeYear),
    firstDegreeClass: form.firstDegreeClass || null,
    firstDegreeCgpaScale: Number(form.firstDegreeCgpaScale) === 4 ? 4 : 5,
    firstDegreeCgpa: form.firstDegreeCgpa === "" ? null : Number(form.firstDegreeCgpa),
    referees: form.referees,
  };
}

function ApplicationForm({ info, me, setMe }) {
  const lists = info.lists;
  const [form, setForm] = useState(() => {
    let source = me.application;
    if (!source?.programmeId) {
      try {
        const pref = sessionStorage.getItem(PREF_KEY);
        if (pref && info.programmes.some((p) => p.id === pref)) source = { ...(source || {}), programmeId: pref };
      } catch {
        /* storage unavailable */
      }
    }
    return formFrom(source, me.applicant.email, info.programmes);
  });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);
  const [missing, setMissing] = useState(null);
  const [uploading, setUploading] = useState(null);

  const programme = info.programmes.find((p) => p.id === form.programmeId);
  const pg = !!programme && isPostgrad(programme);
  const isNigeria = form.countryChoice === "Nigeria";
  const age = ageFrom(form.dateOfBirth);
  // Fee for the chosen programme's class; nothing until one is chosen.
  const feeAmount = applicationFeeFor(info, programme);
  const fee = feeAmount > 0;
  const docs = me.application?.documents || {};

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  function chooseProgramme(id) {
    const p = info.programmes.find((x) => x.id === id);
    // Pre-fill the subject rows with the programme's required subjects
    // when they're still empty — the applicant can change any of them.
    setForm((f) => {
      const next = { ...f, programmeId: id };
      if (p && f.jamb.every((r, i) => !r.score && (!r.subject || (i === 0 && r.subject === "Use of English")))) next.jamb = blankJamb(p);
      if (p && f.compulsory.every((r) => !r.grade)) next.compulsory = blankWaec(p);
      return next;
    });
  }

  async function save(quiet = false) {
    setSaving(true);
    setError(null);
    if (!quiet) setMessage(null);
    try {
      const { application } = await applicantApi.saveApplication(payloadFrom(form));
      setMe((m) => ({ ...m, application }));
      if (!quiet) setMessage("Progress saved. You can come back and finish later.");
      return application;
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function uploadDoc(slot, file) {
    if (!file) return;
    setUploading(slot);
    setError(null);
    try {
      if (!me.application) {
        const saved = await save(true);
        if (!saved) return;
      }
      const { application } = await applicantApi.uploadDocument(slot, file);
      setMe((m) => ({ ...m, application }));
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(null);
    }
  }

  async function submit() {
    setMissing(null);
    setMessage(null);
    const saved = await save(true);
    if (!saved) return;
    setSaving(true);
    try {
      const { application, confirmationEmailSent } = await applicantApi.submit();
      setMe((m) => ({ ...m, application }));
      setMessage(
        confirmationEmailSent
          ? "Application submitted successfully. A confirmation email has been sent to your email address."
          : "Application submitted successfully. Your application is recorded, but the confirmation email could not be sent right now. Please check your portal and contact the admissions office if needed."
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err.message);
      setMissing(err.missing);
    } finally {
      setSaving(false);
    }
  }

  const usedWaec = [...form.compulsory, ...form.optional].map((r) => r.subject).filter(Boolean);
  const usedJamb = form.jamb.map((r) => r.subject).filter(Boolean);

  return (
    <div className="apply-form">
      <Section n="1" title="Programme">
        <Field label="Programme you are applying for">
          <select value={form.programmeId} onChange={(e) => chooseProgramme(e.target.value)}>
            <option value="">Choose a programme…</option>
            {LEVELS.map((l) => {
              const items = info.programmes.filter((p) => programmeLevel(p) === l.key);
              return items.length ? (
                <optgroup key={l.key} label={l.label}>
                  {items.map((p) => (
                    <option key={p.id} value={p.id}>{p.degreeAwarded} — {p.departmentName}</option>
                  ))}
                </optgroup>
              ) : null;
            })}
          </select>
        </Field>
        {programme && (
          <div className="apply-programme-picked">
            <div><span className="dash-sub">Level</span><strong>{levelLabel(programme)}</strong></div>
            <div><span className="dash-sub">Degree awarded</span><strong>{programme.degreeAwarded}</strong></div>
            <div><span className="dash-sub">Duration</span><strong>{programme.durationYears} years</strong></div>
            <div><span className="dash-sub">{feeLabel(programme)}</span><strong>{programme.schoolFee != null ? money(programme.schoolFee, info.currency) : "To be announced"}</strong></div>
            <div><span className="dash-sub">Application fee</span><strong>{fee ? money(feeAmount, info.currency) : "Free"}</strong></div>
          </div>
        )}
      </Section>

      <Section n="2" title="Personal details">
        <div className="apply-grid">
          <Field label="First name"><input value={form.firstName} onChange={(e) => set({ firstName: e.target.value })} /></Field>
          <Field label="Middle name (if any)"><input value={form.middleName} onChange={(e) => set({ middleName: e.target.value })} /></Field>
          <Field label="Surname"><input value={form.surname} onChange={(e) => set({ surname: e.target.value })} /></Field>
        </div>
        <Field label="Your name as it should appear on your degree certificate">
          <input value={form.certificateName} onChange={(e) => set({ certificateName: e.target.value })} placeholder="e.g. Ebuka Chinedu Nwachukwu" />
        </Field>
        <div className="apply-grid">
          <Field label="Gender">
            <select value={form.gender} onChange={(e) => set({ gender: e.target.value })}>
              <option value="">Choose…</option>
              {lists.genders.map((g) => <option key={g}>{g}</option>)}
            </select>
          </Field>
          <Field label={`Date of birth${age != null ? ` (age ${age})` : ""}`}>
            <input type="date" value={form.dateOfBirth} onChange={(e) => set({ dateOfBirth: e.target.value })} />
          </Field>
          <Field label="Country">
            <select value={form.countryChoice} onChange={(e) => set({ countryChoice: e.target.value, stateOfOrigin: "", stateOfResidence: "" })}>
              {COUNTRIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
        </div>
        {form.countryChoice === "Other" && (
          <Field label="Country name"><input value={form.countryOther} onChange={(e) => set({ countryOther: e.target.value })} /></Field>
        )}
        <div className="apply-grid">
          <Field label="State of origin">
            {isNigeria ? (
              <select value={form.stateOfOrigin} onChange={(e) => set({ stateOfOrigin: e.target.value })}>
                <option value="">Choose…</option>
                {lists.nigerianStates.map((s) => <option key={s}>{s}</option>)}
              </select>
            ) : (
              <input value={form.stateOfOrigin} onChange={(e) => set({ stateOfOrigin: e.target.value })} />
            )}
          </Field>
          <Field label="State of residence">
            {isNigeria ? (
              <select value={form.stateOfResidence} onChange={(e) => set({ stateOfResidence: e.target.value })}>
                <option value="">Choose…</option>
                {lists.nigerianStates.map((s) => <option key={s}>{s}</option>)}
              </select>
            ) : (
              <input value={form.stateOfResidence} onChange={(e) => set({ stateOfResidence: e.target.value })} />
            )}
          </Field>
        </div>
      </Section>

      <Section n="3" title={pg ? "Contact and next of kin" : "Contact and guardian"}>
        <Field label="Contact address">
          <textarea rows={2} value={form.contactAddress} onChange={(e) => set({ contactAddress: e.target.value })} />
        </Field>
        <div className="apply-grid">
          <Field label="Your email address (Gmail preferred)"><input type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} /></Field>
          <Field label="Your phone number"><input type="tel" value={form.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="e.g. 0803 000 0000" /></Field>
        </div>
        <div className="apply-grid">
          <Field label={pg ? "Name of next of kin" : "Name of parent / guardian"}><input value={form.guardianName} onChange={(e) => set({ guardianName: e.target.value })} /></Field>
          <Field label={pg ? "Next of kin phone (optional)" : "Parent / guardian phone (optional)"}><input type="tel" value={form.guardianPhone} onChange={(e) => set({ guardianPhone: e.target.value })} /></Field>
        </div>
      </Section>

      {pg && (
        <PostgradSections form={form} set={set} programme={programme} degreeClasses={lists.degreeClasses || []} />
      )}

      {!pg && (<>
      <Section n="4" title="JAMB (UTME) result — 4 subjects">
        <Field label="JAMB registration number">
          <input value={form.jambRegNumber} onChange={(e) => set({ jambRegNumber: e.target.value.toUpperCase() })} />
        </Field>
        <table className="apply-results">
          <thead><tr><th>#</th><th>Subject</th><th>Score (out of 100)</th></tr></thead>
          <tbody>
            {form.jamb.map((row, i) => (
              <tr key={i}>
                <td>{i + 1}</td>
                <td>
                  <select
                    value={row.subject}
                    onChange={(e) => set({ jamb: form.jamb.map((r, k) => (k === i ? { ...r, subject: e.target.value } : r)) })}
                  >
                    <option value="">Choose subject…</option>
                    {lists.jambSubjects.map((s) => (
                      <option key={s} value={s} disabled={s !== row.subject && usedJamb.includes(s)}>{s}</option>
                    ))}
                  </select>
                </td>
                <td>
                  <input
                    type="number" min="0" max="100" style={{ width: 90 }}
                    value={row.score}
                    onChange={(e) => set({ jamb: form.jamb.map((r, k) => (k === i ? { ...r, score: e.target.value } : r)) })}
                  />
                </td>
              </tr>
            ))}
            <tr>
              <td></td>
              <td style={{ textAlign: "right" }}><strong>Total</strong></td>
              <td><strong>{form.jamb.reduce((sum, r) => sum + (Number(r.score) || 0), 0)}</strong> / 400</td>
            </tr>
          </tbody>
        </table>
        {programme && <p className="dash-sub">{programme.degreeAwarded} requires: {programme.requiredJambSubjects.join(", ")}.</p>}
      </Section>

      <Section n="5" title="WAEC (O-level) result — 5 compulsory + up to 2 optional">
        <div className="apply-grid">
          <Field label="WAEC examination number"><input value={form.waecExamNumber} onChange={(e) => set({ waecExamNumber: e.target.value })} /></Field>
          <Field label="Number of sittings">
            <select value={form.waecSittings} onChange={(e) => set({ waecSittings: Number(e.target.value) })}>
              <option value={1}>One sitting</option>
              <option value={2}>Two sittings</option>
            </select>
          </Field>
        </div>
        <table className="apply-results">
          <thead><tr><th>#</th><th>Subject</th><th>Grade</th>{form.waecSittings === 2 && <th>Sitting</th>}<th></th></tr></thead>
          <tbody>
            {form.compulsory.map((row, i) => (
              <WaecRow
                key={`c${i}`} n={i + 1} row={row} lists={lists} used={usedWaec} sittings={form.waecSittings}
                onChange={(r) => set({ compulsory: form.compulsory.map((x, k) => (k === i ? r : x)) })}
              />
            ))}
            {form.optional.map((row, i) => (
              <WaecRow
                key={`o${i}`} n={`+${i + 1}`} row={row} lists={lists} used={usedWaec} sittings={form.waecSittings} optional
                onChange={(r) => set({ optional: form.optional.map((x, k) => (k === i ? r : x)) })}
                onRemove={() => set({ optional: form.optional.filter((_, k) => k !== i) })}
              />
            ))}
          </tbody>
        </table>
        {form.optional.length < 2 && (
          <button type="button" className="btn tiny" onClick={() => set({ optional: [...form.optional, { subject: "", grade: "", sitting: 1, optional: true }] })}>
            + Add an optional subject
          </button>
        )}
        {programme && <p className="dash-sub" style={{ marginTop: 8 }}>{programme.degreeAwarded} requires a credit in: {programme.requiredWaecSubjects.join(", ")}.</p>}
      </Section>
      </>)}

      <Section n="6" title="Documents">
        <p className="dash-sub">
          PDF, JPEG or PNG, up to 5 MB each. The passport photograph must be a JPEG or PNG.
          {pg ? " The research proposal can also be a Word document." : ""}
        </p>
        <div className="apply-docs">
          {(pg
            ? [
                ["passport", "Passport photograph", "image/jpeg,image/png"],
                ["transcript", "Academic transcript (first degree)", "application/pdf,image/jpeg,image/png"],
                ["birth_certificate", "Birth certificate", "application/pdf,image/jpeg,image/png"],
                ["research_proposal", "Research proposal (optional)", "application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
              ]
            : [
                ["passport", "Passport photograph", "image/jpeg,image/png"],
                ["waec", "WAEC result / scratch card", "application/pdf,image/jpeg,image/png"],
                ["jamb", "JAMB result slip", "application/pdf,image/jpeg,image/png"],
                ["birth_certificate", "Birth certificate", "application/pdf,image/jpeg,image/png"],
              ]
          ).map(([slot, label, accept]) => (
            <DocUpload key={slot} label={label} accept={accept} doc={docs[slot]} busy={uploading === slot} onFile={(f) => uploadDoc(slot, f)} />
          ))}
        </div>
      </Section>

      {fee && (
        <Section n="7" title="Application fee">
          <p>
            Pay <strong>{money(feeAmount, info.currency)}</strong> ({levelLabel(programme).toLowerCase()} application fee) into {info.bank.name || "the university account"}
            {info.bank.accountName ? ` — ${info.bank.accountName}` : ""}{info.bank.accountNumber ? `, account ${info.bank.accountNumber}` : ""}.
            The Accounts office confirms your payment after you submit.
          </p>
          <div className="apply-grid">
            <Field label="Payment reference on your receipt">
              <input value={form.paymentReference} onChange={(e) => set({ paymentReference: e.target.value })} />
            </Field>
            <DocUpload label="Payment receipt" accept="application/pdf,image/jpeg,image/png" doc={docs.receipt} busy={uploading === "receipt"} onFile={(f) => uploadDoc("receipt", f)} />
          </div>
        </Section>
      )}

      {error && <div className="error-box">{error}</div>}
      {missing && missing.length > 0 && (
        <div className="apply-missing">
          <strong>Still needed before you can submit:</strong>
          <ul>{missing.map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      )}
      {message && <p className="dash-notice">{message}</p>}

      <div className="apply-actions">
        <button type="button" className="btn" onClick={() => save()} disabled={saving}>{saving ? "Saving…" : "Save progress"}</button>
        <button type="button" className="btn primary" onClick={submit} disabled={saving}>Submit application</button>
      </div>
      <p className="dash-sub">Once submitted, your application can't be changed.</p>
    </div>
  );
}

// Postgraduate: first degree + two academic referees, in place of JAMB/WAEC.
function PostgradSections({ form, set, programme, degreeClasses }) {
  const years = [];
  for (let y = new Date().getFullYear(); y >= 1970; y -= 1) years.push(y);
  const minimums = pgMinimums(programme, degreeClasses);
  const setReferee = (i, patch) => set({ referees: form.referees.map((r, k) => (k === i ? { ...r, ...patch } : r)) });
  return (
    <>
      <Section n="4" title="Your first degree">
        <div className="apply-grid">
          <Field label="Degree obtained (e.g. B.Sc. Biochemistry)">
            <input value={form.firstDegreeTitle} onChange={(e) => set({ firstDegreeTitle: e.target.value })} />
          </Field>
          <Field label="Institution that awarded it">
            <input value={form.firstDegreeInstitution} onChange={(e) => set({ firstDegreeInstitution: e.target.value })} />
          </Field>
          <Field label="Year of graduation">
            <select value={form.firstDegreeYear} onChange={(e) => set({ firstDegreeYear: e.target.value })}>
              <option value="">Choose…</option>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </Field>
        </div>
        <div className="apply-grid">
          <Field label="Class of degree">
            <select value={form.firstDegreeClass} onChange={(e) => set({ firstDegreeClass: e.target.value })}>
              <option value="">Choose…</option>
              {degreeClasses.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </Field>
          <Field label="CGPA">
            <input
              type="number" min="0" max={form.firstDegreeCgpaScale} step="0.01" placeholder="e.g. 3.85"
              value={form.firstDegreeCgpa}
              onChange={(e) => set({ firstDegreeCgpa: e.target.value })}
            />
          </Field>
          <Field label="CGPA scale">
            <select value={form.firstDegreeCgpaScale} onChange={(e) => set({ firstDegreeCgpaScale: Number(e.target.value) })}>
              <option value={5}>Out of 5.0</option>
              <option value={4}>Out of 4.0</option>
            </select>
          </Field>
        </div>
        {minimums.length > 0 && (
          <p className="dash-sub">{programme.degreeAwarded} requires: {minimums.join(" · ")}.</p>
        )}
      </Section>

      <Section n="5" title="Academic referees — 2 required">
        <p className="dash-sub">Give two academics who know your work, for example a former lecturer or project supervisor.</p>
        {form.referees.map((r, i) => (
          <div key={i} className="apply-referee">
            <strong>Referee {i + 1}</strong>
            <div className="apply-grid">
              <Field label="Full name and title"><input value={r.name} onChange={(e) => setReferee(i, { name: e.target.value })} placeholder="e.g. Prof. Ada Okafor" /></Field>
              <Field label="Institution"><input value={r.institution} onChange={(e) => setReferee(i, { institution: e.target.value })} /></Field>
              <Field label="Position (optional)"><input value={r.position} onChange={(e) => setReferee(i, { position: e.target.value })} placeholder="e.g. Senior Lecturer" /></Field>
            </div>
            <div className="apply-grid">
              <Field label="Email address"><input type="email" value={r.email} onChange={(e) => setReferee(i, { email: e.target.value })} /></Field>
              <Field label="Phone (optional)"><input type="tel" value={r.phone} onChange={(e) => setReferee(i, { phone: e.target.value })} /></Field>
            </div>
          </div>
        ))}
      </Section>
    </>
  );
}

function Section({ n, title, children }) {
  return (
    <section className="card apply-section">
      <h3><span className="apply-step">{n}</span>{title}</h3>
      {children}
    </section>
  );
}

function Field({ label, children }) {
  return (
    <label className="apply-field">
      <span>{label}</span>
      {children}
    </label>
  );
}

function WaecRow({ n, row, lists, used, sittings, optional, onChange, onRemove }) {
  return (
    <tr>
      <td>{n}</td>
      <td>
        <select value={row.subject} onChange={(e) => onChange({ ...row, subject: e.target.value })}>
          <option value="">{optional ? "Optional subject…" : "Choose subject…"}</option>
          {lists.waecSubjects.map((s) => (
            <option key={s} value={s} disabled={s !== row.subject && used.includes(s)}>{s}</option>
          ))}
        </select>
      </td>
      <td>
        <select value={row.grade} onChange={(e) => onChange({ ...row, grade: e.target.value })} style={{ width: 90 }}>
          <option value="">Grade</option>
          {lists.waecGrades.map((g) => <option key={g}>{g}</option>)}
        </select>
      </td>
      {sittings === 2 && (
        <td>
          <select value={row.sitting || 1} onChange={(e) => onChange({ ...row, sitting: Number(e.target.value) })} style={{ width: 90 }}>
            <option value={1}>1st</option>
            <option value={2}>2nd</option>
          </select>
        </td>
      )}
      <td>{onRemove && <button type="button" className="btn tiny" onClick={onRemove}>Remove</button>}</td>
    </tr>
  );
}

function DocUpload({ label, accept, doc, busy, onFile }) {
  return (
    <div className="apply-doc">
      <div className="apply-doc-label">
        <strong>{label}</strong>
        {doc?.uploaded ? (
          <span className="apply-doc-ok">✓ Uploaded{doc.url && <> · <a href={doc.url} target="_blank" rel="noreferrer">view</a></>}</span>
        ) : (
          <span className="dash-sub">Not uploaded</span>
        )}
      </div>
      <input type="file" accept={accept} disabled={busy} onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
      {busy && <span className="dash-sub">Uploading…</span>}
    </div>
  );
}

function ApplicationSummary({ info, app }) {
  const programme = useMemo(() => info.programmes.find((p) => p.id === app.programmeId), [info, app]);
  const pg = programme ? isPostgrad(programme) : app.firstDegreeTitle != null && app.firstDegreeTitle !== "";
  const cls = (info.lists.degreeClasses || []).find((c) => c.key === app.firstDegreeClass);
  const academic = pg
    ? [
        ["First degree", `${app.firstDegreeTitle || "—"}, ${app.firstDegreeInstitution || "—"}${app.firstDegreeYear ? ` (${app.firstDegreeYear})` : ""}`],
        ["Class / CGPA", `${cls?.label || "—"} · ${app.firstDegreeCgpa != null ? `${Number(app.firstDegreeCgpa).toFixed(2)} / ${app.firstDegreeCgpaScale || 5}.0` : "—"}`],
        ...(app.referees || []).map((r, i) => [`Referee ${i + 1}`, [r.name, r.position, r.institution, r.email].filter(Boolean).join(" · ") || "—"]),
      ]
    : [
        ["JAMB", `${app.jambRegNumber || "—"} — ${app.jambSubjects.map((r) => `${r.subject} ${r.score}`).join(", ")} (total ${app.jambSubjects.reduce((s, r) => s + (Number(r.score) || 0), 0)})`],
        ["WAEC", `${app.waecExamNumber || "—"} — ${app.waecResults.map((r) => `${r.subject} ${r.grade}`).join(", ")}`],
      ];
  const rows = [
    ["Programme", programme?.degreeAwarded || "—"],
    ["Name", [app.firstName, app.middleName, app.surname].filter(Boolean).join(" ")],
    ["Name on certificate", app.certificateName],
    ["Gender", app.gender],
    ["Date of birth", app.dateOfBirth ? `${app.dateOfBirth} (age ${ageFrom(app.dateOfBirth)})` : "—"],
    ["Country / state of origin", `${app.country || "—"} / ${app.stateOfOrigin || "—"}`],
    ["State of residence", app.stateOfResidence],
    ["Address", app.contactAddress],
    ["Email / phone", `${app.email || "—"} / ${app.phone || "—"}`],
    [pg ? "Next of kin" : "Parent / guardian", `${app.guardianName || "—"}${app.guardianPhone ? ` (${app.guardianPhone})` : ""}`],
    ...academic,
    ["Submitted", app.submittedAt ? new Date(app.submittedAt).toLocaleString() : "—"],
  ];
  return (
    <div className="card apply-section">
      <h3>Your submitted application</h3>
      <table className="data-table">
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}><td style={{ width: 220 }}><strong>{k}</strong></td><td>{v || "—"}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
