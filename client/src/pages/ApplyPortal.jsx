import { useEffect, useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  applicantApi,
  getApplicantToken,
  getApplicantInstitution,
  setApplicantSession,
  clearApplicantSession,
} from "../lib/applicantApi.js";
import "./Onboarding.css";
import "./Apply.css";
import { logoSrc } from "../lib/useInstitutionLogo.js";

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
    <div className="apply-shell">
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
    </div>
  );
}

// ---------------------------------------------------------------------
// Signed out: programmes + create account / sign in
// ---------------------------------------------------------------------
function Landing({ info, short, onSignedIn }) {
  return (
    <div className="apply-landing">
      <section>
        <OpenBanner info={info} />
        <h2 className="apply-h2">Programmes open for application</h2>
        <ProgrammeList info={info} />
        {info.applicationFee != null && info.applicationFee > 0 && (
          <div className="card apply-card">
            <strong>Application fee: {money(info.applicationFee, info.currency)}</strong>
            <p className="dash-sub" style={{ marginBottom: 0 }}>
              Pay into {info.bank.name || "the university account"}
              {info.bank.accountName ? ` — ${info.bank.accountName}` : ""}
              {info.bank.accountNumber ? `, account ${info.bank.accountNumber}` : ""}, then upload the receipt with your application.
            </p>
          </div>
        )}
      </section>
      <aside>
        <AuthCard short={short} open={info.applicationsOpen} onSignedIn={onSignedIn} />
      </aside>
    </div>
  );
}

function OpenBanner({ info }) {
  return info.applicationsOpen ? (
    <div className="apply-banner open">
      Applications are open{info.closeDate ? ` until ${new Date(info.closeDate).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}` : ""}.
    </div>
  ) : (
    <div className="apply-banner closed">Applications are closed at the moment. You can still sign in to track an application you've already made.</div>
  );
}

function ProgrammeList({ info }) {
  if (info.programmes.length === 0) return <p className="dash-sub">No programmes are open for application yet.</p>;
  return (
    <div className="apply-programmes">
      {info.programmes.map((p) => (
        <div key={p.id} className="card apply-programme">
          <div className="apply-programme-head">
            <strong>{p.degreeAwarded}</strong>
            <span className="dash-sub">{p.durationYears} year{p.durationYears === 1 ? "" : "s"}</span>
          </div>
          <div className="dash-sub">
            {p.departmentName}{p.facultyName ? ` · ${p.facultyName}` : ""}
          </div>
          <div className="apply-programme-fee">
            School fees (100 Level): <strong>{p.schoolFee != null ? money(p.schoolFee, info.currency) : "To be announced"}</strong>
          </div>
          <details>
            <summary>Required subjects</summary>
            <p className="dash-sub"><strong>JAMB:</strong> {p.requiredJambSubjects.join(", ")}</p>
            <p className="dash-sub" style={{ marginBottom: 0 }}><strong>WAEC (credit or better):</strong> {p.requiredWaecSubjects.join(", ")}</p>
          </details>
        </div>
      ))}
    </div>
  );
}

function AuthCard({ short, open, onSignedIn }) {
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
    <div className="card apply-auth">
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
            <input
              id="ap-pass"
              type="password"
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

  const tabs = [
    ["application", "My application"],
    ["test", "Take test"],
    ["results", "Results"],
    ["status", "Admission status"],
  ];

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

      {tab === "status" && submitted && !app.paymentConfirmed && app.feeRejectedReason && (
        <FeeReceiptFix app={app} onDone={(application) => setMe({ ...me, application })} />
      )}

      {tab === "status" && <Messages />}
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
            Use a laptop or desktop with a working camera. You'll do a quick device check before the test starts. Your exam number is <strong className="mono">{data.applicationNumber}</strong>.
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
  };
}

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
  };
}

function ApplicationForm({ info, me, setMe }) {
  const lists = info.lists;
  const [form, setForm] = useState(() => formFrom(me.application, me.applicant.email, info.programmes));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);
  const [missing, setMissing] = useState(null);
  const [uploading, setUploading] = useState(null);

  const programme = info.programmes.find((p) => p.id === form.programmeId);
  const isNigeria = form.countryChoice === "Nigeria";
  const age = ageFrom(form.dateOfBirth);
  const fee = info.applicationFee != null && info.applicationFee > 0;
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
            {info.programmes.map((p) => (
              <option key={p.id} value={p.id}>{p.degreeAwarded} — {p.departmentName}</option>
            ))}
          </select>
        </Field>
        {programme && (
          <div className="apply-programme-picked">
            <div><span className="dash-sub">Degree awarded</span><strong>{programme.degreeAwarded}</strong></div>
            <div><span className="dash-sub">Duration</span><strong>{programme.durationYears} years</strong></div>
            <div><span className="dash-sub">School fees (100 Level)</span><strong>{programme.schoolFee != null ? money(programme.schoolFee, info.currency) : "To be announced"}</strong></div>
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

      <Section n="3" title="Contact and guardian">
        <Field label="Contact address">
          <textarea rows={2} value={form.contactAddress} onChange={(e) => set({ contactAddress: e.target.value })} />
        </Field>
        <div className="apply-grid">
          <Field label="Your email address (Gmail preferred)"><input type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} /></Field>
          <Field label="Your phone number"><input type="tel" value={form.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="e.g. 0803 000 0000" /></Field>
        </div>
        <div className="apply-grid">
          <Field label="Name of parent / guardian"><input value={form.guardianName} onChange={(e) => set({ guardianName: e.target.value })} /></Field>
          <Field label="Parent / guardian phone (optional)"><input type="tel" value={form.guardianPhone} onChange={(e) => set({ guardianPhone: e.target.value })} /></Field>
        </div>
      </Section>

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

      <Section n="6" title="Documents">
        <p className="dash-sub">PDF, JPEG or PNG, up to 5 MB each. The passport photograph must be a JPEG or PNG.</p>
        <div className="apply-docs">
          {[
            ["passport", "Passport photograph", "image/jpeg,image/png"],
            ["waec", "WAEC result / scratch card", "application/pdf,image/jpeg,image/png"],
            ["jamb", "JAMB result slip", "application/pdf,image/jpeg,image/png"],
            ["birth_certificate", "Birth certificate", "application/pdf,image/jpeg,image/png"],
          ].map(([slot, label, accept]) => (
            <DocUpload key={slot} label={label} accept={accept} doc={docs[slot]} busy={uploading === slot} onFile={(f) => uploadDoc(slot, f)} />
          ))}
        </div>
      </Section>

      {fee && (
        <Section n="7" title="Application fee">
          <p>
            Pay <strong>{money(info.applicationFee, info.currency)}</strong> into {info.bank.name || "the university account"}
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
    ["Parent / guardian", `${app.guardianName || "—"}${app.guardianPhone ? ` (${app.guardianPhone})` : ""}`],
    ["JAMB", `${app.jambRegNumber || "—"} — ${app.jambSubjects.map((r) => `${r.subject} ${r.score}`).join(", ")} (total ${app.jambSubjects.reduce((s, r) => s + (Number(r.score) || 0), 0)})`],
    ["WAEC", `${app.waecExamNumber || "—"} — ${app.waecResults.map((r) => `${r.subject} ${r.grade}`).join(", ")}`],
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
