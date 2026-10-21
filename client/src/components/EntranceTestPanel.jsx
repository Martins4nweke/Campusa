import { useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";
import CollapsibleSection from "./CollapsibleSection.jsx";

// Entrance tests (Admissions HOD, 2026-09-29) — one test per programme.
// Each test paper is a course in the admissions office, built and run with
// the normal staff tabs (Question builder -> Monitoring -> Grading). Here
// the HOD links each programme to its test, adds that programme's
// qualifying applicants to the paper's roster, and releases results.
// Online scores flow into the applications list once graded, and are
// judged against the programme's own pass mark.

function when(iso) {
  return iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
}

export default function EntranceTestPanel() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(null);

  function load() {
    staffApi.getEntranceTest().then(setData).catch((err) => setError(err.message));
  }
  useEffect(load, []);

  function flash(msg) {
    setNotice(msg);
    setTimeout(() => setNotice(null), 6000);
  }

  async function run(key, fn, msg) {
    setBusy(key);
    setError(null);
    try {
      const r = await fn();
      flash(typeof msg === "function" ? msg(r) : msg);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  }

  const tests = data ? data.papers.flatMap((c) => c.exams.map((e) => ({ ...e, paper: c }))) : [];
  const testById = new Map(tests.map((t) => [t.id, t]));

  function testLabel(t) {
    return `${t.paper.code} — ${t.title}`;
  }

  return (
    <CollapsibleSection
      title="Entrance tests"
      subtitle="Each programme takes its own test. Create a test paper below (Test papers), build the questions in Exams & Quizzes, then link it to its programme here. Scores flow into Applications for Admission automatically once graded, judged against that programme's pass mark."
      defaultOpen
    >
      {error && <p className="dash-error">{error}</p>}
      {notice && <p className="dash-notice">{notice}</p>}
      {!data ? (
        <p className="dash-sub">Loading…</p>
      ) : (
        <>
          <div className="row" style={{ gap: 16, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 12 }}>
            <label className="fee-field" style={{ minWidth: 280 }}>
              <span>Default test (for any programme without its own)</span>
              <select
                value={data.defaultExamId || ""}
                onChange={(e) => run("default", () => staffApi.saveEntranceTest({ defaultExamId: e.target.value || null }), "Default test saved.")}
              >
                <option value="">None</option>
                {tests.map((t) => <option key={t.id} value={t.id}>{testLabel(t)}</option>)}
              </select>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, paddingBottom: 8 }}>
              <input
                type="checkbox"
                checked={data.resultsReleased}
                onChange={(e) =>
                  run("release", () => staffApi.saveEntranceTest({ resultsReleased: e.target.checked }),
                    e.target.checked ? "Results released — applicants can now see their scores." : "Results hidden from applicants.")
                }
              />
              <strong>Results released to applicants</strong>
            </label>
          </div>

          {tests.length === 0 && (
            <p className="apply-missing" style={{ marginBottom: 12 }}>
              No tests yet. Create a test paper under <strong>Test papers</strong>, then its question setter adds the test in Exams & Quizzes and publishes it.
            </p>
          )}

          <div style={{ overflow: "auto", border: "1px solid var(--border)", borderRadius: 8 }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Programme</th>
                  <th>Test</th>
                  <th>Pass mark</th>
                  <th>Applicants</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {data.programmes.map((p) => {
                  const t = testById.get(p.examId || (p.usesDefault ? data.defaultExamId : null));
                  // Programme set to "No entrance test" (Programmes & pass marks -> Edit): nothing to link or roster.
                  if (p.noEntranceTest) {
                    return (
                      <tr key={p.id}>
                        <td>
                          {p.name}
                          <div className="dash-sub" style={{ marginBottom: 0 }}>
                            {p.departmentName}{p.acceptingApplications ? "" : " · not accepting applications"}
                          </div>
                        </td>
                        <td colSpan={2}><strong>No entrance test</strong><div className="dash-sub" style={{ marginBottom: 0 }}>Applicants who meet the other rules qualify straight away. Change it under Programmes &amp; pass marks.</div></td>
                        <td>{p.submittedCount} applied</td>
                        <td />
                      </tr>
                    );
                  }
                  return (
                    <tr key={p.id}>
                      <td>
                        {p.name}
                        <div className="dash-sub" style={{ marginBottom: 0 }}>
                          {p.departmentName}{p.acceptingApplications ? "" : " · not accepting applications"}
                        </div>
                      </td>
                      <td style={{ minWidth: 220 }}>
                        <select
                          value={p.examId || ""}
                          disabled={busy === `test-${p.id}`}
                          onChange={(e) => run(`test-${p.id}`, () => staffApi.setProgrammeTestPaper(p.id, e.target.value || null), `Test saved for ${p.name}.`)}
                        >
                          <option value="">{data.defaultExamId ? "Use the default test" : "No test yet"}</option>
                          {tests.map((x) => <option key={x.id} value={x.id}>{testLabel(x)}</option>)}
                        </select>
                        {t && (
                          <div className="dash-sub" style={{ marginBottom: 0, marginTop: 4 }}>
                            {when(t.startsAt)} → {when(t.endsAt)} · {t.durationMinutes} min · {t.submittedCount} submitted
                            {!t.isPublished && " · not published"}
                            {t.maxStudents ? ` · capacity ${t.maxStudents}` : ""}
                          </div>
                        )}
                      </td>
                      <td>
                        {p.cutoff != null ? <strong>{p.cutoff} / {data.maxScore}</strong> : <span className="dash-sub">Not set</span>}
                      </td>
                      <td>
                        {p.submittedCount} applied
                        <div className="dash-sub" style={{ marginBottom: 0 }}>{p.onRoster} on the test roster</div>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn tiny primary"
                          disabled={!t || busy === `sync-${p.id}`}
                          title={t ? "" : "Choose a test first"}
                          onClick={() =>
                            run(`sync-${p.id}`, () => staffApi.syncProgrammeRoster(p.id), (r) =>
                              `${p.name}: ${r.added} applicant${r.added === 1 ? "" : "s"} added to the test` +
                                (r.alreadyOn ? `, ${r.alreadyOn} already on it` : "") +
                                (r.notQualified ? ` · ${r.notQualified} not yet qualified (ineligible, or fee not confirmed)` : "") + "."
                            )
                          }
                        >
                          {busy === `sync-${p.id}` ? "Adding…" : "Add qualifying applicants"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {data.programmes.length === 0 && (
                  <tr><td colSpan={5} className="data-table-empty">No programmes yet — HODs create programmes for their departments.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="dash-sub" style={{ marginTop: 8 }}>
            “Add qualifying applicants” puts that programme's eligible applicants whose application fee is confirmed on its test's roster, under their
            application number. Run it again any time to add newcomers. Set pass marks under <strong>Programmes &amp; pass marks</strong>; raise a test's
            capacity in Exams & Quizzes to fit everyone.
          </p>
        </>
      )}
    </CollapsibleSection>
  );
}
