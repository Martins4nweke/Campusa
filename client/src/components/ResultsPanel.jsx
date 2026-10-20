import { useEffect, useState } from "react";
import "./ResultsPanel.css";
import TemplateButton from "./TemplateButton.jsx";

// Shared "Results" panel — the progressive-disclosure / detail-modal
// pattern decided with Uchay 2026-09-29 (see
// varsitor-pending-corrections.md "C. Results entry, bulk upload &
// role-based results UI"): a compact list (name, matric, year of study)
// with a view icon per row, opening a large centered modal that shows
// the actual result spreadsheet. Used by every role in the approval
// chain, in two shapes:
//
//   mode="narrow"  — Coordinator only. List = students on ONE course.
//                    Modal = that course's CA/Exam/Combined + (if the
//                    course is in raw-score mode) editable score fields.
//   mode="broad"   — HOD/Dean/Registrar. List = every student in that
//                    role's own scope (department/faculty/institution).
//                    Modal = a full CGPA-style spreadsheet, every course
//                    the student has ever taken institution-wide,
//                    grouped by semester/session — same shape the
//                    transcript itself groups by. A course row awaiting
//                    THIS role's own decision gets an inline Approve/
//                    Return action (see onDecide) — "only a result
//                    that's actually been viewed can be approved."
//
// The caller supplies plain async functions (already scoped to a
// course/department/faculty via staffApi) rather than this component
// knowing about roles or URLs at all.
export default function ResultsPanel({
  mode,
  title = "Results",
  fetchList,
  fetchDetail,
  onSaveRawScore,      // narrow only: (matric, caScore, mainScore) => Promise
  onDownloadTemplate,  // narrow only: () => Promise
  onBulkUpload,        // narrow or HOD-broad: (file) => Promise<{updated, skipped}>
  onDecide,            // broad only: (courseId, approve) => Promise
  awaitingStatus,      // broad only: result_status string that means "awaiting my decision"
  decideLabel = "Decide",
  onDownloadResultSheet, // broad only: (courseId) => Promise — opens the stamped Result Sheet PDF
}) {
  const [students, setStudents] = useState([]);
  const [loadError, setLoadError] = useState(null);
  const [search, setSearch] = useState("");
  const [openMatric, setOpenMatric] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailError, setDetailError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState({ caScore: "", mainScore: "" });
  const [uploadResult, setUploadResult] = useState(null);
  // "Hide/View" toggle (see varsitor-pending-corrections.md "T1. Styling
  // pass" — collapse before showing the full table) — the list starts
  // collapsed; a search or bulk-upload action opens it automatically
  // since the person clearly wants to see the result of what they just did.
  const [listOpen, setListOpen] = useState(false);

  function reloadList() {
    fetchList()
      .then((res) => setStudents(res.students || []))
      .catch((err) => setLoadError(err.message));
  }

  useEffect(() => {
    reloadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openStudent(matric) {
    setOpenMatric(matric);
    setDetail(null);
    setDetailError(null);
    fetchDetail(matric)
      .then((res) => {
        setDetail(res);
        if (mode === "narrow" && res.result) {
          setDraft({
            caScore: res.result.hasEntry ? String(res.result.caEarned ?? "") : "",
            mainScore: res.result.hasEntry ? String(res.result.mainEarned ?? "") : "",
          });
        }
      })
      .catch((err) => setDetailError(err.message));
  }

  function closeModal() {
    setOpenMatric(null);
    setDetail(null);
    setDetailError(null);
  }

  async function saveScore() {
    setBusy(true);
    setDetailError(null);
    try {
      const { result } = await onSaveRawScore(openMatric, draft.caScore, draft.mainScore);
      setDetail((prev) => ({ ...prev, result }));
    } catch (err) {
      setDetailError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function decide(courseId, approve) {
    setBusy(true);
    setDetailError(null);
    try {
      await onDecide(courseId, approve);
      openStudent(openMatric); // refresh the modal's own data
      reloadList();
    } catch (err) {
      setDetailError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleUpload(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setUploadResult(null);
    try {
      const res = await onBulkUpload(file);
      setUploadResult(res);
      setListOpen(true);
      reloadList();
    } catch (err) {
      setUploadResult({ error: err.message });
    } finally {
      setBusy(false);
    }
  }

  const filtered = search.trim()
    ? students.filter(
        (s) =>
          s.full_name?.toLowerCase().includes(search.trim().toLowerCase()) ||
          s.matric_number?.toLowerCase().includes(search.trim().toLowerCase())
      )
    : students;

  return (
    <div className="card builder-card results-panel">
      <div className="builder-exam-head" style={{ marginBottom: listOpen ? 10 : 0 }}>
        <span className="eyebrow">{title}{students.length > 0 ? ` (${students.length})` : ""}</span>
        <div className="row" style={{ gap: 8 }}>
          {onDownloadTemplate && (
            <TemplateButton onDownload={onDownloadTemplate} />
          )}
          {!onDownloadTemplate && onBulkUpload && <TemplateButton template="hodResults" />}
          {onBulkUpload && (
            <label className="btn" style={{ cursor: "pointer" }}>
              Bulk upload
              <input type="file" accept=".csv,.xlsx,.xls" onChange={handleUpload} hidden />
            </label>
          )}
          <button className="btn tiny" onClick={() => setListOpen((v) => !v)}>{listOpen ? "Hide" : "View"}</button>
        </div>
      </div>

      {loadError && <p className="dash-error">{loadError}</p>}
      {uploadResult && (
        uploadResult.error ? (
          <p className="dash-error">{uploadResult.error}</p>
        ) : (
          <p className="dash-notice">
            Updated {uploadResult.updated} score(s).
            {uploadResult.skipped?.length > 0 && ` ${uploadResult.skipped.length} row(s) skipped — hover for reasons.`}
          </p>
        )
      )}

      {listOpen && (
        <>
          <input
            placeholder="Search name or matric…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ marginBottom: 8, minWidth: 220 }}
          />
          <table className="data-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Matric number</th>
                <th>Year of study</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s) => (
                <tr key={s.matric_number}>
                  <td>{s.full_name}</td>
                  <td className="mono">{s.matric_number}</td>
                  <td>{s.level ? `${s.level}L` : "—"}</td>
                  <td>
                    <button className="btn tiny" onClick={() => openStudent(s.matric_number)}>View</button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={4} className="data-table-empty">{students.length === 0 ? "No students yet." : "No match for that search."}</td></tr>
              )}
            </tbody>
          </table>
        </>
      )}

      {openMatric && (
        <div className="results-modal-overlay" onClick={closeModal}>
          <div className="results-modal" onClick={(e) => e.stopPropagation()}>
            <div className="results-modal-head">
              <div>
                <strong>{students.find((s) => s.matric_number === openMatric)?.full_name || openMatric}</strong>
                <span className="mono dash-sub" style={{ marginLeft: 8 }}>{openMatric}</span>
              </div>
              <button className="btn tiny" onClick={closeModal}>Close</button>
            </div>

            {detailError && <p className="dash-error">{detailError}</p>}

            {!detail ? (
              <p className="dash-sub">Loading…</p>
            ) : mode === "narrow" ? (
              <NarrowDetail
                course={detail.course}
                result={detail.result}
                draft={draft}
                setDraft={setDraft}
                onSave={onSaveRawScore ? saveScore : null}
                busy={busy}
              />
            ) : (
              <BroadDetail
                semesters={detail.semesters}
                cgpa={detail.cgpa}
                totalCreditUnits={detail.totalCreditUnits}
                awaitingStatus={awaitingStatus}
                onDecide={onDecide ? decide : null}
                decideLabel={decideLabel}
                onDownloadResultSheet={onDownloadResultSheet}
                busy={busy}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function NarrowDetail({ course, result, draft, setDraft, onSave, busy }) {
  if (!result) return <p className="dash-sub">No result yet.</p>;
  return (
    <div>
      <p className="dash-sub">
        {course.code} — {course.weights ? `assignments ${course.weights.assignment}%, quizzes ${course.weights.quiz}%, exam ${course.weights.exam}%` : `CA counts ${course.caWeightPercent}%, the exam ${100 - course.caWeightPercent}%`}.
        {course.resultEntryMode === "raw" && ` Raw-score entry: CA out of ${course.rawCaMaxScore}, Exam out of ${course.rawMainMaxScore}.`}
      </p>
      <table className="data-table">
        <thead>
          <tr><th>CA</th><th>Exam</th><th>Combined</th></tr>
        </thead>
        <tbody>
          <tr>
            <td>{result.caEarned}/{result.caPossible} ({result.caPercent.toFixed(1)}%)</td>
            <td>{result.mainEarned}/{result.mainPossible} ({result.mainPercent.toFixed(1)}%)</td>
            <td><strong>{result.combined.toFixed(1)}%</strong></td>
          </tr>
        </tbody>
      </table>

      {onSave && (
        course.editable ? (
          <div className="results-raw-entry">
            <label>
              CA score (out of {course.rawCaMaxScore})
              <input type="number" min="0" max={course.rawCaMaxScore} step="0.5" value={draft.caScore}
                onChange={(e) => setDraft((d) => ({ ...d, caScore: e.target.value }))} />
            </label>
            <label>
              Exam score (out of {course.rawMainMaxScore})
              <input type="number" min="0" max={course.rawMainMaxScore} step="0.5" value={draft.mainScore}
                onChange={(e) => setDraft((d) => ({ ...d, mainScore: e.target.value }))} />
            </label>
            <button className="btn primary" disabled={busy} onClick={onSave}>Save</button>
            <p className="dash-sub">Editable and re-saveable any time before this course is submitted onward.</p>
          </div>
        ) : (
          <p className="dash-sub">This course has already been submitted onward — scores can no longer be edited here.</p>
        )
      )}
    </div>
  );
}

// Mirrors resultSheetAvailable() in server/src/lib/resultSheet.js — a
// course still with the coordinator, or bounced back to hod_returned,
// has nothing stamped yet to show a download link for.
const RESULT_SHEET_UNAVAILABLE_STATUSES = ["draft", "submitted_to_hod", "hod_returned"];

function BroadDetail({ semesters, cgpa, totalCreditUnits, awaitingStatus, onDecide, decideLabel, onDownloadResultSheet, busy }) {
  if (!semesters || semesters.length === 0) return <p className="dash-sub">No results recorded yet.</p>;
  return (
    <div>
      <p className="dash-sub">
        Cumulative CGPA: <strong>{cgpa != null ? Number(cgpa).toFixed(2) : "—"}</strong> · {totalCreditUnits} credit unit(s) completed
      </p>
      {semesters.map((sem) => (
        <div key={`${sem.academicSessionId}|${sem.term}`} className="results-semester-block">
          <div className="results-semester-head">
            <strong>{sem.sessionName} — {sem.term}</strong>
            <span>GPA: {sem.gpa != null ? sem.gpa.toFixed(2) : "—"}</span>
          </div>
          <table className="data-table">
            <thead>
              <tr>
                <th>Code</th><th>Title</th><th>CA%</th><th>Exam%</th><th>Combined%</th><th>Grade</th><th>Units</th>
                {onDownloadResultSheet && <th>Result sheet</th>}
                {onDecide && <th></th>}
              </tr>
            </thead>
            <tbody>
              {sem.courses.map((c) => (
                <tr key={c.id || c.code}>
                  <td className="mono">{c.code}</td>
                  <td>{c.title}</td>
                  <td>{c.caPercent}</td>
                  <td>{c.mainPercent}</td>
                  <td><strong>{c.combined}</strong></td>
                  <td>{c.letterGrade} ({c.gradePoint})</td>
                  <td>{c.creditUnits}</td>
                  {onDownloadResultSheet && (
                    <td>
                      {c.id && !RESULT_SHEET_UNAVAILABLE_STATUSES.includes(c.resultStatus) ? (
                        <button className="btn tiny" onClick={() => onDownloadResultSheet(c.id)}>View / print</button>
                      ) : (
                        <span className="dash-sub">Not yet approved</span>
                      )}
                    </td>
                  )}
                  {onDecide && (
                    <td>
                      {(Array.isArray(awaitingStatus) ? awaitingStatus.includes(c.resultStatus) : c.resultStatus === awaitingStatus) ? (
                        <div className="row" style={{ gap: 6 }}>
                          <button className="btn tiny primary" disabled={busy} onClick={() => onDecide(c.id, true)}>{decideLabel}</button>
                          <button className="btn tiny danger" disabled={busy} onClick={() => onDecide(c.id, false)}>Return</button>
                        </div>
                      ) : (
                        <span className="dash-sub">{c.resultStatus || "—"}</span>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
