import { useEffect, useState, useCallback, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import { staffApi, getStoredStaff, clearSession } from "../lib/staffApi.js";
import "./StaffDashboard.css";
import { BloomMixEditor, BloomChart, BloomBadge, BLOOM_LEVELS, BALANCED_MIX, mixTotal } from "../components/BloomMix.jsx";
import RubricView from "../components/RubricView.jsx";
import "./ExamBuilder.css";
import TemplateButton from "../components/TemplateButton.jsx";

const BLANK_MCQ = { type: "mcq", prompt: "", points: 2, options: [{ label: "", correct: true }, { label: "", correct: false }, { label: "", correct: false }, { label: "", correct: false }] };
const BLANK_ESSAY = { type: "essay", prompt: "", points: 10, rubric: "", section: "" };

// "Answer any N" sections are edited as one line per section: "Section A: 2".
function rulesToText(rules) {
  return (Array.isArray(rules) ? rules : []).map((r) => `${r.section}: ${r.answerAny}`).join("\n");
}
function textToRules(text) {
  const out = [];
  for (const line of String(text || "").split("\n")) {
    const t = line.trim();
    if (!t) continue;
    const m = t.match(/^(.+?)\s*[:=]\s*(\d+)$/);
    if (!m) throw new Error(`Could not read "${t}". Write one section per line, like  Section A: 2`);
    out.push({ section: m[1].trim(), answerAny: Number(m[2]) });
  }
  return out;
}

// CA title convention (see DECISIONS.md): a CA sitting's title is
// prefixed "CA — " so the exam list is unambiguous at a glance, and so
// one CA reads distinctly from another under the same course (e.g.
// "CA — Neuroplasticity"). Forgiving of a coordinator who already typed
// "CA -" or "ca —" themselves — only prepend if it's not already there.
const CA_PREFIX = "CA — ";
const CA_PREFIX_RE = /^ca\s*[-—]\s*/i;
function withCaPrefix(title) {
  const trimmed = (title || "").trim();
  if (CA_PREFIX_RE.test(trimmed)) return trimmed;
  return trimmed ? `${CA_PREFIX}${trimmed}` : trimmed;
}

// Date-time helpers: the <input type="datetime-local"> works in the
// browser's own time zone; the server stores UTC. These convert between
// the two so each viewer sees (and sets) times in their own zone.
function isoToLocalInput(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function localInputToIso(v) {
  if (!v) return undefined;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}
const LOCAL_TZ = (() => {
  try {
    const name = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const off = -new Date().getTimezoneOffset() / 60;
    return `${name} (UTC${off >= 0 ? "+" : ""}${off})`;
  } catch {
    return "your local time";
  }
})();
function formatWindow(iso) {
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

// Marks an exam is out of once "answer any N" rules apply (same rule as the server: best N per section).
function possibleOf(questions, rules) {
  const key = (s) => String(s ?? "").trim().toLowerCase();
  const rm = new Map((rules || []).map((r) => [key(r.section), Number(r.answerAny)]));
  let total = 0;
  const bySection = new Map();
  for (const q of questions) {
    const k = key(q.section);
    const p = Number(q.points) || 0;
    if (k && rm.has(k)) {
      if (!bySection.has(k)) bySection.set(k, []);
      bySection.get(k).push(p);
    } else {
      total += p;
    }
  }
  for (const [k, pts] of bySection) {
    pts.sort((a, b) => b - a);
    total += pts.slice(0, rm.get(k)).reduce((s, p) => s + p, 0);
  }
  return total;
}

export default function ExamBuilder() {
  const navigate = useNavigate();
  const staff = getStoredStaff();
  // Deep-link from Classroom: ending a lecture (or uploading a recorded
  // one) that auto-generated a CA quiz sends the coordinator here with
  // ?examId=<the new draft> so they land straight on it to review
  // Gemini's questions, instead of whatever exam happened to be first
  // in the list.
  const [searchParams] = useSearchParams();
  const deepLinkExamId = searchParams.get("examId");

  const [exams, setExams] = useState([]);
  const [examId, setExamId] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  // Building/editing is coordinator-only (see DECISIONS.md) — a
  // co-invigilated exam simply never shows up in this list, same as an
  // exam belonging to a course you have no access to at all.
  const [courses, setCourses] = useState([]); // courses you coordinate
  const [showNewExam, setShowNewExam] = useState(false);
  const [newExam, setNewExam] = useState({ code: "", title: "", subject: "", durationMinutes: 30, maxStudents: 150, courseId: "", moduleId: "", kind: "main", totalMarks: "", defaultAvailabilityHours: "", startsAtLocal: "", endsAtLocal: "" });
  const [modulesForNewExam, setModulesForNewExam] = useState([]);

  // Sidebar list edit/delete (see DECISIONS.md "Exam builder: exam list
  // edit/delete") — a small kebab menu per exam, not a separate page,
  // so it stays out of the way until someone actually wants it.
  const [menuOpenId, setMenuOpenId] = useState(null);
  const [editingExamId, setEditingExamId] = useState(null);
  const [editDraft, setEditDraft] = useState(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuOpenId) return;
    function onDocClick(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpenId(null);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [menuOpenId]);

  const [manual, setManual] = useState(BLANK_MCQ);
  const [csvFile, setCsvFile] = useState(null);
  const [importingCsv, setImportingCsv] = useState(false);

  const [notesText, setNotesText] = useState("");
  const [notesFile, setNotesFile] = useState(null);
  const [mcqCount, setMcqCount] = useState(4);
  const [essayCount, setEssayCount] = useState(2);
  // Bloom's taxonomy mix for the MCQs, chosen per exam (the course default,
  // if any, only pre-fills it).
  const [bloomOn, setBloomOn] = useState(true);
  const [bloomMix, setBloomMix] = useState({ ...BALANCED_MIX });
  const [courseBloomDefault, setCourseBloomDefault] = useState(null);
  const [drafts, setDrafts] = useState(null); // AI-generated, awaiting review
  const [generating, setGenerating] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [notesSource, setNotesSource] = useState(null);
  const [savingDrafts, setSavingDrafts] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bulkSections, setBulkSections] = useState({}); // marks -> section name, for "set sections by marks"

  useEffect(() => {
    if (!staff) {
      navigate("/staff/login");
      return;
    }
    staffApi
      .listExams()
      .then(({ exams: all }) => {
        // can_edit (coordinator OR this exam's own creator) is the
        // co-teaching-aware check — a co_lecturer's own exams need to
        // show up here even though they're not the course coordinator;
        // is_coordinator alone would hide them. See staff.js.
        const editable = all.filter((e) => e.can_edit);
        setExams(editable);
        const deepLinked = deepLinkExamId && editable.find((e) => e.id === deepLinkExamId);
        if (deepLinked) setExamId(deepLinked.id);
        else if (editable[0]) setExamId(editable[0].id);
      })
      .catch((err) => setError(err.message));
    staffApi
      .listCourses()
      .then(({ courses: all }) => {
        // Coordinator or co_lecturer can create a new exam (see
        // loadCourseForContentCreation) — a plain invigilator can't, so
        // isn't offered a course to pick here.
        // A course in a closed academic period is read-only, so it is not offered here.
        const canCreateIn = all.filter((c) => (c.role === "coordinator" || c.role === "co_lecturer") && !c.period_closed_at);
        setCourses(canCreateIn);
        if (canCreateIn[0]) setNewExam((prev) => ({ ...prev, courseId: canCreateIn[0].id }));
      })
      .catch((err) => setError(err.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!newExam.courseId) {
      setModulesForNewExam([]);
      return;
    }
    staffApi
      .listModules(newExam.courseId)
      .then(({ modules }) => setModulesForNewExam(modules))
      .catch(() => setModulesForNewExam([]));
  }, [newExam.courseId]);

  useEffect(() => {
    if (!examId) return;
    setCourseBloomDefault(null);
    staffApi
      .getBloomDefault(examId)
      .then(({ mix }) => {
        setCourseBloomDefault(mix || null);
        if (mix) setBloomMix({ ...mix });
      })
      .catch(() => {});
  }, [examId]);

  const refreshQuestions = useCallback(() => {
    if (!examId) return;
    staffApi
      .getQuestions(examId)
      .then(({ questions }) => setQuestions(questions))
      .catch((err) => setError(err.message));
  }, [examId]);

  useEffect(() => {
    refreshQuestions();
  }, [refreshQuestions]);

  function flash(msg) {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  }

  const activeExam = exams.find((e) => e.id === examId);

  async function createExam(e) {
    e.preventDefault();
    setError(null);
    if (!newExam.courseId) {
      setError("Pick a course for this exam first — create one under the Courses tab if you don't have one yet.");
      return;
    }
    try {
      const submittedTitle = newExam.kind === "ca" ? withCaPrefix(newExam.title) : newExam.title;
      const { startsAtLocal, endsAtLocal, ...examFields } = newExam;
      const { exam } = await staffApi.createExam({
        ...examFields,
        startsAt: localInputToIso(startsAtLocal),
        endsAt: localInputToIso(endsAtLocal),
        title: submittedTitle,
        moduleId: newExam.moduleId || undefined,
      });
      setExams((prev) => [{ ...exam, can_edit: true }, ...prev]);
      setExamId(exam.id);
      setShowNewExam(false);
      setNewExam((prev) => ({ code: "", title: "", subject: "", durationMinutes: 30, maxStudents: 150, courseId: prev.courseId, moduleId: "", kind: "main", totalMarks: "", defaultAvailabilityHours: "", startsAtLocal: "", endsAtLocal: "" }));
      flash(`Created "${exam.title}" as a draft — add questions, then publish.`);
    } catch (err) {
      // "already in use" comes straight from the DB's unique-code check
      // (schema.sql). It's a common trip-up for a co-lecturer: the course
      // code (e.g. "PST300") is usually already taken by the course's
      // main exam, or by another exam a colleague added — one you may not
      // even be able to see in your own list (co-teaching is scoped to
      // content you created — see DECISIONS.md). Every exam needs its
      // own distinct code, even within the same course, so the fix is
      // just to give this one a code of its own (e.g. "PST300-CA1").
      if (/already in use/i.test(err.message)) {
        const courseCode = courses.find((c) => c.id === newExam.courseId)?.code;
        setError(
          `${err.message} Exam codes must be unique — even two exams on the same course can't share one. ` +
            (courseCode
              ? `A colleague (or the course's main exam) has likely already used "${courseCode}" — try something like "${courseCode}-CA1" for this one instead.`
              : `Try adding a suffix that makes this exam's code distinct, e.g. "-CA1".`)
        );
      } else {
        setError(err.message);
      }
    }
  }

  async function togglePublish() {
    if (!activeExam) return;
    setBusy(true);
    setError(null);
    try {
      const { exam } = activeExam.is_published
        ? await staffApi.unpublishExam(activeExam.id)
        : await staffApi.publishExam(activeExam.id);
      setExams((prev) => prev.map((e) => (e.id === exam.id ? exam : e)));
      flash(exam.is_published ? "Published — students can now join with the exam code." : "Unpublished — hidden from students again.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  // Sole vs co-graded (see DECISIONS.md "Co-teaching: co-grading") — the
  // creator's own choice, editable here any time before grading starts;
  // the server locks it (400) once any answer's been graded, which just
  // surfaces as a plain error message rather than a separate "locked" flag.
  async function changeGradingMode(mode) {
    if (!activeExam || activeExam.grading_mode === mode) return;
    setBusy(true);
    setError(null);
    try {
      const { exam } = await staffApi.updateExam(activeExam.id, { gradingMode: mode });
      setExams((prev) => prev.map((e) => (e.id === exam.id ? exam : e)));
      flash(mode === "co_graded" ? "Switched to co-grading — other lecturers can now add their own questions here too." : "Switched to sole grading — only you can add questions or grade this exam.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  // Voice-evidence mode (see DECISIONS.md "Proctoring: gaze + voice
  // monitoring") — deliberately switchable at any point, including
  // mid-exam: the user asked for "both settings so invigilator will
  // choose each time or switch during exam" rather than a locked
  // per-exam choice like gradingMode above. It only changes what happens
  // to detections from the moment it's switched onward, never past ones.
  async function changeVoiceMode(mode) {
    if (!activeExam || activeExam.voice_evidence_mode === mode) return;
    setBusy(true);
    setError(null);
    try {
      const { exam } = await staffApi.updateExam(activeExam.id, { voiceEvidenceMode: mode });
      setExams((prev) => prev.map((e) => (e.id === exam.id ? exam : e)));
      flash(mode === "record_clip" ? "Switched to recording short clips of detected speech." : "Switched to logging speech detections without recording audio.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  // Gaze-lockout relaxation (decided 2026-09-25, see DECISIONS.md
  // "Pen-and-paper false positives") — same switch-anytime shape as
  // changeVoiceMode above. On: gaze_away events are still logged and still
  // visible to you, they just never auto-lock the student's screen — for
  // exams where you expect students to look down to write on paper.
  async function changeGazeLockoutRelaxed(relaxed) {
    if (!activeExam || activeExam.gaze_lockout_relaxed === relaxed) return;
    setBusy(true);
    setError(null);
    try {
      const { exam } = await staffApi.updateExam(activeExam.id, { gazeLockoutRelaxed: relaxed });
      setExams((prev) => prev.map((e) => (e.id === exam.id ? exam : e)));
      flash(relaxed ? "Scratch paper allowed — gaze-away is still logged, but won't auto-lock the screen." : "Back to standard gaze enforcement — repeated gaze-away will auto-lock the screen.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  // Scratch (pen-and-paper) allowed? The lecturer decides here; the student
  // then switches between Scratch and Standard inside the exam.
  async function changeScratchAllowed(allowed) {
    if (!activeExam || !!activeExam.scratch_allowed === allowed) return;
    setBusy(true);
    setError(null);
    try {
      const { exam } = await staffApi.updateExam(activeExam.id, { scratchAllowed: allowed });
      setExams((prev) => prev.map((e) => (e.id === exam.id ? exam : e)));
      flash(allowed ? "Scratch allowed — students can switch to pen-and-paper essays." : "Standard only — essays are typed.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function changeScanMinutes(minutes) {
    if (!activeExam) return;
    setBusy(true);
    setError(null);
    try {
      const { exam } = await staffApi.updateExam(activeExam.id, { scratchScanMinutes: Number(minutes) });
      setExams((prev) => prev.map((e) => (e.id === exam.id ? exam : e)));
      flash(Number(minutes) > 0 ? `Students get ${minutes} extra minutes after submitting to photograph their pages.` : "No extra scan time: photos only while the exam is running.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function startEdit(ex) {
    setEditingExamId(ex.id);
    setEditDraft({
      title: ex.title,
      subject: ex.subject || "",
      durationMinutes: ex.duration_minutes,
      maxStudents: ex.max_students,
      defaultAvailabilityHours: ex.default_availability_hours ?? "",
      appealWindowDays: ex.appeal_window_days,
      startsAtLocal: isoToLocalInput(ex.starts_at),
      endsAtLocal: isoToLocalInput(ex.ends_at),
      instructions: ex.instructions || "",
      rulesText: rulesToText(ex.section_rules),
    });
  }

  function cancelEdit() {
    setEditingExamId(null);
    setEditDraft(null);
  }

  async function saveEdit(e) {
    e.preventDefault();
    if (!editingExamId || !editDraft) return;
    setError(null);
    try {
      const payload = {
        title: editDraft.title,
        subject: editDraft.subject || null,
        durationMinutes: Number(editDraft.durationMinutes),
        maxStudents: Number(editDraft.maxStudents),
        defaultAvailabilityHours: editDraft.defaultAvailabilityHours === "" ? null : Number(editDraft.defaultAvailabilityHours),
        appealWindowDays: Number(editDraft.appealWindowDays),
        startsAt: localInputToIso(editDraft.startsAtLocal),
        endsAt: localInputToIso(editDraft.endsAtLocal),
        instructions: editDraft.instructions || null,
        sectionRules: textToRules(editDraft.rulesText),
      };
      const { exam } = await staffApi.updateExam(editingExamId, payload);
      setExams((prev) => prev.map((e2) => (e2.id === exam.id ? { ...e2, ...exam } : e2)));
      flash(`"${exam.title}" updated.`);
      cancelEdit();
    } catch (err) {
      setError(err.message);
    }
  }

  async function removeExam(ex) {
    if (!confirm(`Delete "${ex.code} — ${ex.title}"? This can't be undone.`)) return;
    setError(null);
    try {
      await staffApi.deleteExam(ex.id);
      setExams((prev) => prev.filter((e2) => e2.id !== ex.id));
      if (examId === ex.id) setExamId(null);
      flash("Exam deleted.");
    } catch (err) {
      setError(err.message);
    }
  }

  async function submitManual(e) {
    e.preventDefault();
    setError(null);
    try {
      await staffApi.addQuestion(examId, manual);
      setManual({ ...(manual.type === "mcq" ? { ...BLANK_MCQ, options: BLANK_MCQ.options.map((o) => ({ ...o })) } : { ...BLANK_ESSAY }), section: manual.section || "" });
      refreshQuestions();
      flash("Question added.");
    } catch (err) {
      setError(err.message);
    }
  }

  async function removeQuestion(qid) {
    if (!confirm("Remove this question from the exam?")) return;
    try {
      await staffApi.deleteQuestion(examId, qid);
      refreshQuestions();
    } catch (err) {
      setError(err.message);
    }
  }

  // Sections for questions already on the exam: one at a time, or every question with the same marks at once.
  // Works on a published exam too (it only changes how marks are counted), until grades are finalized.
  async function saveSections(assignments, doneMsg) {
    if (!activeExam || assignments.length === 0) return false;
    setError(null);
    try {
      const r = await staffApi.updateExam(activeExam.id, { questionSections: assignments });
      refreshQuestions();
      flash(doneMsg + (r.unmatched && r.unmatched.length ? ` Note: "${r.unmatched.join('", "')}" matches none of the exam's "answer any N" rules, so those questions count in full.` : ""));
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    }
  }
  async function applyBulkSections() {
    const list = [];
    for (const q of questions) {
      const name = String(bulkSections[Number(q.points)] ?? "").trim();
      if (name) list.push({ questionId: q.id, section: name });
    }
    if (list.length === 0) {
      setError("Type a section name against at least one mark value first.");
      return;
    }
    if (await saveSections(list, `Section set on ${list.length} question${list.length === 1 ? "" : "s"}.`)) setBulkSections({});
  }

  async function uploadCsv(e) {
    e.preventDefault();
    if (!csvFile || importingCsv) return;
    setError(null);
    setImportingCsv(true);
    const form = e.target;
    try {
      const { questions: added } = await staffApi.importQuestionsCsv(examId, csvFile);
      setCsvFile(null);
      form.reset();
      refreshQuestions();
      flash(`Imported ${added.length} question(s) from CSV.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setImportingCsv(false);
    }
  }

  async function runGenerate(e) {
    e.preventDefault();
    setError(null);
    if (bloomOn && mcqCount > 0 && mixTotal(bloomMix) !== 100) {
      setError("The Bloom's mix must add up to exactly 100%. Adjust the percentages, or switch the mix off.");
      return;
    }
    setGenerating(true);
    setDrafts(null);
    setRetrying(false);
    setNotesSource(null);
    const args = {
      notesText, mcqCount, essayCount, notesFile,
      bloomMix: bloomOn && mcqCount > 0 ? bloomMix : null,
    };
    try {
      let result;
      try {
        result = await staffApi.generateQuestions(examId, args);
      } catch (firstErr) {
        // The AI service is sometimes briefly busy: try once more,
        // showing "Retrying…" instead of failing straight away. Problems
        // with the notes themselves (too short, wrong file type) are the
        // lecturer's to fix, so those are not retried.
        const msg = String(firstErr?.message || "");
        if (/notes|file|short|unsupported|mix|exam not found/i.test(msg)) throw firstErr;
        setRetrying(true);
        result = await staffApi.generateQuestions(examId, args);
      }
      setDrafts(result.questions);
      if (result.notesSource && result.notesSource !== "typed") setNotesSource(result.notesSource);
      if (result.warning) setError(result.warning);
    } catch (err) {
      setError(err.message);
    } finally {
      setGenerating(false);
      setRetrying(false);
    }
  }

  function updateDraft(i, patch) {
    setDrafts((prev) => prev.map((d, idx) => (idx === i ? { ...d, ...patch } : d)));
  }
  function removeDraft(i) {
    setDrafts((prev) => prev.filter((_, idx) => idx !== i));
  }

  async function saveDrafts() {
    if (!drafts || drafts.length === 0) return;
    setSavingDrafts(true);
    setError(null);
    try {
      await staffApi.importQuestionsJson(examId, drafts);
      setDrafts(null);
      setNotesText("");
      setNotesFile(null);
      refreshQuestions();
      flash("AI-drafted questions saved to the exam.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingDrafts(false);
    }
  }

  function signOut() {
    clearSession();
    navigate("/staff/login");
  }

  const joinLink = activeExam ? `${import.meta.env.VITE_PUBLIC_APP_URL || window.location.origin}/j/${encodeURIComponent(activeExam.code)}` : "";

  async function copyJoinLink() {
    try {
      await navigator.clipboard.writeText(joinLink);
      flash("Join link copied.");
    } catch {
      setError("Couldn't copy automatically — select and copy the link manually.");
    }
  }

  // Varsitor sends the email itself: each student gets the exam date and time
  // converted to their own time zone (learned from their browser; the sender's
  // zone is used for anyone not seen online yet), plus a calendar file.
  async function emailJoinLink() {
    if (!activeExam) return;
    setError(null);
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const r = await staffApi.emailExamRoster(activeExam.id, tz);
      let msg = `Emailed ${r.sent} of ${r.attempted} students with the exam time in their own time zone.`;
      if (r.rosterTotal > r.attempted) msg += ` ${r.rosterTotal - r.attempted} had no email on file.`;
      if (r.guessedZone) msg += ` ${r.guessedZone} have not opened the portal yet, so they got your time zone (${r.fallbackZone}); their calendar file still shows local time.`;
      flash(msg);
    } catch (err) {
      setError(err.message);
    }
  }

  if (!staff) return null;

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{staff.institutionName}</span>
          <span className="dash-exam-name mono">Exams &amp; Quizzes</span>
        </div>
        <StaffNav />
        <div className="dash-header-right">
          <span>{staff.fullName}</span>
          <button className="btn" onClick={signOut}>Sign out</button>
        </div>
      </header>

      {error && <div className="error-box dash-error">{error}</div>}
      {notice && <div className="notice-box dash-error">{notice}</div>}

      <div className="builder-body">
        <aside className="builder-sidebar">
          <div className="card builder-card">
            <span className="eyebrow">Exams</span>
            <div className="exam-list">
              {exams.map((ex) => (
                <div key={ex.id} className="exam-list-entry">
                  <div
                    className={`exam-list-item ${ex.id === examId ? "active" : ""}`}
                    onClick={() => setExamId(ex.id)}
                  >
                    <div className="exam-list-item-main">
                      <span className="exam-list-item-title" title={`${ex.code} — ${ex.title}`}>{ex.code} — {ex.title}</span>
                      <span className="exam-list-item-badges">
                        {ex.co_grading_badge && (
                          <span className="chip-plain mono" title="Co-graded by">{ex.co_grading_badge}</span>
                        )}
                        <span className={`chip-plain ${ex.kind === "ca" ? "kind-ca" : "kind-main"}`}>
                          {ex.kind === "ca" ? "CA" : "Main"}
                        </span>
                        <span className={`chip-plain ${ex.is_published ? "" : "draft"}`}>
                          {ex.is_published ? "published" : "draft"}
                        </span>
                      </span>
                    </div>
                    <div className="exam-list-item-menu" ref={menuOpenId === ex.id ? menuRef : null}>
                      <button
                        type="button"
                        className="kebab-btn"
                        aria-label="Exam actions"
                        onClick={(e) => { e.stopPropagation(); setMenuOpenId(menuOpenId === ex.id ? null : ex.id); }}
                      >
                        ⋮
                      </button>
                      {menuOpenId === ex.id && (
                        <div className="kebab-menu" onClick={(e) => e.stopPropagation()}>
                          <button type="button" onClick={() => { startEdit(ex); setMenuOpenId(null); }}>Edit</button>
                          <button type="button" className="danger" onClick={() => { removeExam(ex); setMenuOpenId(null); }}>Delete</button>
                        </div>
                      )}
                    </div>
                  </div>
                  {editingExamId === ex.id && (
                    <form className="exam-edit-form" onSubmit={saveEdit}>
                      <input
                        placeholder="Title"
                        required
                        value={editDraft.title}
                        onChange={(e) => setEditDraft({ ...editDraft, title: e.target.value })}
                      />
                      <input
                        placeholder="Subject (optional)"
                        value={editDraft.subject}
                        onChange={(e) => setEditDraft({ ...editDraft, subject: e.target.value })}
                      />
                      <label className="mini-label" style={{ display: "block" }}>
                        Instructions to students (optional)
                        <textarea
                          rows={4}
                          placeholder="e.g. Answer any TWO questions in Section A and any FOUR in Section B."
                          value={editDraft.instructions}
                          onChange={(e) => setEditDraft({ ...editDraft, instructions: e.target.value })}
                        />
                      </label>
                      <label className="mini-label" style={{ display: "block" }}>
                        "Answer any N" sections (optional, one per line)
                        <textarea
                          rows={2}
                          placeholder={"Section A: 2\nSection B: 4"}
                          value={editDraft.rulesText}
                          onChange={(e) => setEditDraft({ ...editDraft, rulesText: e.target.value })}
                        />
                        <span className="dash-sub">Only the best N answers per section are marked, and the exam is out of the marks of those N. Give each question a matching Section name.</span>
                      </label>
                      <div className="row" style={{ gap: 8 }}>
                        <label className="mini-label">
                          Duration (min)
                          <input type="number" min={1} required value={editDraft.durationMinutes} onChange={(e) => setEditDraft({ ...editDraft, durationMinutes: e.target.value })} style={{ width: 80 }} />
                        </label>
                        <label className="mini-label">
                          Cap
                          <input type="number" min={1} required value={editDraft.maxStudents} onChange={(e) => setEditDraft({ ...editDraft, maxStudents: e.target.value })} style={{ width: 70 }} />
                        </label>
                        <label className="mini-label">
                          Open for (hrs)
                          <input type="number" min={0.1} step="any" placeholder="—" value={editDraft.defaultAvailabilityHours} onChange={(e) => setEditDraft({ ...editDraft, defaultAvailabilityHours: e.target.value })} style={{ width: 70 }} />
                        </label>
                        <label className="mini-label">
                          Appeal window (days)
                          <input type="number" min={0} max={365} required value={editDraft.appealWindowDays} onChange={(e) => setEditDraft({ ...editDraft, appealWindowDays: e.target.value })} style={{ width: 80 }} />
                        </label>
                      </div>
                      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                        <label className="mini-label">
                          Opens
                          <input type="datetime-local" value={editDraft.startsAtLocal} onChange={(e) => setEditDraft({ ...editDraft, startsAtLocal: e.target.value })} />
                        </label>
                        <label className="mini-label">
                          Closes
                          <input type="datetime-local" value={editDraft.endsAtLocal} onChange={(e) => setEditDraft({ ...editDraft, endsAtLocal: e.target.value })} />
                        </label>
                      </div>
                      <p className="dash-sub" style={{ margin: 0 }}>Times are in {LOCAL_TZ}. Students see their own local time.</p>
                      <div className="row" style={{ gap: 8 }}>
                        <button className="btn primary" type="submit">Save</button>
                        <button className="btn" type="button" onClick={cancelEdit}>Cancel</button>
                      </div>
                    </form>
                  )}
                </div>
              ))}
            </div>
            <button className="btn" style={{ marginTop: 10, width: "100%", justifyContent: "center" }} onClick={() => setShowNewExam((v) => !v)}>
              {showNewExam ? "Cancel" : "+ New exam"}
            </button>
            {showNewExam && (
              courses.length === 0 ? (
                <p className="dash-sub">
                  You don't coordinate any courses yet — create one under the{" "}
                  <a href="/staff/courses">Courses</a> tab first, then come back here.
                </p>
              ) : (
                <form onSubmit={createExam} className="new-exam-form">
                  <label className="mini-label" style={{ width: "100%" }}>
                    Course
                    <select value={newExam.courseId} onChange={(e) => setNewExam({ ...newExam, courseId: e.target.value, moduleId: "" })}>
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>{c.code} — {c.title}{c.is_current_period === false ? ` (${c.period_label})` : ""}{c.period_closed_at ? " · closed" : ""}</option>
                      ))}
                    </select>
                  </label>
                  {modulesForNewExam.length > 0 && (
                    <label className="mini-label" style={{ width: "100%" }}>
                      Module (optional)
                      <select value={newExam.moduleId} onChange={(e) => setNewExam({ ...newExam, moduleId: e.target.value })}>
                        <option value="">No module</option>
                        {modulesForNewExam.map((m) => (
                          <option key={m.id} value={m.id}>{m.title}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  <input
                    placeholder={newExam.kind === "ca" ? "Code (e.g. PST300-CA1) — unique to this exam, not the course" : "Code (e.g. PST300) — unique to this exam"}
                    required
                    value={newExam.code}
                    onChange={(e) => setNewExam({ ...newExam, code: e.target.value })}
                  />
                  <input
                    placeholder={newExam.kind === "ca" ? "Descriptive name (e.g. Neuroplasticity) — “CA — ” is added automatically" : "Title"}
                    required
                    value={newExam.title}
                    onChange={(e) => setNewExam({ ...newExam, title: e.target.value })}
                  />
                  {newExam.kind === "ca" && newExam.title.trim() && (
                    <p className="dash-sub" style={{ margin: "-4px 0 0" }}>
                      Will be saved as: <strong>{withCaPrefix(newExam.title)}</strong>
                    </p>
                  )}
                  <input placeholder="Subject (optional)" value={newExam.subject} onChange={(e) => setNewExam({ ...newExam, subject: e.target.value })} />
                  <label className="mini-label" style={{ width: "100%" }}>
                    Kind
                    <select value={newExam.kind} onChange={(e) => setNewExam({ ...newExam, kind: e.target.value })}>
                      <option value="main">Main exam</option>
                      <option value="ca">Continuous Assessment (CA)</option>
                    </select>
                  </label>
                  {newExam.kind === "ca" && (
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      placeholder="Total marks (e.g. 20)"
                      required
                      value={newExam.totalMarks}
                      onChange={(e) => setNewExam({ ...newExam, totalMarks: e.target.value })}
                    />
                  )}
                  <div className="row">
                    <input type="number" min="1" placeholder="Minutes" required value={newExam.durationMinutes} onChange={(e) => setNewExam({ ...newExam, durationMinutes: Number(e.target.value) })} />
                    <input type="number" min="1" placeholder="Max students" value={newExam.maxStudents} onChange={(e) => setNewExam({ ...newExam, maxStudents: Number(e.target.value) })} />
                  </div>
                  <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                    <label className="mini-label" style={{ flex: 1, minWidth: 150 }}>
                      Opens
                      <input type="datetime-local" value={newExam.startsAtLocal} onChange={(e) => setNewExam({ ...newExam, startsAtLocal: e.target.value })} />
                    </label>
                    <label className="mini-label" style={{ flex: 1, minWidth: 150 }}>
                      Closes
                      <input type="datetime-local" value={newExam.endsAtLocal} onChange={(e) => setNewExam({ ...newExam, endsAtLocal: e.target.value })} />
                    </label>
                  </div>
                  <p className="dash-sub" style={{ margin: "-4px 0 0" }}>
                    Times are in {LOCAL_TZ}; students see their own local time. Leave blank to open now and close in 7 days.
                  </p>
                  <label className="mini-label" style={{ width: "100%" }}>
                    Auto-unpublish this many hours after I publish it (blank = never)
                    <input
                      type="number"
                      min="0.1"
                      step="any"
                      placeholder="e.g. 2"
                      value={newExam.defaultAvailabilityHours}
                      onChange={(e) => setNewExam({ ...newExam, defaultAvailabilityHours: e.target.value })}
                    />
                  </label>
                  <p className="dash-sub" style={{ margin: "-4px 0 0" }}>
                    The exam itself still only runs for the minutes above once a student starts it — this only limits how long after publishing they're allowed to start it at all.
                  </p>
                  <button className="btn primary" type="submit" style={{ width: "100%", justifyContent: "center" }}>Create draft</button>
                </form>
              )
            )}
          </div>
        </aside>

        <main className="builder-main">
          {!activeExam ? (
            <p className="dash-sub">No exams yet — create one to get started.</p>
          ) : (
            <>
              <div className="card builder-card builder-exam-head">
                <div>
                  <span className="eyebrow">{activeExam.code}</span>
                  <h2 style={{ margin: "2px 0 0" }}>
                    <span className={`chip-plain ${activeExam.kind === "ca" ? "kind-ca" : "kind-main"}`} style={{ marginRight: 8, verticalAlign: "middle" }}>
                      {activeExam.kind === "ca" ? "CA" : "Main"}
                    </span>
                    {activeExam.title}
                    {activeExam.co_grading_badge && (
                      <span className="chip-plain mono" style={{ marginLeft: 8, verticalAlign: "middle" }} title="Co-graded by">
                        {activeExam.co_grading_badge}
                      </span>
                    )}
                  </h2>
                  <span className="dash-sub" style={{ marginBottom: 0 }}>
                    {questions.length} question{questions.length === 1 ? "" : "s"} · {activeExam.duration_minutes} min · cap {activeExam.max_students}
                    {activeExam.starts_at && activeExam.ends_at && (
                      <> · opens {formatWindow(activeExam.starts_at)} · closes {formatWindow(activeExam.ends_at)}</>
                    )}
                    {activeExam.is_published && activeExam.available_until && (
                      <> · closes to new starts at {new Date(activeExam.available_until).toLocaleString()}</>
                    )}
                    {!activeExam.is_published && activeExam.default_availability_hours && (
                      <> · will auto-unpublish {activeExam.default_availability_hours}h after publishing</>
                    )}
                  </span>
                </div>
                <button className="btn primary" disabled={busy} onClick={togglePublish}>
                  {activeExam.is_published ? "Unpublish" : "Publish"}
                </button>
              </div>

              <div className="card builder-card">
                <span className="eyebrow">Grading</span>
                <p className="dash-sub">
                  {activeExam.grading_mode === "co_graded"
                    ? "Co-graded: other lecturers can add their own questions here too, and each of you grades only the ones you added. The coordinator sees every question (tagged with who added it) but can only grade their own. Only the coordinator can publish a co-graded exam."
                    : "Sole grading: only you may add questions, grade, or publish this exam — not even the coordinator can override the grading."}
                </p>
                <div className="row" style={{ marginTop: 4 }}>
                  <button
                    className={`btn ${activeExam.grading_mode === "sole" ? "primary" : ""}`}
                    disabled={busy}
                    onClick={() => changeGradingMode("sole")}
                  >
                    Sole grading
                  </button>
                  <button
                    className={`btn ${activeExam.grading_mode === "co_graded" ? "primary" : ""}`}
                    disabled={busy}
                    onClick={() => changeGradingMode("co_graded")}
                  >
                    Co-graded
                  </button>
                </div>
              </div>

              <div className="card builder-card">
                <span className="eyebrow">Voice monitoring</span>
                <p className="dash-sub">
                  {activeExam.voice_evidence_mode === "record_clip"
                    ? "Recording clips: when a student's mic picks up sustained speech (not keyboard noise — the detector is trained to tell them apart), a short audio clip is saved alongside the log entry so you can listen for yourself."
                    : "Log only: sustained speech is logged in the background, but no audio is recorded, so nothing about speech shows in the alert feed. Record clips is recommended."}
                  {" "}You can switch this at any time, including mid-exam — it only affects detections from that point on.
                </p>
                <div className="row" style={{ marginTop: 4 }}>
                  <button
                    className={`btn ${activeExam.voice_evidence_mode === "record_clip" ? "primary" : ""}`}
                    disabled={busy}
                    onClick={() => changeVoiceMode("record_clip")}
                  >
                    Record clips (default)
                  </button>
                  <button
                    className={`btn ${activeExam.voice_evidence_mode === "alert_only" ? "primary" : ""}`}
                    disabled={busy}
                    onClick={() => changeVoiceMode("alert_only")}
                  >
                    Log only
                  </button>
                </div>
              </div>

              <div className="card builder-card">
                <span className="eyebrow">Scratch mode (pen and paper)</span>
                <p className="dash-sub">
                  {activeExam.scratch_allowed
                    ? "Scratch allowed: a student can switch to Scratch, where only the essay questions show and they may write on paper and upload a photo of the answer script. They pick a left or right side once; looking that way is not flagged. Photos reach you in grading, for manual or AI marking."
                    : "Standard only: MCQs and essays, with essays typed. No pen-and-paper uploads."}
                </p>
                <div className="row" style={{ marginTop: 4 }}>
                  <button className={`btn ${!activeExam.scratch_allowed ? "primary" : ""}`} disabled={busy} onClick={() => changeScratchAllowed(false)}>
                    Standard only
                  </button>
                  <button className={`btn ${activeExam.scratch_allowed ? "primary" : ""}`} disabled={busy} onClick={() => changeScratchAllowed(true)}>
                    Allow Scratch
                  </button>
                </div>
                {activeExam.scratch_allowed && (
                  <div style={{ marginTop: 10 }}>
                    <label style={{ fontSize: 13 }}>
                      Extra time to photograph pages after submitting{" "}
                      <select className="input" style={{ width: "auto" }} disabled={busy} value={activeExam.scratch_scan_minutes ?? 5} onChange={(e) => changeScanMinutes(e.target.value)}>
                        {[0, 3, 5, 10, 15, 20].map((m) => (
                          <option key={m} value={m}>{m === 0 ? "None (photos only during the exam)" : `${m} minutes`}</option>
                        ))}
                      </select>
                    </label>
                    <p className="dash-sub" style={{ marginTop: 4 }}>
                      This time is on top of the exam time. Students use it to hold each page up to the webcam; no answers can be changed in it. Only students who used Scratch see it.
                    </p>
                  </div>
                )}
              </div>

              <div className="card builder-card">
                <span className="eyebrow">Media retention</span>
                <p className="dash-sub">
                  This exam's appeal window is <strong>{activeExam.appeal_window_days} day{activeExam.appeal_window_days === 1 ? "" : "s"}</strong> —
                  edit it via this exam's kebab menu → Edit. Proctoring media (face/screen snapshots, voice-evidence
                  clips) is deleted that many days after grades are finalized, plus your institution's own retention
                  window on top — set institution-wide by a platform admin, not per exam.
                </p>
              </div>

              <div className="card builder-card">
                <span className="eyebrow">Share with students</span>
                <p className="dash-sub">
                  {activeExam.is_published
                    ? "Students join with this link — it fills in the exam code for them, so they only have to type their matric number."
                    : "Publish this exam first — the link won't let anyone in until then."}
                </p>
                <div className="row" style={{ marginTop: 4 }}>
                  <input readOnly value={joinLink} onFocus={(e) => e.target.select()} style={{ flex: 1 }} />
                  <button className="btn" type="button" onClick={copyJoinLink}>Copy link</button>
                  <button className="btn primary" type="button" onClick={emailJoinLink}>Email roster</button>
                </div>
              </div>

              <div className="card builder-card">
                <span className="eyebrow">Questions on this exam</span>
                <BloomChart questions={questions} />
                {questions.length > 0 && (() => {
                  const rules = Array.isArray(activeExam.section_rules) ? activeExam.section_rules : [];
                  const ruleKeys = new Set(rules.map((r) => String(r.section).trim().toLowerCase()));
                  const stray = rules.length ? questions.filter((q) => q.section && !ruleKeys.has(String(q.section).trim().toLowerCase())).length : 0;
                  const allMarks = questions.reduce((s, q) => s + (Number(q.points) || 0), 0);
                  const markValues = [...new Set(questions.map((q) => Number(q.points)))].sort((a, b) => a - b);
                  const locked = !!activeExam.grades_finalized_at;
                  return (
                    <div className="dash-sub" style={{ margin: "8px 0" }}>
                      <datalist id="section-names-edit">
                        {rules.map((r) => <option key={r.section} value={r.section} />)}
                      </datalist>
                      <p style={{ margin: "0 0 4px" }}>
                        {rules.length > 0 ? (
                          <>"Answer any N" rules: {rules.map((r) => `${r.section}: ${r.answerAny}`).join(", ")}. With these the exam is out of <strong>{possibleOf(questions, rules)}</strong> marks (all questions together add up to {allMarks}).</>
                        ) : (
                          <>No "answer any N" rules are set, so the exam is out of all {allMarks} marks. Set them under this exam's ⋮ menu → Edit.</>
                        )}
                        {stray > 0 && <> <strong>{stray} question{stray === 1 ? "" : "s"}</strong> {stray === 1 ? "has" : "have"} a section name that matches no rule.</>}
                      </p>
                      {locked ? (
                        <p style={{ margin: 0 }}>Grades are finalized, so sections can no longer be changed.</p>
                      ) : (
                        <details>
                          <summary style={{ cursor: "pointer" }}>Set sections for all questions with the same marks</summary>
                          <div style={{ marginTop: 6 }}>
                            {markValues.map((m) => (
                              <div key={m} className="row" style={{ gap: 8, alignItems: "center", marginBottom: 4 }}>
                                <span style={{ minWidth: 190 }}>{questions.filter((q) => Number(q.points) === m).length} question(s) of {m} mark{m === 1 ? "" : "s"} →</span>
                                <input
                                  list="section-names-edit"
                                  placeholder="Section name, e.g. Section A"
                                  value={bulkSections[m] ?? ""}
                                  onChange={(e) => setBulkSections({ ...bulkSections, [m]: e.target.value })}
                                  style={{ width: 200 }}
                                />
                              </div>
                            ))}
                            <button type="button" className="btn primary" onClick={applyBulkSections}>Apply sections</button>
                            <span style={{ marginLeft: 8 }}>Leave a line blank to keep those questions as they are. Answers already given are not touched.</span>
                          </div>
                        </details>
                      )}
                    </div>
                  );
                })()}
                <div className="question-list">
                  {questions.length === 0 && <p className="dash-sub">No questions yet — add some below.</p>}
                  {questions.map((q) => (
                    <div key={q.id} className="question-row">
                      <div>
                        <span className="chip-plain">{q.type}</span>{" "}
                        <span className="chip-plain">{q.points} pt</span>{" "}
                        <span className="chip-plain">{q.source}</span>{" "}
                        {q.section && <span className="chip-plain" title="Section">{q.section}</span>}{" "}
                        <BloomBadge level={q.bloom_level} />
                        {q.author_initials && <span className="chip-plain" title="Added by">{" "}{q.author_initials}</span>}
                        <p style={{ marginTop: 6 }}>{q.prompt}</p>
                        {!activeExam.grades_finalized_at && (
                          <label className="mini-label" style={{ display: "inline-block", marginTop: 4 }}>
                            Section
                            <input
                              key={q.id + ":" + (q.section || "")}
                              list="section-names-edit"
                              defaultValue={q.section || ""}
                              placeholder="none"
                              style={{ width: 140, marginLeft: 6 }}
                              onBlur={(e) => {
                                const v = e.target.value.trim();
                                if (v !== (q.section || "")) saveSections([{ questionId: q.id, section: v }], "Section saved.");
                              }}
                            />
                          </label>
                        )}
                        {q.type === "mcq" && (
                          <ul className="option-preview">
                            {q.options.map((o) => (
                              <li key={o.id} className={o.is_correct ? "correct" : ""}>{o.label}</li>
                            ))}
                          </ul>
                        )}
                        {q.type === "essay" && q.rubric && <RubricView text={q.rubric} />}
                      </div>
                      {!activeExam.is_published && (
                        <button className="btn danger" onClick={() => removeQuestion(q.id)}>Remove</button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {activeExam.is_published ? (
                <div className="card builder-card">
                  <span className="eyebrow">Editing questions</span>
                  <p className="dash-sub">This exam is published, so its questions are locked. Unpublish it first if you need to add, edit, or remove any.</p>
                </div>
              ) : (
              <>
              <div className="card builder-card">
                <span className="eyebrow">Add a question manually</span>
                <div className="row" style={{ margin: "10px 0" }}>
                  <button className={`btn ${manual.type === "mcq" ? "primary" : ""}`} onClick={() => setManual({ ...BLANK_MCQ, options: BLANK_MCQ.options.map((o) => ({ ...o })) })}>MCQ</button>
                  <button className={`btn ${manual.type === "essay" ? "primary" : ""}`} onClick={() => setManual({ ...BLANK_ESSAY })}>Essay</button>
                </div>
                <form onSubmit={submitManual}>
                  <textarea placeholder="Question prompt" required rows={2} value={manual.prompt} onChange={(e) => setManual({ ...manual, prompt: e.target.value })} />
                  <div className="row" style={{ marginTop: 8 }}>
                    <label className="mini-label">Points<input type="number" min="0" step="0.5" value={manual.points} onChange={(e) => setManual({ ...manual, points: Number(e.target.value) })} /></label>
                    <label className="mini-label">Section (optional)<input list="section-names" placeholder="e.g. Section A" value={manual.section || ""} onChange={(e) => setManual({ ...manual, section: e.target.value })} /></label>
                    <datalist id="section-names">
                      {(Array.isArray(activeExam.section_rules) ? activeExam.section_rules : []).map((r) => <option key={r.section} value={r.section} />)}
                    </datalist>
                  </div>
                  {manual.type === "mcq" ? (
                    <div className="mcq-options-edit">
                      {manual.options.map((o, i) => (
                        <div key={i} className="row">
                          <input
                            type="radio"
                            name="correct-manual"
                            checked={o.correct}
                            onChange={() => setManual({ ...manual, options: manual.options.map((oo, ii) => ({ ...oo, correct: ii === i })) })}
                          />
                          <input
                            placeholder={`Option ${i + 1}`}
                            required
                            value={o.label}
                            onChange={(e) => setManual({ ...manual, options: manual.options.map((oo, ii) => (ii === i ? { ...oo, label: e.target.value } : oo)) })}
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <textarea style={{ marginTop: 8 }} rows={2} placeholder="Rubric — what a correct answer should cover" value={manual.rubric} onChange={(e) => setManual({ ...manual, rubric: e.target.value })} />
                  )}
                  <button className="btn primary" type="submit" style={{ marginTop: 10 }}>Add question</button>
                </form>
              </div>

              <div className="card builder-card">
                <span className="eyebrow">Upload a prepared question set (CSV)</span>
                <p className="dash-sub">
                  Columns: type,prompt,points,rubric,section (optional),option_1,option_1_correct,option_2,option_2_correct,option_3,option_3_correct,option_4,option_4_correct
                </p>
                <div className="row" style={{ gap: 8, marginBottom: 6 }}>
                  <TemplateButton template="essay" label="Essay template" />
                  <TemplateButton template="mcq" label="MCQ template" />
                </div>
                <form onSubmit={uploadCsv} className="row">
                  <input type="file" accept=".csv,.xlsx,.xls" onChange={(e) => setCsvFile(e.target.files[0])} />
                  <button className="btn primary" type="submit" disabled={!csvFile || importingCsv}>{importingCsv ? "Importing…" : "Import CSV"}</button>
                </form>
              </div>

              <div className="card builder-card">
                <span className="eyebrow">Generate draft questions from notes (AI generator)</span>
                <p className="dash-sub">
                  Paste notes or upload a .txt, .md, .pdf, .docx, or .pptx file (slides up to 25 MB). Leave both empty to use the notes already saved on this course's lectures. Drafts are shown for review — nothing is added to the exam until you save them.
                </p>
                <form onSubmit={runGenerate}>
                  <textarea rows={5} placeholder="Paste lecture notes here…" value={notesText} onChange={(e) => setNotesText(e.target.value)} />
                  <div className="row" style={{ marginTop: 8 }}>
                    <input type="file" accept=".txt,.md,.pdf,.docx,.pptx" onChange={(e) => setNotesFile(e.target.files[0])} />
                    <label className="mini-label">MCQs<input type="number" min="0" max="20" value={mcqCount} onChange={(e) => setMcqCount(Number(e.target.value))} /></label>
                    <label className="mini-label">Essays<input type="number" min="0" max="10" value={essayCount} onChange={(e) => setEssayCount(Number(e.target.value))} /></label>
                    <button className="btn primary" type="submit" disabled={generating}>{generating ? (retrying ? "Retrying…" : "Generating…") : "Generate"}</button>
                  </div>
                  <label className="bloom-toggle">
                    <input type="checkbox" checked={bloomOn} onChange={(e) => setBloomOn(e.target.checked)} />
                    Set the Bloom's taxonomy mix for the MCQs
                  </label>
                  {bloomOn && (
                    <>
                      <BloomMixEditor mix={bloomMix} onChange={setBloomMix} mcqCount={mcqCount} />
                      <p className="dash-sub" style={{ marginTop: 6 }}>
                        You decide the mix for each exam: a mid-semester quiz can lean on Remember and Understand, a final on Apply, Analyse and Evaluate.
                        {courseBloomDefault && (
                          <> This course has a default mix, already filled in above — <button type="button" className="btn small" onClick={() => setBloomMix({ ...courseBloomDefault })}>reset to course default</button></>
                        )}
                      </p>
                    </>
                  )}
                  {!bloomOn && <p className="dash-sub" style={{ marginTop: 6 }}>Off: the AI generator chooses the levels itself, and still tags each question with the level it tests.</p>}
                </form>

                {drafts && (
                  <div className="draft-review">
                    <span className="eyebrow">Review before saving ({drafts.length})</span>
                    {notesSource && <p className="dash-sub">Generated from {notesSource}.</p>}
                    {drafts.map((d, i) => (
                      <div key={i} className="question-row">
                        <div style={{ width: "100%" }}>
                          <span className="chip-plain">{d.type}</span>{" "}
                          <span className="chip-plain">{d.points} pt</span>{" "}
                          <span className="chip-plain">ai_generated</span>{" "}
                          <select value={d.bloomLevel || ""} onChange={(e) => updateDraft(i, { bloomLevel: e.target.value || null })} title="Bloom's taxonomy level">
                            <option value="">No level</option>
                            {BLOOM_LEVELS.map((l) => <option key={l.key} value={l.key}>{l.label}</option>)}
                          </select>
                          <textarea rows={2} style={{ marginTop: 6 }} value={d.prompt} onChange={(e) => updateDraft(i, { prompt: e.target.value })} />
                          {d.type === "mcq" ? (
                            <ul className="option-preview">
                              {(d.options || []).map((o, oi) => (
                                <li key={oi} className={o.correct ? "correct" : ""}>{o.label}</li>
                              ))}
                            </ul>
                          ) : (
                            <textarea rows={2} placeholder="Rubric" value={d.rubric || ""} onChange={(e) => updateDraft(i, { rubric: e.target.value })} />
                          )}
                        </div>
                        <button className="btn danger" onClick={() => removeDraft(i)}>Discard</button>
                      </div>
                    ))}
                    {drafts.length > 0 && (
                      <button className="btn primary" disabled={savingDrafts} onClick={saveDrafts} style={{ marginTop: 10 }}>
                        {savingDrafts ? "Saving…" : `Save ${drafts.length} question(s) to exam`}
                      </button>
                    )}
                  </div>
                )}
              </div>
              </>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
