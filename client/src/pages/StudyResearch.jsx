import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { studyApi, getStudyToken } from "../lib/studyApi.js";

// Ossevia validation study (2026-11-10, stage 93): one link for people invited to take part. They read about the study,
// answer the eligibility questions, give consent, fill in a short background form, then wait for approval.
// When they finish, Ossevia opens free of charge for a set period on the same account.
const COURSES = [
  ["anatomy", "Anatomy"],
  ["kinesiology", "Kinesiology or biomechanics"],
  ["clinical", "Clinical rehabilitation (physiotherapy practice courses)"],
  ["none", "None of these"],
];
const when = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : "");
const wrap = { minHeight: "100vh", display: "flex", justifyContent: "center", padding: 16 };
const card = { width: "100%", maxWidth: 640, padding: 22, display: "flex", flexDirection: "column", gap: 14, alignSelf: "flex-start" };

function Choice({ label, value, onChange, options, name }) {
  return (
    <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
      <legend style={{ fontWeight: 600, marginBottom: 6 }}>{label}</legend>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {options.map(([v, t]) => (
          <label key={v} style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input type="radio" name={name} checked={value === v} onChange={() => onChange(v)} /> {t}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
function Field({ label, children }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
    </div>
  );
}

export default function StudyResearch() {
  const signedIn = !!getStudyToken();
  const [info, setInfo] = useState(null);
  const [me, setMe] = useState(null); // { role, application }
  const [step, setStep] = useState("intro"); // intro | screen | consent | background | done
  const [error, setError] = useState(null);
  const [reasons, setReasons] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sc, setSc] = useState({ track: "", course: "", courseName: "", teaching: "", lastTaught: "", years: "", institution: "", country: "", institutionType: "", builtOssevia: "", qualification: "", teachingSoon: "", hasDevice: "", adult: "" });
  const [ticks, setTicks] = useState({});
  const [bg, setBg] = useState({ courses: "", level: "", device: "", connection: "", dataCost: "", used3d: "", toolName: "", toolFrequency: "", comfort: "", teachingMode: "", classSize: "" });
  const setS = (k) => (v) => setSc((o) => ({ ...o, [k]: v }));
  const setB = (k) => (v) => setBg((o) => ({ ...o, [k]: v }));

  useEffect(() => {
    fetch(`${import.meta.env.VITE_API_URL || "/api"}/health`).catch(() => {}); // wakes the server while the person reads
    studyApi.researchInfo().then(setInfo).catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    if (!signedIn) return;
    studyApi.researchMe().then((r) => {
      setMe(r);
      if (r.application) setStep("done");
    }).catch((e) => setError(e.message));
  }, [signedIn]);

  async function screenNow(e) {
    e.preventDefault();
    setBusy(true); setError(null); setReasons(null);
    try {
      const r = await studyApi.researchScreen({ ...sc, years: sc.years === "" ? "" : Number(sc.years) });
      if (r.eligible) setStep("consent");
      else setReasons(r.reasons);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      await studyApi.researchApply({ screening: { ...sc, years: Number(sc.years) }, consent: ticks, background: { ...bg, comfort: Number(bg.comfort) } });
      const r = await studyApi.researchMe();
      setMe(r);
      setStep("done");
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function withdraw() {
    if (!window.confirm("Leave the study? Your access to Ossevia through the study closes now. You can ask for your answers to be removed until the analysis starts.")) return;
    setBusy(true); setError(null);
    try {
      await studyApi.researchWithdraw();
      setMe(await studyApi.researchMe());
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  const head = (
    <div>
      <h1 style={{ fontFamily: "var(--serif)", fontSize: 26, margin: 0 }}>Ossevia validation study</h1>
      <p className="dash-sub" style={{ margin: "4px 0 0" }}>For lecturers of anatomy, kinesiology and biomechanics, and clinical rehabilitation.</p>
    </div>
  );
  const errBox = error && <div className="error-box">{error}</div>;

  if (!info && !error) return <div style={{ padding: 40 }}>Loading...</div>;

  // Already applied: show where things stand.
  if (step === "done" && me?.application) {
    const a = me.application;
    return (
      <div style={wrap}>
        <div className="card" style={card}>
          {head}
          <p style={{ margin: 0 }}>Your research code is <strong>{a.researchCode}</strong>.</p>
          {a.status === "pending" && <p className="dash-notice" style={{ margin: 0 }}>Thank you. Your application is with the study team. Ossevia will open for you free of charge for a set period. Come back to this page to check.</p>}
          {a.status === "approved" && a.active && (
            <>
              <p className="dash-notice" style={{ margin: 0 }}>Ossevia is open for you free of charge until {when(a.accessEnd)}.</p>
              <Link className="btn primary" to="/study">Open Ossevia</Link>
              <a className="btn" href="/research/forms" target="_blank" rel="noopener noreferrer">Open the questionnaires in a new tab</a>
              <p className="dash-sub" style={{ margin: 0 }}>Keep the questionnaires open in a second tab while you use Ossevia. Your answers save as you go, so you can stop and come back later to finish.</p>
            </>
          )}
          {a.status === "approved" && a.ended && <p style={{ margin: 0 }}>Your study access ended on {when(a.accessEnd)}. Thank you for taking part.</p>}
          {a.status === "revoked" && <p style={{ margin: 0 }}>Your study access has been closed. Please contact the study team if you have questions.</p>}
          {a.status === "withdrawn" && <p style={{ margin: 0 }}>You have left the study. Thank you for your time.</p>}
          {errBox}
          {a.status !== "withdrawn" && <button className="btn" onClick={withdraw} disabled={busy}>Leave the study</button>}
        </div>
      </div>
    );
  }

  if (step === "intro") {
    const student = me?.role === "student";
    return (
      <div style={wrap}>
        <div className="card" style={card}>
          {head}
          <p style={{ margin: 0 }}>We are checking whether Ossevia is accurate, easy to use and useful for teaching. If you take part, you get free use of Ossevia for a set period and answer short questionnaires while you use it.</p>
          <div className="dash-sub" style={{ margin: 0, display: "flex", flexDirection: "column", gap: 3, fontSize: 13 }}>{(info?.teamLines || []).map((l) => <span key={l}>{l}</span>)}</div>
          <ol style={{ margin: 0, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 4 }}>
            <li>Check you can take part (about 2 minutes).</li>
            <li>Read about the study and give your consent.</li>
            <li>Answer a short form about your teaching.</li>
            <li>Ossevia opens for you straight away, free of charge, for a set period.</li>
          </ol>
          {errBox}
          {!signedIn && (
            <>
              <p className="dash-sub" style={{ margin: 0 }}>First sign in with your Ossevia lecturer account, or make one. It takes a minute and we confirm your email.</p>
              <Link className="btn primary" to="/start?next=/research">Sign in</Link>
              <Link className="btn" to="/start?next=/research&mode=signup&role=lecturer">Create a lecturer account</Link>
            </>
          )}
          {signedIn && student && <div className="error-box">This study needs a lecturer account. Please sign out and create a lecturer account with your email.</div>}
          {signedIn && !student && <button className="btn primary" onClick={() => setStep("screen")}>Start</button>}
        </div>
      </div>
    );
  }

  if (step === "screen") {
    return (
      <div style={wrap}>
        <form className="card" style={card} onSubmit={screenNow}>
          {head}
          <h2 style={{ fontSize: 18, margin: 0 }}>Can you take part?</h2>
          <Choice name="track" label="How would you like to take part?" value={sc.track} onChange={setS("track")} options={[["expert", "As an expert reviewer: I rate the accuracy of Ossevia's content"], ["lecturer", "As a lecturer: I try Ossevia in my teaching"]]} />
          <Choice name="course" label="Which course do you teach, or taught in the past 12 months?" value={sc.course} onChange={setS("course")} options={COURSES} />
          <Field label="Name of the course (for example Gross Anatomy II)"><input value={sc.courseName} onChange={(e) => setS("courseName")(e.target.value)} /></Field>
          <Choice name="teaching" label="Are you teaching it now?" value={sc.teaching} onChange={setS("teaching")} options={[["now", "Yes, now"], ["past", "No, but I taught it in the past 12 months"]]} />
          {sc.teaching === "past" && <Field label="Month you last taught it"><input type="month" value={sc.lastTaught} onChange={(e) => setS("lastTaught")(e.target.value)} /></Field>}
          <Field label="How many years have you taught in total?"><input type="number" min="0" step="0.5" value={sc.years} onChange={(e) => setS("years")(e.target.value)} /></Field>
          <Field label="Where do you teach? (institution)"><input value={sc.institution} onChange={(e) => setS("institution")(e.target.value)} /></Field>
          <Field label="Country"><input value={sc.country} onChange={(e) => setS("country")(e.target.value)} /></Field>
          <Choice name="itype" label="Type of institution" value={sc.institutionType} onChange={setS("institutionType")} options={[["university", "University"], ["college", "College of health sciences"], ["other", "Other"]]} />
          {sc.track === "expert" && <Field label="Your highest qualification, and your clinical or research standing in this field"><input value={sc.qualification} onChange={(e) => setS("qualification")(e.target.value)} /></Field>}
          <Choice name="built" label="Did you write or build any Ossevia content, or do you report to or study under the study leader?" value={sc.builtOssevia} onChange={setS("builtOssevia")} options={[["no", "No"], ["yes", "Yes"]]} />
          {sc.track === "lecturer" && <Choice name="soon" label="Will you be teaching during the next 4 to 6 weeks?" value={sc.teachingSoon} onChange={setS("teachingSoon")} options={[["yes", "Yes"], ["no", "No"]]} />}
          <Choice name="device" label="Can you use a phone or laptop for the study?" value={sc.hasDevice} onChange={setS("hasDevice")} options={[["yes", "Yes"], ["no", "No"]]} />
          <Choice name="adult" label="Are you 18 or older?" value={sc.adult} onChange={setS("adult")} options={[["yes", "Yes"], ["no", "No"]]} />
          {reasons && (
            <div className="error-box">
              <strong>Sorry, you cannot take part at the moment.</strong>
              <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{reasons.map((r) => <li key={r}>{r}</li>)}</ul>
            </div>
          )}
          {errBox}
          <button className="btn primary" type="submit" disabled={busy}>{busy ? "Please wait..." : "Check and continue"}</button>
        </form>
      </div>
    );
  }

  if (step === "consent") {
    const needed = (info?.consent || []).filter((c) => c.required).every((c) => ticks[c.key]);
    return (
      <div style={wrap}>
        <div className="card" style={card}>
          {head}
          <h2 style={{ fontSize: 18, margin: 0 }}>About the study</h2>
          <ul style={{ margin: 0, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 6 }}>{[...(info?.infoSheet || []), ...(info?.teamLines || [])].map((t) => <li key={t}>{t}</li>)}</ul>
          <h2 style={{ fontSize: 18, margin: "6px 0 0" }}>Your consent</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {(info?.consent || []).map((c) => (
              <label key={c.key} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                <input type="checkbox" checked={!!ticks[c.key]} onChange={(e) => setTicks((o) => ({ ...o, [c.key]: e.target.checked }))} style={{ marginTop: 3 }} />
                <span>{c.text}</span>
              </label>
            ))}
          </div>
          <button className="btn primary" disabled={!needed} onClick={() => setStep("background")}>I agree and want to continue</button>
          <button className="btn" onClick={() => setStep("screen")}>Back</button>
        </div>
      </div>
    );
  }

  if (step !== "background") return null;
  // background form
  return (
    <div style={wrap}>
      <form className="card" style={card} onSubmit={submit}>
        {head}
        <h2 style={{ fontSize: 18, margin: 0 }}>A little about your teaching</h2>
        <Field label="Which courses do you teach?"><input value={bg.courses} onChange={(e) => setB("courses")(e.target.value)} required /></Field>
        <Choice name="level" label="At what level?" value={bg.level} onChange={setB("level")} options={[["diploma", "Diploma"], ["undergraduate", "Undergraduate"], ["postgraduate", "Postgraduate"]]} />
        <Choice name="dev" label="Which device do you mainly use to prepare and teach?" value={bg.device} onChange={setB("device")} options={[["phone", "Phone"], ["laptop", "Laptop"], ["tablet", "Tablet"], ["other", "Other"]]} />
        <Choice name="conn" label="How is your internet connection where you teach and prepare?" value={bg.connection} onChange={setB("connection")} options={[["stable", "Stable"], ["limited", "Limited or unreliable"]]} />
        <Choice name="cost" label="Is the cost of data a problem for you?" value={bg.dataCost} onChange={setB("dataCost")} options={[["never", "Never"], ["sometimes", "Sometimes"], ["often", "Often"]]} />
        <Choice name="used" label="Have you used a 3D anatomy, biomechanics or similar teaching tool before?" value={bg.used3d} onChange={setB("used3d")} options={[["yes", "Yes"], ["no", "No"]]} />
        {bg.used3d === "yes" && (
          <>
            <Field label="Which tool?"><input value={bg.toolName} onChange={(e) => setB("toolName")(e.target.value)} /></Field>
            <Field label="How often do you use it?"><input value={bg.toolFrequency} onChange={(e) => setB("toolFrequency")(e.target.value)} /></Field>
          </>
        )}
        <Choice name="comfort" label="How comfortable are you with new teaching technology?" value={bg.comfort} onChange={setB("comfort")} options={[["1", "1 - not at all"], ["2", "2"], ["3", "3"], ["4", "4"], ["5", "5 - very"]]} />
        <Choice name="mode" label="How do you usually teach?" value={bg.teachingMode} onChange={setB("teachingMode")} options={[["in-person", "In person"], ["online", "Online"], ["both", "Both"]]} />
        <Choice name="size" label="Typical class size" value={bg.classSize} onChange={setB("classSize")} options={[["under-30", "Under 30"], ["30-100", "30 to 100"], ["over-100", "Over 100"]]} />
        {errBox}
        <button className="btn primary" type="submit" disabled={busy}>{busy ? "Please wait..." : "Send my application"}</button>
        <button type="button" className="btn" onClick={() => setStep("consent")}>Back</button>
      </form>
    </div>
  );
}
