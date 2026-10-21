import { useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";
import CollapsibleSection from "./CollapsibleSection.jsx";
import Disclosure from "./Disclosure.jsx";

// Applications for Admission (2026-09-29) — Registrar/VC and the
// Admissions HOD. Every submitted application with its eligibility check
// (and the reason when it fails), application fee status, and the
// entrance exam result against the programme's cut-off. Online test
// scores arrive automatically once graded; paper scores can be typed per
// applicant or uploaded as a CSV/Excel file.

const VIEWS = [
  ["all", "All", "total"],
  ["eligible", "Eligible", "eligible"],
  ["ineligible", "Not eligible", "ineligible"],
  ["awaiting_fee", "Fee not confirmed", "awaiting_fee"],
  ["awaiting_exam", "Awaiting entrance exam", "awaiting_exam"],
  ["qualified", "Passed cut-off", "qualified"],
  ["below_cutoff", "Below cut-off", "below_cutoff"],
  ["offered", "Offered", "offered"],
  ["not_offered", "Not offered", "not_offered"],
];

const STATUS_COLOR = {
  ineligible: "#b0413e",
  below_cutoff: "#b0413e",
  not_offered: "#b0413e",
  awaiting_fee: "#b7791f",
  awaiting_exam: "#b7791f",
  qualified: "#2f7d4f",
  offered: "#2f7d4f",
  scored: "var(--ink)",
};

const PAGE = 50;

function entranceText(e) {
  if (e.status === "not_required") return "No entrance test";
  if (e.score != null) {
    return `${e.score} / ${e.max}${e.cutoff != null ? ` (cut-off ${e.cutoff})` : ""}${e.source === "entered" ? " · entered" : e.source === "online" ? " · online" : ""}`;
  }
  if (e.testStatus === "awaiting_grading") return "Test taken — awaiting grading";
  if (e.testStatus === "in_progress") return "Test in progress";
  return "—";
}

export default function ApplicationsPanel({ defaultOpen = true, role = "registrar" }) {
  const isAdmissions = role === "admissions";
  const [data, setData] = useState(null);
  const [programmes, setProgrammes] = useState([]);
  const [filters, setFilters] = useState({ view: "all", programmeId: "", search: "", sessionId: "" });
  const [rows, setRows] = useState([]);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [ticked, setTicked] = useState(() => new Set());
  const [confirm, setConfirm] = useState(null); // "offer" | "not_offered"
  const [busy, setBusy] = useState(false);

  function load(nextOffset = 0, f = filters) {
    setLoading(true);
    setError(null);
    staffApi
      .listAdmissionApplications({ ...f, limit: PAGE, offset: nextOffset })
      .then((res) => {
        setData(res);
        if (nextOffset === 0) setTicked(new Set());
        setRows((prev) => (nextOffset === 0 ? res.applications : [...prev, ...res.applications]));
        setOffset(nextOffset);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load(0);
    staffApi.getAcademicStructure().then(({ programmes }) => setProgrammes(programmes || [])).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function pickView(view) {
    const f = { ...filters, view };
    setFilters(f);
    setOpenId(null);
    load(0, f);
  }

  function pickProgramme(programmeId) {
    const f = { ...filters, programmeId: programmeId || "" };
    setFilters(f);
    setOpenId(null);
    load(0, f);
  }

  function pickSession(sessionId) {
    const f = { ...filters, sessionId, programmeId: "" };
    setFilters(f);
    setOpenId(null);
    load(0, f);
  }

  function search(e) {
    e.preventDefault();
    setOpenId(null);
    load(0);
  }

  async function uploadScores(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    try {
      const r = await staffApi.uploadEntranceScores(file);
      setNotice(`Scores recorded for ${r.updated} applicant${r.updated === 1 ? "" : "s"}.${r.skipped.length ? ` ${r.skipped.length} row(s) skipped: ${r.skipped.slice(0, 3).map((s) => `row ${s.row} — ${s.reason}`).join("; ")}` : ""}`);
      load(0);
    } catch (err) {
      setError(err.message);
    }
  }

  function toggle(id) {
    setTicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const allTicked = rows.length > 0 && rows.every((r) => ticked.has(r.id));
  function toggleAll() {
    setTicked(allTicked ? new Set() : new Set(rows.map((r) => r.id)));
  }

  const tickedRows = rows.filter((r) => ticked.has(r.id));
  const offerable = tickedRows.filter((r) => r.status.key === "qualified" || r.status.key === "scored");
  const undecided = tickedRows.filter((r) => !r.registrarDecision);
  const closed = tickedRows.filter((r) => r.registrarDecision === "not_offered");

  async function decide(kind) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const ids = [...ticked];
      if (kind === "offer") {
        const r = await staffApi.offerApplications(ids, data?.sessionId);
        const parts = [];
        if (r.offered) {
          const where = r.batches.map((b) => `${b.departmentName}: ${b.count}`).join(", ");
          parts.push(
            r.offersSent
              ? `Offer letters sent to ${r.offersSent} applicant${r.offersSent === 1 ? "" : "s"} (${where}). They accept and pay in their applicant portal.` +
                  (r.emailsSkipped ? ` ${r.emailsSkipped} could not be emailed (email not set up or failed); they still see the offer in their portal.` : "")
              : `${r.offered} applicant${r.offered === 1 ? "" : "s"} approved (${where}). The Registrar approves the batch to send their offer letters.`
          );
        }
        if (r.skipped.length) parts.push(`${r.skipped.length} skipped — ${r.skipped.slice(0, 4).map((x) => `${x.name}: ${x.reason}`).join("; ")}${r.skipped.length > 4 ? "…" : ""}`);
        setNotice(parts.join(" ") || "Nothing to offer.");
      } else if (kind === "not_offered") {
        const r = await staffApi.notOfferApplications(ids);
        setNotice(`${r.updated} application${r.updated === 1 ? "" : "s"} marked not offered.${r.skipped ? ` ${r.skipped} already decided — skipped.` : ""}`);
      } else {
        const r = await staffApi.reopenApplications(ids);
        setNotice(`${r.updated} application${r.updated === 1 ? "" : "s"} reopened.`);
      }
      setConfirm(null);
      load(0);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const summary = data?.summary;

  return (
    <CollapsibleSection
      title={`Applications for Admission${summary ? ` (${summary.total})` : ""}`}
      subtitle={`Submitted applications${data?.sessionName ? ` for the ${data.sessionName} session` : ""}, checked automatically against the admission rules and each programme's entrance exam cut-off.`}
      defaultOpen={defaultOpen}
    >
      {error && <p className="dash-error">{error}</p>}
      {notice && <p className="dash-notice">{notice}</p>}

      {data?.sessions?.length > 0 && (
        <label className="row" style={{ gap: 8, alignItems: "center", marginBottom: 10, fontSize: 13.5 }}>
          <strong>Academic session</strong>
          <select value={filters.sessionId || data.sessionId || ""} onChange={(e) => pickSession(e.target.value)}>
            {!data.sessions.some((s) => s.id === data.sessionId) && data.sessionId && <option value={data.sessionId}>{data.sessionName}</option>}
            {data.sessions.map((s) => (
              <option key={s.id} value={s.id}>{s.name} · {s.applications} application{s.applications === 1 ? "" : "s"}</option>
            ))}
          </select>
        </label>
      )}

      {data?.byProgramme?.length > 0 && (
        <Disclosure title={`Applications by programme (${data.byProgramme.length})`} defaultOpen={false}>
          <div style={{ overflow: "auto", border: "1px solid var(--border)", borderRadius: 8, marginBottom: 10 }}>
            <table className="data-table app-byprog">
              <thead>
                <tr>
                  <th>Programme</th>
                  <th>Total</th>
                  <th>Eligible</th>
                  <th>Fee pending</th>
                  <th>Awaiting test</th>
                  <th>Passed</th>
                  <th>Below cut-off</th>
                  <th>Offered</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {data.byProgramme.map((b) => (
                  <tr key={b.programmeId || "none"} className={filters.programmeId === b.programmeId ? "app-row-ticked" : undefined}>
                    <td>
                      {b.programmeName}
                      <div className="dash-sub" style={{ marginBottom: 0 }}>{b.departmentName || "—"}{b.noEntranceTest ? " · no entrance test" : b.cutoff != null ? ` · cut-off ${b.cutoff}` : " · no cut-off set"}</div>
                    </td>
                    <td><strong>{b.total}</strong></td>
                    <td>{b.eligible}</td>
                    <td>{b.awaiting_fee}</td>
                    <td>{b.awaiting_exam}</td>
                    <td style={{ color: "#2f7d4f" }}>{b.qualified}</td>
                    <td style={{ color: "#b0413e" }}>{b.below_cutoff}</td>
                    <td>{b.offered}</td>
                    <td>
                      {b.programmeId && (
                        <button type="button" className={`btn tiny${filters.programmeId === b.programmeId ? " primary" : ""}`}
                          onClick={() => pickProgramme(filters.programmeId === b.programmeId ? "" : b.programmeId)}>
                          {filters.programmeId === b.programmeId ? "Showing" : "Show list"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Disclosure>
      )}

      <div className="row" style={{ gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
        {VIEWS.map(([value, label, key]) => (
          <button key={value} type="button" className={`btn tiny${filters.view === value ? " primary" : ""}`} onClick={() => pickView(value)}>
            {label}{summary ? ` · ${summary[key] ?? 0}` : ""}
          </button>
        ))}
      </div>

      <form onSubmit={search} className="row" style={{ gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <input
          placeholder="Search name, email, phone or application number"
          value={filters.search}
          onChange={(e) => setFilters({ ...filters, search: e.target.value })}
          style={{ flex: 2, minWidth: 220 }}
        />
        <select value={filters.programmeId} onChange={(e) => setFilters({ ...filters, programmeId: e.target.value })} style={{ minWidth: 200 }}>
          <option value="">All programmes</option>
          {programmes.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button className="btn primary" type="submit" disabled={loading}>Search</button>
        <label className="btn" style={{ cursor: "pointer" }} title="CSV or Excel with an 'application number' (or 'email') column and a 'score' column — for a paper entrance exam, or corrections.">
          Upload entrance scores
          <input type="file" accept=".csv,.xlsx,.xls" hidden onChange={uploadScores} />
        </label>
      </form>

      <p className="dash-sub" style={{ marginBottom: 6 }}>
        {data ? `${data.total} application${data.total === 1 ? "" : "s"}${rows.length < data.total ? ` — showing ${rows.length}` : ""}` : "Loading…"}
      </p>

      {ticked.size > 0 && (
        <div className="app-actionbar">
          <strong>{ticked.size} ticked</strong>
          {confirm ? (
            <>
              <span>
                {confirm === "offer"
                  ? isAdmissions
                    ? `Approve ${offerable.length} applicant${offerable.length === 1 ? "" : "s"} for admission? The offer letters go out after the Registrar approves (or at once, if your institution lets the Admissions office send offers).`
                    : `Offer admission to ${offerable.length} applicant${offerable.length === 1 ? "" : "s"}? The offer letters are sent now; they accept and pay in their applicant portal.`
                  : `Mark ${undecided.length} applicant${undecided.length === 1 ? "" : "s"} as not offered?`}
              </span>
              <button type="button" className="btn tiny primary" disabled={busy} onClick={() => decide(confirm)}>{busy ? "Working…" : "Yes, continue"}</button>
              <button type="button" className="btn tiny" disabled={busy} onClick={() => setConfirm(null)}>Cancel</button>
            </>
          ) : (
            <>
              <button type="button" className="btn tiny primary" disabled={offerable.length === 0} title="Only applicants who passed the cut-off (and have a confirmed fee) can be offered." onClick={() => setConfirm("offer")}>
                {isAdmissions ? "Approve for admission" : "Offer admission"} ({offerable.length})
              </button>
              <button type="button" className="btn tiny" disabled={undecided.length === 0} onClick={() => setConfirm("not_offered")}>
                Not offered ({undecided.length})
              </button>
              {closed.length > 0 && (
                <button type="button" className="btn tiny" disabled={busy} onClick={() => decide("reopen")}>Undo “not offered” ({closed.length})</button>
              )}
              <button type="button" className="btn tiny" onClick={() => document.getElementById("email-applicants")?.scrollIntoView({ behavior: "smooth", block: "start" })}>
                Email ticked
              </button>
              <button type="button" className="btn tiny" onClick={() => setTicked(new Set())}>Clear</button>
            </>
          )}
        </div>
      )}

      <div style={{ overflow: "auto", maxHeight: 560, border: "1px solid var(--border)", borderRadius: 8 }}>
        <table className="data-table">
          <thead style={{ position: "sticky", top: 0, background: "var(--surface)", zIndex: 1 }}>
            <tr>
              <th style={{ width: 32 }}>
                <input type="checkbox" aria-label="Tick all shown" checked={allTicked} onChange={toggleAll} />
              </th>
              <th>Applicant</th>
              <th>Programme</th>
              <th>JAMB / degree</th>
              <th>Entrance exam</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => [
              <tr key={a.id} className={ticked.has(a.id) ? "app-row-ticked" : undefined}>
                <td>
                  <input type="checkbox" aria-label={`Tick ${a.name}`} checked={ticked.has(a.id)} onChange={() => toggle(a.id)} />
                </td>
                <td>
                  {a.name}
                  <div className="mono dash-sub" style={{ marginBottom: 0 }}>{a.applicationNumber}</div>
                </td>
                <td>{a.programmeName}</td>
                <td>
                  {a.level === "postgraduate" ? (
                    <>
                      {a.degreeClassLabel || "—"}
                      <div className="dash-sub" style={{ marginBottom: 0 }}>CGPA {a.cgpaText || "—"}</div>
                    </>
                  ) : (
                    <>
                      {a.jambTotal}
                      {a.jambCutoff != null && <div className="dash-sub" style={{ marginBottom: 0 }}>cut-off {a.jambCutoff}</div>}
                    </>
                  )}
                </td>
                <td style={{ fontSize: 13 }}>{entranceText(a.entrance)}</td>
                <td>
                  <strong style={{ color: STATUS_COLOR[a.status.key] }}>{a.status.label}</strong>
                  {!a.eligible && (
                    <ul className="app-reasons">
                      {a.reasons.map((r) => <li key={r}>{r}</li>)}
                    </ul>
                  )}
                </td>
                <td>
                  <button type="button" className={`btn tiny${openId === a.id ? " primary" : ""}`} onClick={() => setOpenId(openId === a.id ? null : a.id)}>
                    {openId === a.id ? "Close" : "View"}
                  </button>
                  {a.email && (
                    <a className="btn tiny" style={{ marginLeft: 6 }} href={`mailto:${a.email}`} title={`Write to ${a.email} in your email app`}>
                      Email
                    </a>
                  )}
                </td>
              </tr>,
              openId === a.id && (
                <tr key={`${a.id}-detail`} className="data-table-subrow">
                  <td colSpan={7}>
                    <ApplicationDetail id={a.id} max={data.entranceExamMaxScore} onScoreSaved={() => load(0)} />
                  </td>
                </tr>
              ),
            ])}
            {rows.length === 0 && !loading && (
              <tr><td colSpan={7} className="data-table-empty">No applications match.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {data && rows.length < data.total && (
        <button type="button" className="btn" style={{ marginTop: 10 }} disabled={loading} onClick={() => load(offset + PAGE)}>
          {loading ? "Loading…" : "Load more"}
        </button>
      )}

      <EmailApplicants programmes={programmes} ticked={tickedRows} sessionId={data?.sessionId} />
    </CollapsibleSection>
  );
}

function ApplicationDetail({ id, max, onScoreSaved }) {
  const [app, setApp] = useState(null);
  const [error, setError] = useState(null);
  const [score, setScore] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    staffApi
      .getAdmissionApplication(id)
      .then(({ application }) => {
        setApp(application);
        setScore(application.entrance.source === "entered" ? String(application.entrance.score) : "");
      })
      .catch((err) => setError(err.message));
  }, [id]);

  async function saveScore() {
    setSaving(true);
    setError(null);
    try {
      await staffApi.setEntranceScore(id, score);
      onScoreSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (error) return <p className="dash-error">{error}</p>;
  if (!app) return <p className="dash-sub">Loading…</p>;

  const isPg = app.level === "postgraduate";
  const docs = isPg
    ? [
        ["passport", "Passport photo"],
        ["birthCertificate", "Birth certificate"],
        ["transcript", "Transcript"],
        ["researchProposal", "Research proposal (optional)"],
        ["receipt", "Fee receipt"],
      ]
    : [
        ["passport", "Passport photo"],
        ["waec", "WAEC result"],
        ["jamb", "JAMB slip"],
        ["birthCertificate", "Birth certificate"],
        ["receipt", "Fee receipt"],
      ];

  return (
    <div className="app-detail">
      <div className="app-detail-top">
        {app.documents.passport?.url && <img src={app.documents.passport.url} alt="Passport" className="app-passport" />}
        <div className="app-facts">
          <div><span>Name on certificate</span>{app.certificateName}</div>
          <div><span>Gender / age</span>{app.gender} · {app.age ?? "—"} (born {app.dateOfBirth})</div>
          <div><span>State of origin / residence</span>{app.stateOfOrigin} / {app.stateOfResidence} ({app.country})</div>
          <div><span>Contact</span>{app.email ? <a href={`mailto:${app.email}`} title="Write to this applicant in your email app">{app.email}</a> : "—"} · {app.phone}</div>
          <div><span>Address</span>{app.contactAddress}</div>
          <div><span>Parent / guardian</span>{app.guardianName}{app.guardianPhone ? ` · ${app.guardianPhone}` : ""}</div>
          <div><span>Application fee</span>{app.feeStatus === "confirmed" ? "Confirmed" : app.feeStatus === "awaiting" ? `Not yet confirmed (ref ${app.paymentReference || "—"})` : "Not required"}</div>
        </div>
      </div>

      {isPg ? (
        <>
          <div className="app-results">
            <div>
              <strong>First degree</strong>
              <table className="data-table">
                <tbody>
                  <tr><td>Degree</td><td>{app.firstDegreeTitle || "—"}</td></tr>
                  <tr><td>Institution</td><td>{app.firstDegreeInstitution || "—"}</td></tr>
                  <tr><td>Year</td><td>{app.firstDegreeYear || "—"}</td></tr>
                  <tr><td>Class</td><td>{app.degreeClassLabel || "—"}</td></tr>
                  <tr><td>CGPA</td><td>{app.cgpaText || "—"}</td></tr>
                </tbody>
              </table>
            </div>
            <div>
              <strong>Academic referees</strong>
              <table className="data-table">
                <tbody>
                  {(app.referees || []).map((r, i) => (
                    <tr key={i}>
                      <td>
                        {r.name}
                        <div className="dash-sub" style={{ marginBottom: 0 }}>{r.institution}{r.position ? ` · ${r.position}` : ""}</div>
                      </td>
                      <td>{r.email}{r.phone ? ` · ${r.phone}` : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <p className="dash-sub">Minimum for {app.programmeName}: {app.minRequirementText || "not set"}.</p>
        </>
      ) : (
        <>
      <div className="app-results">
        <div>
          <strong>JAMB</strong> <span className="dash-sub">{app.jambRegNumber}</span>
          <table className="data-table">
            <tbody>
              {app.jambSubjects.map((r) => (
                <tr key={r.subject}><td>{r.subject}{app.requiredJamb.includes(r.subject) ? " *" : ""}</td><td>{r.score}</td></tr>
              ))}
              <tr><td><strong>Total</strong></td><td><strong>{app.jambTotal}</strong></td></tr>
            </tbody>
          </table>
        </div>
        <div>
          <strong>WAEC</strong> <span className="dash-sub">{app.waecExamNumber} · {app.waecSittings} sitting{app.waecSittings === 1 ? "" : "s"}</span>
          <table className="data-table">
            <tbody>
              {app.waecResults.map((r, i) => (
                <tr key={i}>
                  <td>{r.subject}{app.requiredWaec.includes(r.subject) ? " *" : ""}{r.optional ? " (optional)" : ""}</td>
                  <td>{r.grade}{app.waecSittings === 2 ? ` · sitting ${r.sitting}` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="dash-sub">* required for {app.programmeName}.</p>
        </>
      )}

      <div className="row" style={{ gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <strong>Documents:</strong>
        {docs.map(([k, label]) =>
          app.documents[k]?.url ? (
            <a key={k} href={app.documents[k].url} target="_blank" rel="noreferrer">{label}</a>
          ) : (
            <span key={k} className="dash-sub" style={{ marginBottom: 0 }}>{label}: {app.documents[k]?.uploaded ? "uploaded" : "none"}</span>
          )
        )}
      </div>

      <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 12 }}>
        <strong>Entrance exam score:</strong>
        <span>{entranceText(app.entrance)}</span>
        <input type="number" min="0" max={max} step="0.5" placeholder={`Type score (0–${max})`} value={score} onChange={(e) => setScore(e.target.value)} style={{ width: 150 }} />
        <button type="button" className="btn tiny primary" disabled={saving} onClick={saveScore}>{score === "" ? "Clear typed score" : "Save score"}</button>
        <span className="dash-sub" style={{ marginBottom: 0 }}>A typed score (paper exam) replaces the online one.</span>
      </div>
    </div>
  );
}

// Email applicants — subject + message to everyone, eligible only, those
// who passed, one programme, or the ticked applicants. Each message also
// appears in the applicant's portal (Admission status tab).
const AUDIENCES = [
  ["all", "All applicants"],
  ["eligible", "Eligible applicants only"],
  ["ineligible", "Not eligible applicants"],
  ["qualified", "Applicants who passed the cut-off"],
  ["offered", "Applicants offered admission"],
  ["programme", "One programme"],
  ["selected", "Ticked applicants"],
];

function EmailApplicants({ programmes, ticked, sessionId }) {
  const [audience, setAudience] = useState("all");
  const [programmeId, setProgrammeId] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [history, setHistory] = useState(null);
  const [openMsg, setOpenMsg] = useState(null);

  function loadHistory() {
    staffApi.listApplicantMessages().then(setHistory).catch(() => {});
  }
  useEffect(loadHistory, []);

  // While any message is still sending, refresh its counts.
  useEffect(() => {
    if (!history?.messages?.some((m) => m.emailStatus === "sending")) return undefined;
    const t = setTimeout(loadHistory, 4000);
    return () => clearTimeout(t);
  }, [history]);

  async function send(e) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (audience === "selected" && ticked.length === 0) return setError("Tick applicants in the list above first.");
    if (audience === "programme" && !programmeId) return setError("Choose the programme.");
    setSending(true);
    try {
      const payload =
        audience === "selected"
          ? { subject, body, sessionId, audience: "selected", applicationIds: ticked.map((r) => r.id) }
          : { subject, body, sessionId, audience: "filter", view: audience === "programme" ? "all" : audience, programmeId: audience === "programme" ? programmeId : undefined };
      const r = await staffApi.sendApplicantMessage(payload);
      setNotice(
        r.emailConfigured
          ? `Sending to ${r.message.recipientCount} applicant${r.message.recipientCount === 1 ? "" : "s"}. It also appears in their application portal.`
          : `Saved for ${r.message.recipientCount} applicant${r.message.recipientCount === 1 ? "" : "s"} — it shows in their application portal. Email is not set up on the server yet, so no emails were sent.`
      );
      setSubject("");
      setBody("");
      loadHistory();
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div id="email-applicants" className="app-email">
      <h3>Email applicants</h3>
      <p className="dash-sub">For the entrance exam date, venue, time and link, or any other notice. Each message also appears in the applicant’s portal.</p>
      {error && <p className="dash-error">{error}</p>}
      {notice && <p className="dash-notice">{notice}</p>}
      <form onSubmit={send} className="app-email-form">
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <label className="app-email-field">
            Send to
            <select value={audience} onChange={(e) => setAudience(e.target.value)}>
              {AUDIENCES.map(([v, l]) => (
                <option key={v} value={v}>{v === "selected" ? `${l} (${ticked.length})` : l}</option>
              ))}
            </select>
          </label>
          {audience === "programme" && (
            <label className="app-email-field">
              Programme
              <select value={programmeId} onChange={(e) => setProgrammeId(e.target.value)}>
                <option value="">Choose…</option>
                {programmes.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          )}
        </div>
        <label className="app-email-field">
          Subject
          <input value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Entrance examination — date and venue" required />
        </label>
        <label className="app-email-field">
          Message
          <textarea
            value={body}
            rows={6}
            maxLength={10000}
            onChange={(e) => setBody(e.target.value)}
            placeholder={"Dear applicant,\n\nThe entrance examination holds on …\nVenue: …\nTime: …\nLink: …"}
            required
          />
        </label>
        <div>
          <button type="submit" className="btn primary" disabled={sending}>{sending ? "Sending…" : "Send message"}</button>
        </div>
      </form>

      {history?.messages?.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <strong>Sent messages</strong>
          <ul className="app-email-history">
            {history.messages.map((m) => (
              <li key={m.id}>
                <button type="button" className="app-email-subject" onClick={() => setOpenMsg(openMsg === m.id ? null : m.id)}>
                  {m.subject}
                </button>
                <span className="dash-sub" style={{ marginBottom: 0 }}>
                  {" "}· {m.audience} · {m.recipientCount} recipient{m.recipientCount === 1 ? "" : "s"} ·{" "}
                  {m.emailStatus === "not_configured"
                    ? "portal only (email not set up)"
                    : m.emailStatus === "sending"
                      ? `emailing… ${m.emailedCount}/${m.recipientCount}`
                      : `${m.emailedCount} emailed${m.failedCount ? `, ${m.failedCount} failed` : ""}`}
                  {" "}· {m.sentBy || "—"} · {new Date(m.createdAt).toLocaleString()}
                </span>
                {openMsg === m.id && <pre className="app-email-body">{m.body}</pre>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
