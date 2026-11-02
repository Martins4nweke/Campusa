import { useEffect, useState, useCallback, useRef } from "react";
import WeightFields, { weightsError } from "../components/WeightFields.jsx";
import { useNavigate, useSearchParams } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import CourseChat from "../components/CourseChat.jsx";
import SubjectCatsPanel from "../components/SubjectCatsPanel.jsx";
import { staffApi, getStoredStaff, clearSession } from "../lib/staffApi.js";
import { BloomMixEditor, BALANCED_MIX, mixTotal } from "../components/BloomMix.jsx";
import "./StaffDashboard.css";
import "./ExamBuilder.css";
import TemplateButton from "../components/TemplateButton.jsx";

// Course/module management + co-invigilation (see DECISIONS.md). Only
// a course's coordinator can invite/remove co-invigilators or add
// modules — a co-invigilator sees the same course but read-only, which
// is the whole point: they were added, they don't get to add others.
export default function Courses() {
  const navigate = useNavigate();
  const staff = getStoredStaff();
  const [searchParams] = useSearchParams();

  const [courses, setCourses] = useState([]);
  const [courseId, setCourseId] = useState(null);
  // "" = the institution's current period (default); "__all" = every
  // period; anything else = that period's key (see server lib/periods.js).
  const [periodView, setPeriodView] = useState("");
  const [currentPeriodLabel, setCurrentPeriodLabel] = useState(null);
  const [invigilators, setInvigilators] = useState([]);
  const [modules, setModules] = useState([]);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const [showNewCourse, setShowNewCourse] = useState(false);
  const [newCourse, setNewCourse] = useState({ code: "", title: "", departmentId: "", academicSessionId: "", level: "", term: "", programmeId: "", quizWeight: "20", assignmentWeight: "10" });

  // Department/Faculty/Academic-Session foundation (see
  // PLATFORM_BLUEPRINT.md §2, Phase 1) — read-only lookup used to
  // populate the department/session dropdowns below. Scoping a course
  // this way is optional (an institution that hasn't set up
  // Departments/Sessions yet can just leave these blank, same as
  // before this feature existed).
  const [academicStructure, setAcademicStructure] = useState({ faculties: [], departments: [], sessions: [], currentSession: null, programmes: [] });
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("invigilator");
  const [inviting, setInviting] = useState(false);
  const [newModuleTitle, setNewModuleTitle] = useState("");

  // Course Coordinator transfer (see PLATFORM_BLUEPRINT.md §1/Phase 2).
  const [showTransfer, setShowTransfer] = useState(false);
  const [transferEmail, setTransferEmail] = useState("");
  const [removeOutgoing, setRemoveOutgoing] = useState(false);
  const [transferring, setTransferring] = useState(false);

  // Course-level archive/delete kebab menu (decided 2026-09-25/26, see
  // DECISIONS.md "Course archiving + guarded delete") — same
  // menuOpenId/click-outside pattern as ExamBuilder.jsx's exam kebab.
  const [courseMenuOpenId, setCourseMenuOpenId] = useState(null);
  const [openFor, setOpenFor] = useState(null); // course being copied into a new session
  const [openTarget, setOpenTarget] = useState("");
  const [openBusy, setOpenBusy] = useState(false);
  const courseMenuRef = useRef(null);

  useEffect(() => {
    if (!courseMenuOpenId) return;
    function onDocClick(e) {
      if (courseMenuRef.current && !courseMenuRef.current.contains(e.target)) setCourseMenuOpenId(null);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [courseMenuOpenId]);

  // Continuous Assessment: per-course roster + CA/main weight split (see
  // DECISIONS.md "Continuous assessment").
  const [roster, setRoster] = useState([]);
  const [quizWeightInput, setQuizWeightInput] = useState("");
  const [assignWeightInput, setAssignWeightInput] = useState("");
  const [savingWeight, setSavingWeight] = useState(false);
  // Credit units (see DECISIONS.md "Phase 6 — grading scale") — feeds
  // the credit-weighted CGPA formula, same coordinator-only edit
  // pattern as CA weight above.
  const [creditUnitsInput, setCreditUnitsInput] = useState("");
  // Default Bloom's mix that pre-fills the Exam Builder's generator panel
  // (the lecturer still sets the mix for each exam).
  const [bloomInput, setBloomInput] = useState({ ...BALANCED_MIX });
  const [bloomIsSet, setBloomIsSet] = useState(false);
  const [savingBloom, setSavingBloom] = useState(false);
  const [savingCreditUnits, setSavingCreditUnits] = useState(false);
  const [regDeadlineInput, setRegDeadlineInput] = useState("");
  const [savingRegDeadline, setSavingRegDeadline] = useState(false);
  const [rosterFile, setRosterFile] = useState(null);
  const [importingRoster, setImportingRoster] = useState(false);
  // Roster search + archived visibility + bulk selection (decided
  // 2026-09-26, see DECISIONS.md "Course roster: bulk actions + search +
  // hide archived by default"). Search is a plain case-insensitive
  // substring match against name + matric number — typing a year like
  // "2024" already works with no special parsing, since this
  // institution's matric numbers carry the year as literal text
  // (DUFUHS/PST/2024/00041); it's just as valid to search a name or a
  // full matric number.
  const [rosterSearch, setRosterSearch] = useState("");
  const [showArchivedRoster, setShowArchivedRoster] = useState(false);
  const [rosterMenuOpenId, setRosterMenuOpenId] = useState(null);
  const rosterMenuRef = useRef(null);
  const [selectedRosterIds, setSelectedRosterIds] = useState(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);

  // Roster row kebab (see DECISIONS.md "Course roster: bulk actions +
  // search + hide archived by default") — same click-outside pattern as
  // the course kebab above, but keyed off a plain ref since only ONE
  // roster row's menu is ever open at a time regardless of which row.
  useEffect(() => {
    if (!rosterMenuOpenId) return;
    function onDocClick(e) {
      if (rosterMenuRef.current && !rosterMenuRef.current.contains(e.target)) setRosterMenuOpenId(null);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [rosterMenuOpenId]);

  useEffect(() => {
    if (!staff) {
      navigate("/staff/login");
      return;
    }
    staffApi
      .listCourses()
      .then(({ courses, currentPeriodLabel: curLabel }) => {
        setCourses(courses);
        setCurrentPeriodLabel(curLabel || null);
        // Deep link from the notification bell (?courseChat=<courseId>)
        // wins over the "just pick the first course" default — see
        // DECISIONS.md "Notifications: cross-app unread bell".
        const deepLinkCourse = searchParams.get("courseChat");
        if (deepLinkCourse) {
          setCourseId(deepLinkCourse);
          const linked = courses.find((c) => c.id === deepLinkCourse);
          if (linked && linked.is_current_period === false) setPeriodView(linked.period_key);
        } else if (courses[0]) {
          setCourseId(courses[0].id);
          // Courses arrive current-period first, so a non-current first
          // course means there is nothing in the current period: show all.
          if (courses[0].is_current_period === false) setPeriodView("__all");
        }
      })
      .catch((err) => setError(err.message));
    staffApi
      .getAcademicStructure()
      .then((structure) => {
        setAcademicStructure(structure);
        // Default the new-course form to the institution's current
        // session/term, same "default to now" rule as the drill-down
        // everywhere else (see PLATFORM_BLUEPRINT.md §2) — the
        // coordinator can still change it before submitting.
        if (structure.currentSession) {
          setNewCourse((prev) => ({
            ...prev,
            academicSessionId: structure.currentSession.id,
            term: structure.currentSession.currentTerm || prev.term,
          }));
        }
      })
      .catch(() => {}); // non-fatal — course creation still works unscoped if this fails
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshCourseDetail = useCallback(() => {
    if (!courseId) return;
    staffApi
      .listInvigilators(courseId)
      .then(({ invigilators }) => setInvigilators(invigilators))
      .catch((err) => setError(err.message));
    staffApi
      .listModules(courseId)
      .then(({ modules }) => setModules(modules))
      .catch((err) => setError(err.message));
    // Viewing the roster is coordinator-or-co_lecturer (see
    // DECISIONS.md "Co-teaching: roster is viewable by co-lecturers") —
    // a co-lecturer delivering lectures/grading CA quizzes for this
    // exact roster has real use for seeing who's on it. A plain
    // invigilator still doesn't, and skipping the call for them avoids
    // firing a request that's guaranteed to 404 and stomping the page's
    // error banner with a confusing "Course not found."
    const role = courses.find((c) => c.id === courseId)?.role;
    if (role === "coordinator" || role === "co_lecturer") {
      staffApi
        .getCourseRoster(courseId)
        .then(({ roster }) => setRoster(roster))
        .catch((err) => setError(err.message));
    } else {
      setRoster([]);
    }
  }, [courseId, courses]);

  useEffect(() => {
    refreshCourseDetail();
  }, [refreshCourseDetail]);

  // Reset roster search/selection when switching courses — a selection
  // made on one course's roster has no meaning on another's, and a
  // leftover search term would otherwise silently hide everyone on the
  // newly-picked course until noticed.
  useEffect(() => {
    setRosterSearch("");
    setShowArchivedRoster(false);
    setSelectedRosterIds(new Set());
  }, [courseId]);

  useEffect(() => {
    const c = courses.find((c) => c.id === courseId);
    {
      const asg = c ? Number(c.assignment_weight_percent || 0) : 0;
      setAssignWeightInput(c ? String(asg) : "");
      setQuizWeightInput(c ? String(Number(c.ca_weight_percent) - asg) : "");
    }
    setCreditUnitsInput(c ? String(c.credit_units) : "");
    setBloomIsSet(!!(c && c.bloom_default));
    setBloomInput(c && c.bloom_default ? { ...c.bloom_default } : { ...BALANCED_MIX });
    // <input type="date"> wants "YYYY-MM-DD" — slice the stored
    // timestamp down to that, or leave blank for "no deadline".
    setRegDeadlineInput(c && c.registration_deadline ? c.registration_deadline.slice(0, 10) : "");
  }, [courseId, courses]);

  function flash(msg) {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  }

  const activeCourse = courses.find((c) => c.id === courseId);

  // Period selector: the current period by default, any earlier one on
  // request. Only shown when the staff member has courses in more than
  // one period, so an institution not using terms sees no change.
  const hasPeriods = courses.some((c) => c.is_current_period === false);
  const periodOptions = [];
  for (const c of courses) {
    if (c.is_current_period === false && c.period_key && !periodOptions.some((o) => o.key === c.period_key)) {
      periodOptions.push({ key: c.period_key, label: c.period_label });
    }
  }
  function inPeriodView(c, view) {
    if (view === "__all") return true;
    if (view === "") return c.is_current_period !== false;
    return c.period_key === view;
  }
  const visibleCourses = courses.filter((c) => inPeriodView(c, periodView));
  function changePeriod(view) {
    setPeriodView(view);
    const stillVisible = courses.find((c) => c.id === courseId && inPeriodView(c, view));
    if (!stillVisible) {
      const first = courses.find((c) => inPeriodView(c, view));
      setCourseId(first ? first.id : null);
    }
  }
  const isCoordinator = activeCourse?.role === "coordinator";
  // Creating a module (topic) is a co-teaching write, open to co_lecturers
  // too — see DECISIONS.md "Co-teaching". Editing/deleting one is
  // narrower: coordinator, or the co-lecturer who created it.
  const canCreateContent = isCoordinator || activeCourse?.role === "co_lecturer";
  const canManageModule = (m) => isCoordinator || m.created_by === staff.id;

  // "Open for new session": copy this course into another session (no roster,
  // exams or marks), then jump to the new copy.
  async function openForNewSession() {
    if (!openFor || !openTarget) return;
    setError(null);
    setOpenBusy(true);
    try {
      const { course, existed } = await staffApi.openCourseForSession(openFor.id, openTarget);
      const { courses: fresh } = await staffApi.listCourses();
      setCourses(fresh);
      const made = fresh.find((x) => x.id === course.id);
      if (made) {
        setCourseId(made.id);
        setPeriodView(made.is_current_period === false ? made.period_key : "");
      }
      setOpenFor(null);
      setOpenTarget("");
      flash(existed
        ? `${course.code} is already open in that session.`
        : `${course.code} is now open in the new session. Import its roster to enrol students.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setOpenBusy(false);
    }
  }

  async function createCourse(e) {
    e.preventDefault();
    setError(null);
    const weightProblem = weightsError(newCourse.quizWeight, newCourse.assignmentWeight);
    if (weightProblem) return setError(weightProblem);
    try {
      const { course } = await staffApi.createCourse({
        ...newCourse,
        level: newCourse.level ? Number(newCourse.level) : null,
        quizWeightPercent: Number(newCourse.quizWeight),
        assignmentWeightPercent: Number(newCourse.assignmentWeight),
      });
      setCourses((prev) => [course, ...prev]);
      setCourseId(course.id);
      // Re-read the list so the new course carries its period details.
      try {
        const { courses: fresh } = await staffApi.listCourses();
        setCourses(fresh);
        const made = fresh.find((x) => x.id === course.id);
        if (made && made.is_current_period === false) setPeriodView(made.period_key);
      } catch { /* non-fatal: the course is already in the list */ }
      setShowNewCourse(false);
      setNewCourse({
        code: "",
        title: "",
        departmentId: "",
        academicSessionId: academicStructure.currentSession?.id || "",
        level: "",
        term: academicStructure.currentSession?.currentTerm || "",
        programmeId: "",
        quizWeight: "20",
        assignmentWeight: "10",
      });
      flash(
        course.approval_status === "pending_hod_approval"
          ? `Created "${course.title}" — you're its coordinator. Hidden from students until your HOD approves it.`
          : `Created "${course.title}" — you're its coordinator.`
      );
    } catch (err) {
      setError(err.message);
    }
  }

  // Coordinator → HOD results submission (see PLATFORM_BLUEPRINT.md
  // §5/Phase 3).
  async function submitResultsForHod() {
    if (!activeCourse) return;
    setError(null);
    try {
      const { course } = await staffApi.submitResultsForHod(activeCourse.id);
      setCourses((prev) => prev.map((c) => (c.id === course.id ? { ...c, ...course } : c)));
      flash("Submitted for HOD approval.");
    } catch (err) {
      setError(err.message);
    }
  }

  // Course Coordinator transfer (see PLATFORM_BLUEPRINT.md §1/Phase 2).
  // On success this course drops out of "coordinator" view for the
  // current staff (or disappears from their list entirely if
  // removeOutgoing was checked), so we just refresh the course list
  // rather than trying to patch activeCourse in place.
  async function transferCoordinator(e) {
    e.preventDefault();
    if (!activeCourse) return;
    setError(null);
    setTransferring(true);
    try {
      const { newCoordinator } = await staffApi.transferCoordinator(activeCourse.id, transferEmail.trim(), removeOutgoing);
      const { courses: refreshed } = await staffApi.listCourses();
      setCourses(refreshed);
      setCourseId(refreshed[0]?.id || null);
      setShowTransfer(false);
      setTransferEmail("");
      setRemoveOutgoing(false);
      flash(`Transferred "${activeCourse.title}" to ${newCoordinator.fullName}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setTransferring(false);
    }
  }

  async function inviteInvigilator(e) {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    setError(null);
    try {
      await staffApi.addInvigilator(courseId, inviteEmail.trim(), inviteRole);
      setInviteEmail("");
      setInviteRole("invigilator");
      refreshCourseDetail();
      flash(
        inviteRole === "co_lecturer"
          ? "Co-lecturer added — they can now create and manage their own lectures, notes, quizzes and exams on this course."
          : "Co-invigilator added — they can now monitor and chat on this course's exams."
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setInviting(false);
    }
  }

  async function removeInvigilator(staffId, name) {
    if (!confirm(`Remove ${name} from this course?`)) return;
    try {
      await staffApi.removeInvigilator(courseId, staffId);
      refreshCourseDetail();
    } catch (err) {
      setError(err.message);
    }
  }

  // Co-teaching (see DECISIONS.md): switch a member between plain
  // invigilator and co_lecturer without a remove-then-re-add round trip.
  async function changeInvigilatorRole(staffId, role) {
    try {
      await staffApi.updateInvigilatorRole(courseId, staffId, role);
      refreshCourseDetail();
      flash(role === "co_lecturer" ? "Promoted to co-lecturer." : "Changed to plain invigilator.");
    } catch (err) {
      setError(err.message);
    }
  }

  async function addModule(e) {
    e.preventDefault();
    if (!newModuleTitle.trim()) return;
    setError(null);
    try {
      await staffApi.createModule(courseId, newModuleTitle.trim());
      setNewModuleTitle("");
      refreshCourseDetail();
      flash("Module added.");
    } catch (err) {
      setError(err.message);
    }
  }

  async function removeModule(m) {
    if (!confirm(`Delete the "${m.title}" module? This can't be undone.`)) return;
    try {
      await staffApi.deleteModule(courseId, m.id);
      refreshCourseDetail();
      flash("Module deleted.");
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveCaWeight(e) {
    e.preventDefault();
    const problem = weightsError(quizWeightInput, assignWeightInput);
    if (problem) {
      setError(problem);
      return;
    }
    setSavingWeight(true);
    setError(null);
    try {
      const { course } = await staffApi.updateCourse(courseId, {
        quizWeightPercent: Number(quizWeightInput),
        assignmentWeightPercent: Number(assignWeightInput),
      });
      setCourses((prev) => prev.map((c) => (c.id === courseId ? { ...c, ca_weight_percent: course.ca_weight_percent, assignment_weight_percent: course.assignment_weight_percent } : c)));
      flash(`Saved: assignments ${course.assignment_weight_percent}%, quizzes ${Number(course.ca_weight_percent) - Number(course.assignment_weight_percent)}%, exam ${100 - Number(course.ca_weight_percent)}%.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingWeight(false);
    }
  }

  async function saveBloomDefault(clear) {
    if (!clear && mixTotal(bloomInput) !== 100) {
      setError("The Bloom's mix must add up to exactly 100%.");
      return;
    }
    setSavingBloom(true);
    setError(null);
    try {
      const { course } = await staffApi.updateCourse(courseId, { bloomDefault: clear ? null : bloomInput });
      setCourses((prev) => prev.map((c) => (c.id === courseId ? { ...c, bloom_default: course.bloom_default } : c)));
      flash(clear ? "Default Bloom's mix cleared." : "Default Bloom's mix saved. It pre-fills the question generator; lecturers can still change it for each exam.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingBloom(false);
    }
  }

  async function saveCreditUnits(e) {
    e.preventDefault();
    const n = Number(creditUnitsInput);
    if (!Number.isInteger(n) || n <= 0) {
      setError("Credit units must be a positive whole number.");
      return;
    }
    setSavingCreditUnits(true);
    setError(null);
    try {
      const { course } = await staffApi.updateCourse(courseId, { creditUnits: n });
      setCourses((prev) => prev.map((c) => (c.id === courseId ? { ...c, credit_units: course.credit_units } : c)));
      flash(`Credit units set to ${course.credit_units}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingCreditUnits(false);
    }
  }

  // Registration deadline (see DECISIONS.md "Course registration:
  // roster = eligibility, registration = access"). Blank input clears
  // it back to "open the whole time" — sent as `null`, not omitted, so
  // updateCourse actually overwrites a previously-set date.
  async function saveRegDeadline(e) {
    e.preventDefault();
    setSavingRegDeadline(true);
    setError(null);
    try {
      const { course } = await staffApi.updateCourse(courseId, {
        registrationDeadline: regDeadlineInput ? new Date(`${regDeadlineInput}T23:59:59`).toISOString() : null,
      });
      setCourses((prev) => prev.map((c) => (c.id === courseId ? { ...c, registration_deadline: course.registration_deadline } : c)));
      flash(course.registration_deadline ? `Registration closes ${new Date(course.registration_deadline).toLocaleDateString()}.` : "Registration deadline cleared — open the whole time.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingRegDeadline(false);
    }
  }

  async function importRoster(e) {
    e.preventDefault();
    if (!rosterFile) return;
    setImportingRoster(true);
    setError(null);
    try {
      const { imported, skipped, skippedOverLimit, limitMessage } = await staffApi.importCourseRoster(courseId, rosterFile);
      setRosterFile(null);
      const { roster } = await staffApi.getCourseRoster(courseId);
      setRoster(roster);
      flash(`Roster imported: ${imported} added/updated${skipped ? `, ${skipped} skipped` : ""}.`);
      if (skippedOverLimit) setError(`${skippedOverLimit} student${skippedOverLimit === 1 ? " was" : "s were"} not added. ${limitMessage || ""}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setImportingRoster(false);
    }
  }

  // Archiving/unarchiving a roster entry (decided 2026-09-25, see
  // DECISIONS.md "Course roster: removing a student") — the everyday
  // "student moved to another class/section" action. Reversible, and
  // safe for a student with real exam history (unlike delete below),
  // since the row stays in place.
  // Editing a roster entry's name or e-mail: changes the student's record and every roster they are on.
  const [editRoster, setEditRoster] = useState(null);
  async function saveRosterContact() {
    setError(null);
    try {
      const { roster: updated } = await staffApi.updateCourseRosterContact(courseId, editRoster.id, { fullName: editRoster.fullName, email: editRoster.email });
      setRoster((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      flash(`${updated.full_name} updated everywhere.`);
      setEditRoster(null);
    } catch (err) {
      setError(err.message);
    }
  }
  async function toggleRosterArchived(r) {
    setError(null);
    try {
      const { roster: updated } = await staffApi.setCourseRosterArchived(courseId, r.id, !r.archived_at);
      setRoster((prev) => prev.map((x) => (x.id === r.id ? updated : x)));
      flash(updated.archived_at ? `${r.full_name} archived.` : `${r.full_name} restored to the active roster.`);
    } catch (err) {
      setError(err.message);
    }
  }

  // Resolving a pending drop request (see DECISIONS.md "Course drop:
  // requires coordinator approval") — approve actually drops the student
  // (registered_at is cleared server-side), reject just leaves them
  // registered with the pending flag cleared. Modeled directly on
  // toggleRosterArchived above.
  async function resolveDropRequest(r, approve) {
    setError(null);
    try {
      const { roster: updated } = await staffApi.resolveDropRequest(courseId, r.id, approve);
      setRoster((prev) => prev.map((x) => (x.id === r.id ? updated : x)));
      flash(approve ? `${r.full_name}'s drop request approved — they're no longer registered.` : `${r.full_name}'s drop request rejected — they stay registered.`);
    } catch (err) {
      setError(err.message);
    }
  }

  // Permanently deleting a roster entry (decided 2026-09-25, see
  // DECISIONS.md "Course roster: removing a student") — coordinator-only,
  // same as import; matches the confirm() + optimistic-list-update
  // pattern already used by removeModule/removeMember above. The server
  // rejects this with a 409 (surfaced via setError below) for a student
  // who already has exam activity under this course — archive instead.
  async function removeRosterEntry(r) {
    if (!confirm(`Permanently delete ${r.full_name} (${r.matric_number}) from this course's roster? This can't be undone.`)) return;
    setError(null);
    try {
      await staffApi.removeCourseRosterEntry(courseId, r.id);
      setRoster((prev) => prev.filter((x) => x.id !== r.id));
      setSelectedRosterIds((prev) => {
        if (!prev.has(r.id)) return prev;
        const next = new Set(prev);
        next.delete(r.id);
        return next;
      });
      flash(`${r.full_name} deleted from the roster.`);
    } catch (err) {
      setError(err.message);
    }
  }

  // Search: plain case-insensitive substring match on name + matric
  // number (see the state comment above for why that alone already
  // covers "find everyone from 2024"). Archived visibility: hidden by
  // default (see DECISIONS.md "Course roster: bulk actions + search +
  // hide archived by default" — archiving is supposed to make someone
  // disappear from the everyday view, not just get tagged in place),
  // toggled back on with the "Show archived" control, which then shows
  // ONLY archived rows — restoring or permanently deleting an archived
  // student is still done from that same view, just not mixed in with
  // the active roster by default.
  const visibleRoster = roster.filter((r) => {
    if (showArchivedRoster ? !r.archived_at : !!r.archived_at) return false;
    if (!rosterSearch.trim()) return true;
    const q = rosterSearch.trim().toLowerCase();
    return r.full_name.toLowerCase().includes(q) || r.matric_number.toLowerCase().includes(q);
  });
  const allVisibleSelected = visibleRoster.length > 0 && visibleRoster.every((r) => selectedRosterIds.has(r.id));

  function toggleRosterSelected(id) {
    setSelectedRosterIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAllVisible() {
    setSelectedRosterIds((prev) => {
      if (allVisibleSelected) {
        const next = new Set(prev);
        for (const r of visibleRoster) next.delete(r.id);
        return next;
      }
      const next = new Set(prev);
      for (const r of visibleRoster) next.add(r.id);
      return next;
    });
  }

  // Bulk archive/restore — always safe, no guard, same reasoning as the
  // single-row version (see toggleRosterArchived above).
  async function bulkArchiveSelected(archived) {
    const ids = [...selectedRosterIds];
    if (ids.length === 0) return;
    setBulkBusy(true);
    setError(null);
    try {
      const { roster: updated } = await staffApi.bulkSetCourseRosterArchived(courseId, ids, archived);
      const byId = new Map(updated.map((r) => [r.id, r]));
      setRoster((prev) => prev.map((r) => byId.get(r.id) || r));
      setSelectedRosterIds(new Set());
      flash(`${updated.length} student${updated.length === 1 ? "" : "s"} ${archived ? "archived" : "restored"}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBulkBusy(false);
    }
  }

  // Bulk delete — see the route's own comment (courses.js) for why this
  // is "delete everyone it safely can, skip and report the rest" rather
  // than an all-or-nothing failure the moment one selected student turns
  // out to have exam history.
  async function bulkDeleteSelected() {
    const ids = [...selectedRosterIds];
    if (ids.length === 0) return;
    if (!confirm(`Permanently delete ${ids.length} student${ids.length === 1 ? "" : "s"} from this course's roster? This can't be undone. Anyone with existing exam activity will be skipped and left in place instead.`)) return;
    setBulkBusy(true);
    setError(null);
    try {
      const { deletedIds, skipped } = await staffApi.bulkRemoveCourseRosterEntries(courseId, ids);
      setRoster((prev) => prev.filter((r) => !deletedIds.includes(r.id)));
      setSelectedRosterIds(new Set());
      const parts = [`${deletedIds.length} deleted`];
      if (skipped.length > 0) {
        parts.push(`${skipped.length} skipped (already have exam activity — archive them instead): ${skipped.map((s) => s.fullName).join(", ")}`);
      }
      flash(parts.join(" · "));
    } catch (err) {
      setError(err.message);
    } finally {
      setBulkBusy(false);
    }
  }

  // Archiving/unarchiving a whole course (decided 2026-09-25/26, see
  // DECISIONS.md "Course archiving + guarded delete") — reversible, no
  // confirm needed, same reasoning as roster-entry archive above.
  async function toggleCourseArchived(c) {
    setError(null);
    try {
      const { course: updated } = await staffApi.updateCourse(c.id, { archived: !c.archived_at });
      setCourses((prev) => prev.map((x) => (x.id === c.id ? { ...x, ...updated } : x)));
      flash(updated.archived_at ? `"${c.code}" archived.` : `"${c.code}" restored.`);
    } catch (err) {
      setError(err.message);
    }
  }

  // Permanently deleting a course — the server blocks this (409) if any
  // exam under it has real exam_sessions or any lecture has real
  // attendance; see the guard comment in courses.js. That message is
  // surfaced via setError below exactly as returned.
  async function removeCourse(c) {
    if (!confirm(`Permanently delete "${c.code} — ${c.title}"? This can't be undone, and removes its modules, roster, co-invigilators and lectures.`)) return;
    setError(null);
    try {
      await staffApi.deleteCourse(c.id);
      setCourses((prev) => prev.filter((x) => x.id !== c.id));
      if (courseId === c.id) setCourseId(null);
      flash(`"${c.code}" deleted.`);
    } catch (err) {
      setError(err.message);
    }
  }

  function signOut() {
    clearSession();
    navigate("/staff/login");
  }

  if (!staff) return null;

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{staff.institutionName}</span>
          <span className="dash-exam-name mono">Courses</span>
        </div>
        <StaffNav />
        <div className="dash-header-right">
          <span>{staff.fullName}</span>
          <button className="btn" onClick={signOut}>Sign out</button>
        </div>
      </header>

      {error && <div className="error-box dash-error">{error}</div>}
      {notice && <div className="notice-box dash-error">{notice}</div>}
      <div style={{ maxWidth: 1000, margin: "0 auto", padding: "0 22px" }}><SubjectCatsPanel /></div>

      <div className="builder-body">
        <aside className="builder-sidebar">
          <div className="card builder-card">
            <span className="eyebrow">Your courses</span>
            {hasPeriods && (
              <div style={{ margin: "6px 0 10px" }}>
                <select
                  aria-label="Academic period"
                  value={periodView}
                  onChange={(e) => changePeriod(e.target.value)}
                  style={{ width: "100%" }}
                >
                  <option value="">{currentPeriodLabel ? `Current — ${currentPeriodLabel}` : "Current period"}</option>
                  {periodOptions.map((o) => (
                    <option key={o.key} value={o.key}>Earlier — {o.label}</option>
                  ))}
                  <option value="__all">All periods</option>
                </select>
              </div>
            )}
            <div className="exam-list">
              {visibleCourses.map((c) => (
                <div key={c.id} className="exam-list-entry">
                  <div
                    className={`exam-list-item ${c.id === courseId ? "active" : ""}`}
                    onClick={() => setCourseId(c.id)}
                  >
                    <span>
                      {c.unread_chat && (
                        <span title="Unread course chat" style={{ color: "var(--flag, #c0392b)", fontSize: 10, marginRight: 4 }}>●</span>
                      )}
                      {c.code}
                      {c.archived_at && <span className="chip-plain draft" style={{ marginLeft: 6 }}>archived</span>}
                      {(c.level || c.term_label) && (
                        <span className="dash-sub" style={{ display: "block", fontSize: 11, margin: 0 }}>
                          {[c.level ? `${c.level} Level` : null, c.term_label].filter(Boolean).join(" · ")}
                        </span>
                      )}
                    </span>
                    <span className={`chip-plain ${c.role === "coordinator" ? "" : "draft"}`}>
                      {c.role === "coordinator" ? "coordinator" : c.role === "co_lecturer" ? "co-lecturer" : "invigilator"}
                    </span>
                  </div>
                  {c.role === "coordinator" && (
                    <div className="exam-list-item-menu" ref={courseMenuOpenId === c.id ? courseMenuRef : null}>
                      <button
                        type="button"
                        className="kebab-btn"
                        aria-label="Course actions"
                        onClick={(e) => { e.stopPropagation(); setCourseMenuOpenId(courseMenuOpenId === c.id ? null : c.id); }}
                      >
                        ⋮
                      </button>
                      {courseMenuOpenId === c.id && (
                        <div className="kebab-menu" onClick={(e) => e.stopPropagation()}>
                          <button type="button" onClick={() => { toggleCourseArchived(c); setCourseMenuOpenId(null); }}>
                            {c.archived_at ? "Unarchive" : "Archive"}
                          </button>
                          <button type="button" onClick={() => { setOpenFor(c); setOpenTarget(""); setCourseMenuOpenId(null); }}>
                            Open for new session…
                          </button>
                          <button type="button" className="danger" onClick={() => { removeCourse(c); setCourseMenuOpenId(null); }}>
                            Delete
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
              {courses.length === 0 && <p className="dash-sub">No courses yet.</p>}
              {courses.length > 0 && visibleCourses.length === 0 && (
                <p className="dash-sub">No courses in this period.</p>
              )}
            </div>
            <button className="btn" style={{ marginTop: 10, width: "100%", justifyContent: "center" }} onClick={() => setShowNewCourse((v) => !v)}>
              {showNewCourse ? "Cancel" : "+ New course"}
            </button>
            {showNewCourse && (
              <form onSubmit={createCourse} className="new-exam-form">
                <input placeholder="Code (e.g. PHY204)" required value={newCourse.code} onChange={(e) => setNewCourse({ ...newCourse, code: e.target.value })} />
                <input placeholder="Title (e.g. Physics 204)" required value={newCourse.title} onChange={(e) => setNewCourse({ ...newCourse, title: e.target.value })} />
                {/* Department/Session/Level/Term scoping (see
                    PLATFORM_BLUEPRINT.md §2, Phase 1) — all optional;
                    "No department yet" / "Unscoped" keep this working
                    exactly as before for an institution that hasn't set
                    these up. */}
                <select value={newCourse.departmentId} onChange={(e) => setNewCourse({ ...newCourse, departmentId: e.target.value, programmeId: "" })}>
                  <option value="">No department</option>
                  {academicStructure.departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.shortCode} — {d.name}</option>
                  ))}
                </select>
                {newCourse.departmentId && (
                  <select value={newCourse.programmeId} onChange={(e) => setNewCourse({ ...newCourse, programmeId: e.target.value })}>
                    <option value="">No programme</option>
                    {(academicStructure.programmes || []).filter((p) => p.departmentId === newCourse.departmentId).map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                )}
                <select value={newCourse.academicSessionId} onChange={(e) => setNewCourse({ ...newCourse, academicSessionId: e.target.value })}>
                  <option value="">Unscoped (no session)</option>
                  {academicStructure.sessions.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}{s.isCurrent ? " (current)" : ""}</option>
                  ))}
                </select>
                <input placeholder="Level (e.g. 200)" type="number" value={newCourse.level} onChange={(e) => setNewCourse({ ...newCourse, level: e.target.value })} />
                <input placeholder="Term (e.g. First)" value={newCourse.term} onChange={(e) => setNewCourse({ ...newCourse, term: e.target.value })} />
                <span className="eyebrow">Grade weights</span>
                <WeightFields
                  quiz={newCourse.quizWeight}
                  assignment={newCourse.assignmentWeight}
                  onChange={(w) => setNewCourse((prev) => ({ ...prev, quizWeight: w.quiz, assignmentWeight: w.assignment }))}
                />
                <button className="btn primary" type="submit" style={{ width: "100%", justifyContent: "center" }}>Create — you'll be coordinator</button>
              </form>
            )}
          </div>
        </aside>

        <main className="builder-main">
          {openFor && (
            <div className="card builder-card" style={{ marginBottom: 12 }}>
              <span className="eyebrow">Open {openFor.code} for a new session</span>
              <p className="dash-sub">
                Copies the course (code, title, credit units, level, term, coordinator and co-lecturers) into the session you pick.
                The roster, exams and marks start empty, and the earlier session stays exactly as it is.
              </p>
              <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <select value={openTarget} onChange={(e) => setOpenTarget(e.target.value)}>
                  <option value="">Choose session…</option>
                  {academicStructure.sessions.filter((s) => s.id !== openFor.academic_session_id).map((s) => (
                    <option key={s.id} value={s.id}>{s.name}{s.isCurrent ? " (current)" : ""}</option>
                  ))}
                </select>
                <button className="btn primary" disabled={!openTarget || openBusy} onClick={openForNewSession}>
                  {openBusy ? "Opening…" : "Open course"}
                </button>
                <button className="btn" onClick={() => setOpenFor(null)}>Cancel</button>
              </div>
            </div>
          )}
          {!activeCourse ? (
            <p className="dash-sub">
              {courses.length > 0 ? "No course selected — pick a period or a course on the left." : "No courses yet — create one to get started."}
            </p>
          ) : (
            <>
              <div className="card builder-card builder-exam-head">
                <div>
                  <span className="eyebrow">{activeCourse.code}</span>
                  <h2 style={{ margin: "2px 0 0" }}>{activeCourse.title}</h2>
                  <span className="dash-sub" style={{ marginBottom: 0 }}>
                    {[activeCourse.level ? `${activeCourse.level} Level` : null, activeCourse.period_label].filter(Boolean).join(" · ")}
                    {(activeCourse.level || activeCourse.period_label) && " · "}
                    Coordinated by {activeCourse.coordinator_name}
                    {activeCourse.role === "co_lecturer" && " · you're a co-lecturer here"}
                    {activeCourse.role === "invigilator" && " · you're a co-invigilator here"}
                  </span>
                  {activeCourse.period_closed_at && (
                    <p className="dash-sub" style={{ marginBottom: 0 }}>
                      <span className="chip-plain draft">period closed</span> — this course is read-only. Ask your Institution admin to reopen the period if a correction is needed.
                    </p>
                  )}
                  {activeCourse.approval_status === "pending_hod_approval" && (
                    <p className="dash-sub" style={{ marginBottom: 0 }}>
                      <span className="chip-plain draft">awaiting HOD approval</span> — hidden from students until approved.
                    </p>
                  )}
                  {activeCourse.approval_status === "rejected" && (
                    <p className="dash-sub" style={{ marginBottom: 0 }}>
                      <span className="chip-plain draft">rejected by HOD</span>
                      {activeCourse.approval_reject_reason ? `: "${activeCourse.approval_reject_reason}"` : ""}
                    </p>
                  )}
                </div>
                {activeCourse && !isCoordinator && (
                  <button
                    className="btn tiny"
                    onClick={async () => {
                      if (!confirm(`Leave ${activeCourse.code}? You will no longer have access to this course.`)) return;
                      try {
                        await staffApi.leaveCourse(activeCourse.id);
                        const { courses: refreshed } = await staffApi.listCourses();
                        setCourses(refreshed);
                        setCourseId(refreshed[0]?.id || null);
                        flash("You have left the course.");
                      } catch (err) {
                        setError(err.message);
                      }
                    }}
                  >
                    Leave this course
                  </button>
                )}
                {isCoordinator && (
                  <button className="btn tiny" onClick={() => setShowTransfer((v) => !v)}>
                    {showTransfer ? "Cancel" : "Transfer coordinator"}
                  </button>
                )}
              </div>

              {isCoordinator && activeCourse.department_id && (
                <div className="card builder-card" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <div>
                    <span className="eyebrow">Results status</span>
                    <p className="dash-sub" style={{ marginBottom: 0 }}>
                      {
                        {
                          draft: "Not yet submitted to your HOD.",
                          submitted_to_hod: "Submitted — awaiting HOD decision.",
                          hod_returned: `Returned by HOD${activeCourse.result_return_note ? `: "${activeCourse.result_return_note}"` : ""} — make corrections and resubmit.`,
                          pending_dean: "Approved by HOD — awaiting Dean decision.",
                          dean_returned: `Returned by Dean${activeCourse.result_return_note ? `: "${activeCourse.result_return_note}"` : ""} — your HOD will fix and resubmit, or send it back to you.`,
                          pending_registrar: "Approved by Dean — awaiting Registrar/VC sign-off.",
                          registrar_returned: `Returned by Registrar/VC${activeCourse.result_return_note ? `: "${activeCourse.result_return_note}"` : ""} — sent back to the Dean.`,
                          final_approved: "Signed off by Registrar/VC — final.",
                        }[activeCourse.result_status || "draft"]
                      }
                    </p>
                  </div>
                  {["draft", "hod_returned"].includes(activeCourse.result_status || "draft") && (
                    <button className="btn primary tiny" onClick={submitResultsForHod}>Submit for HOD approval</button>
                  )}
                </div>
              )}

              {isCoordinator && showTransfer && (
                <form onSubmit={transferCoordinator} className="card builder-card new-exam-form">
                  <span className="eyebrow">Transfer course coordinator</span>
                  <p className="dash-sub">
                    Hand this course to anyone else at your institution — they don't need to already be on the course.
                  </p>
                  <input
                    type="email"
                    placeholder="New coordinator's email"
                    required
                    value={transferEmail}
                    onChange={(e) => setTransferEmail(e.target.value)}
                  />
                  <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                    <input type="checkbox" checked={removeOutgoing} onChange={(e) => setRemoveOutgoing(e.target.checked)} />
                    Remove my own access to this course entirely
                  </label>
                  <p className="dash-sub" style={{ marginTop: 0 }}>
                    {removeOutgoing
                      ? "You'll lose all access to this course once transferred."
                      : "You'll stay on as a co-lecturer with full teaching access, just no longer the coordinator."}
                  </p>
                  <button className="btn primary" type="submit" disabled={transferring} style={{ width: "100%", justifyContent: "center" }}>
                    {transferring ? "Transferring…" : "Confirm transfer"}
                  </button>
                </form>
              )}

              <div className="card builder-card">
                <span className="eyebrow">Co-teaching &amp; co-invigilators</span>
                <p className="dash-sub">
                  {isCoordinator
                    ? "A co-lecturer can create and fully manage their own lectures, notes, quizzes and exams on this course (and see everyone else's). A plain invigilator can only monitor exams and use the chat."
                    : "Only the coordinator can add, remove, or change the role of members on this course."}
                </p>
                <div className="question-list">
                  {invigilators.length === 0 && <p className="dash-sub">No co-lecturers or co-invigilators yet.</p>}
                  {invigilators.map((inv) => (
                    <div key={inv.staff_id} className="question-row">
                      <div>
                        <p style={{ marginTop: 0 }}>
                          {inv.full_name}{" "}
                          <span className={`chip-plain ${inv.role === "co_lecturer" ? "" : "draft"}`} style={{ marginLeft: 4 }}>
                            {inv.role === "co_lecturer" ? "co-lecturer" : "invigilator"}
                          </span>
                        </p>
                        <span className="dash-sub" style={{ marginBottom: 0 }}>{inv.email}</span>
                      </div>
                      {isCoordinator && (
                        <div className="row" style={{ gap: 8 }}>
                          <select
                            value={inv.role}
                            onChange={(e) => changeInvigilatorRole(inv.staff_id, e.target.value)}
                            style={{ width: "auto" }}
                          >
                            <option value="invigilator">Invigilator</option>
                            <option value="co_lecturer">Co-lecturer</option>
                          </select>
                          <button className="btn danger" onClick={() => removeInvigilator(inv.staff_id, inv.full_name)}>Remove</button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                {isCoordinator && (
                  <form onSubmit={inviteInvigilator} className="row" style={{ marginTop: 12 }}>
                    <input
                      type="email"
                      placeholder="Existing staff's email"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      style={{ flex: 1 }}
                    />
                    <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)} style={{ width: "auto" }}>
                      <option value="invigilator">Invigilator</option>
                      <option value="co_lecturer">Co-lecturer</option>
                    </select>
                    <button className="btn primary" type="submit" disabled={inviting}>
                      {inviting ? "Adding…" : "Add"}
                    </button>
                  </form>
                )}
              </div>

              <CourseChat courseId={activeCourse.id} />

              <div className="card builder-card">
                <span className="eyebrow">Modules (topics)</span>
                <p className="dash-sub">Optional grouping for exams within this course — e.g. "Thermodynamics", "Kinetics".</p>
                <div className="question-list">
                  {modules.length === 0 && <p className="dash-sub">No modules yet.</p>}
                  {modules.map((m) => (
                    <div key={m.id} className="question-row">
                      <p style={{ margin: 0 }}>{m.title}</p>
                      {canManageModule(m) && (
                        <button className="btn danger" onClick={() => removeModule(m)}>Delete</button>
                      )}
                    </div>
                  ))}
                </div>
                {canCreateContent && (
                  <form onSubmit={addModule} className="row" style={{ marginTop: 12 }}>
                    <input placeholder="Module title" value={newModuleTitle} onChange={(e) => setNewModuleTitle(e.target.value)} style={{ flex: 1 }} />
                    <button className="btn primary" type="submit">Add module</button>
                  </form>
                )}
              </div>

              <div className="card builder-card">
                <span className="eyebrow">Grade weighting</span>
                <p className="dash-sub">
                  The combined grade is assignments + quizzes + the exam. Only the exam is
                  compulsory: it gets whatever the other two leave. Set both to 0 and the exam
                  counts for 100%. A student who misses an assignment or quiz scores 0 for it.
                  See the Grading tab for the combined table.
                </p>
                {isCoordinator ? (
                  <form onSubmit={saveCaWeight} style={{ marginTop: 4, display: "flex", flexDirection: "column", gap: 8 }}>
                    <WeightFields
                      quiz={quizWeightInput}
                      assignment={assignWeightInput}
                      onChange={(w) => {
                        setQuizWeightInput(w.quiz);
                        setAssignWeightInput(w.assignment);
                      }}
                    />
                    <div>
                      <button className="btn primary" type="submit" disabled={savingWeight}>
                        {savingWeight ? "Saving…" : "Save weights"}
                      </button>
                    </div>
                  </form>
                ) : (
                  <p className="dash-sub">
                    Assignments {Number(activeCourse.assignment_weight_percent || 0)}%, quizzes{" "}
                    {Number(activeCourse.ca_weight_percent) - Number(activeCourse.assignment_weight_percent || 0)}%, exam{" "}
                    {100 - Number(activeCourse.ca_weight_percent)}%. Only the coordinator can change this.
                  </p>
                )}
              </div>

              <div className="card builder-card">
                <span className="eyebrow">Credit units</span>
                <p className="dash-sub">
                  Used to weight this course in every student's CGPA — a 3-unit course counts three
                  times as much as a 1-unit course. Defaults to 3 until set.
                </p>
                {isCoordinator ? (
                  <form onSubmit={saveCreditUnits} className="row" style={{ marginTop: 4 }}>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={creditUnitsInput}
                      onChange={(e) => setCreditUnitsInput(e.target.value)}
                      style={{ width: 100 }}
                    />
                    <button className="btn primary" type="submit" disabled={savingCreditUnits}>
                      {savingCreditUnits ? "Saving…" : "Save"}
                    </button>
                  </form>
                ) : (
                  <p className="dash-sub">Credit units: {activeCourse.credit_units}. Only the coordinator can change this.</p>
                )}
              </div>

              <div className="card builder-card">
                <span className="eyebrow">Default Bloom's taxonomy mix (optional)</span>
                <p className="dash-sub">
                  Pre-fills the AI question generator for this course's exams. It is only a starting point:
                  whoever builds an exam sets the mix for that exam, so a quiz and a final can differ.
                </p>
                {isCoordinator ? (
                  <>
                    <BloomMixEditor mix={bloomInput} onChange={setBloomInput} mcqCount={0} />
                    <div className="row" style={{ marginTop: 8 }}>
                      <button className="btn primary" type="button" disabled={savingBloom} onClick={() => saveBloomDefault(false)}>
                        {savingBloom ? "Saving…" : "Save default mix"}
                      </button>
                      {bloomIsSet && <button className="btn" type="button" disabled={savingBloom} onClick={() => saveBloomDefault(true)}>Clear default</button>}
                    </div>
                  </>
                ) : (
                  <p className="dash-sub">{bloomIsSet ? "This course has a default mix." : "No default mix is set."} Only the coordinator can change this.</p>
                )}
              </div>

              <div className="card builder-card">
                <span className="eyebrow">Course registration</span>
                <p className="dash-sub">
                  Being on the roster below makes a student eligible — they still have to register
                  themselves in the student portal before they can attend lectures or write CA/exams.
                  {isCoordinator ? " Optionally set a cutoff date; leave blank for no deadline." : " Only the coordinator can change this."}
                </p>
                {isCoordinator ? (
                  <form onSubmit={saveRegDeadline} className="row" style={{ marginTop: 4 }}>
                    <input
                      type="date"
                      value={regDeadlineInput}
                      onChange={(e) => setRegDeadlineInput(e.target.value)}
                    />
                    <button className="btn primary" type="submit" disabled={savingRegDeadline}>
                      {savingRegDeadline ? "Saving…" : "Save"}
                    </button>
                    {regDeadlineInput && (
                      <button type="button" className="btn" onClick={() => setRegDeadlineInput("")}>Clear</button>
                    )}
                  </form>
                ) : (
                  <p className="dash-sub">
                    {activeCourse.registration_deadline
                      ? `Registration closes ${new Date(activeCourse.registration_deadline).toLocaleDateString()}.`
                      : "No registration deadline set."}
                  </p>
                )}
              </div>

              {canCreateContent && (
              <div className="card builder-card">
                <span className="eyebrow">Course roster</span>
                <p className="dash-sub">
                  One roster per course — every CA and the main exam under {activeCourse.code} share
                  this same list automatically.
                  {isCoordinator
                    ? " Upload a CSV or Excel (.xlsx) file with columns matric_number, full_name, email, extra_minutes. Moved to another class? Archive them — Delete is only for someone who never sat anything here."
                    : " Read-only here — only the coordinator can upload or change it."}
                </p>
                {isCoordinator && (
                  <form onSubmit={importRoster} className="row" style={{ marginTop: 4, marginBottom: 12 }}>
                    <TemplateButton template="roster" />
                    <input
                      type="file"
                      accept=".csv,.xlsx,.xls"
                      onChange={(e) => setRosterFile(e.target.files[0])}
                      style={{ flex: 1 }}
                    />
                    <button className="btn primary" type="submit" disabled={importingRoster || !rosterFile}>
                      {importingRoster ? "Importing…" : "Upload roster"}
                    </button>
                  </form>
                )}

                {roster.length > 0 && (
                  <p className="dash-sub" style={{ marginTop: 0 }}>
                    {roster.filter((r) => r.registered_at && !r.archived_at).length} of {roster.filter((r) => !r.archived_at).length} registered
                    {roster.filter((r) => r.drop_requested_at && !r.archived_at).length > 0 &&
                      ` · ${roster.filter((r) => r.drop_requested_at && !r.archived_at).length} pending drop request${roster.filter((r) => r.drop_requested_at && !r.archived_at).length === 1 ? "" : "s"}`}
                  </p>
                )}

                {/* Search + archived-view toggle (see DECISIONS.md "Course
                    roster: bulk actions + search + hide archived by
                    default") — typing a name, a matric number, or a bare
                    year (e.g. "2024") all just work, since a year is
                    literal text inside this institution's matric numbers. */}
                <div className="row" style={{ gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
                  <input
                    type="text"
                    placeholder="Search by name, matric number, or year (e.g. 2024)"
                    value={rosterSearch}
                    onChange={(e) => setRosterSearch(e.target.value)}
                    style={{ flex: 1, minWidth: 220, border: "1px solid var(--border)", borderRadius: 7, padding: "8px 10px", fontSize: 13 }}
                  />
                  <button
                    type="button"
                    className={`btn ${showArchivedRoster ? "primary" : ""}`}
                    onClick={() => { setShowArchivedRoster((v) => !v); setSelectedRosterIds(new Set()); }}
                  >
                    {showArchivedRoster ? "Showing archived" : "Show archived"}
                  </button>
                </div>

                {isCoordinator && visibleRoster.length > 0 && (
                  <div className="row" style={{ gap: 8, marginBottom: 8, alignItems: "center" }}>
                    <label className="row" style={{ gap: 6, fontSize: 12.5, cursor: "pointer" }}>
                      <input type="checkbox" checked={allVisibleSelected} onChange={toggleSelectAllVisible} />
                      Select all ({visibleRoster.length})
                    </label>
                    {selectedRosterIds.size > 0 && (
                      <>
                        <span className="dash-sub" style={{ margin: 0 }}>{selectedRosterIds.size} selected</span>
                        {showArchivedRoster ? (
                          <button className="btn" disabled={bulkBusy} onClick={() => bulkArchiveSelected(false)}>
                            {bulkBusy ? "Working…" : "Restore selected"}
                          </button>
                        ) : (
                          <button className="btn" disabled={bulkBusy} onClick={() => bulkArchiveSelected(true)}>
                            {bulkBusy ? "Working…" : "Archive selected"}
                          </button>
                        )}
                        <button className="btn danger" disabled={bulkBusy} onClick={bulkDeleteSelected}>
                          {bulkBusy ? "Working…" : "Delete selected"}
                        </button>
                      </>
                    )}
                  </div>
                )}

                <div className="question-list">
                  {roster.length === 0 && <p className="dash-sub">No students on the roster yet.</p>}
                  {roster.length > 0 && visibleRoster.length === 0 && (
                    <p className="dash-sub">
                      {showArchivedRoster ? "No archived students match." : rosterSearch ? "No students match that search." : "No active students — check \"Show archived\"."}
                    </p>
                  )}
                  {visibleRoster.map((r) => (
                    <div key={r.id} className="question-row exam-list-entry">
                      {isCoordinator && (
                        <input
                          type="checkbox"
                          checked={selectedRosterIds.has(r.id)}
                          onChange={() => toggleRosterSelected(r.id)}
                          style={{ marginTop: 4 }}
                        />
                      )}
                      <div style={{ flex: 1 }}>
                        <p style={{ margin: 0 }}>
                          {r.full_name}
                          {r.archived_at && (
                            <span className="chip-plain draft" style={{ marginLeft: 8 }}>archived</span>
                          )}
                          <span className="chip-plain" style={{ marginLeft: 8 }}>
                            {r.registered_at ? "registered" : "not registered"}
                          </span>
                          {r.drop_requested_at && (
                            <span className="chip-plain draft" style={{ marginLeft: 8 }}>drop requested</span>
                          )}
                        </p>
                        <span className="dash-sub" style={{ marginBottom: 0 }}>
                          {r.matric_number}{r.email ? ` · ${r.email}` : ""}
                          {r.extra_minutes ? ` · +${r.extra_minutes} min accommodation` : ""}
                        </span>
                        {editRoster?.id === r.id && (
                          <div className="new-exam-form" style={{ marginTop: 6 }}>
                            <input value={editRoster.fullName} onChange={(e) => setEditRoster((x) => ({ ...x, fullName: e.target.value }))} placeholder="Full name" />
                            <input type="email" value={editRoster.email} onChange={(e) => setEditRoster((x) => ({ ...x, email: e.target.value }))} placeholder="Email address" />
                            <button className="btn primary" type="button" onClick={saveRosterContact}>Save</button>
                            <button className="btn" type="button" onClick={() => setEditRoster(null)}>Cancel</button>
                          </div>
                        )}
                      </div>
                      {isCoordinator && (
                        <div className="exam-list-item-menu" ref={rosterMenuOpenId === r.id ? rosterMenuRef : null}>
                          <button
                            type="button"
                            className="kebab-btn"
                            onClick={(e) => { e.stopPropagation(); setRosterMenuOpenId(rosterMenuOpenId === r.id ? null : r.id); }}
                          >
                            ⋮
                          </button>
                          {rosterMenuOpenId === r.id && (
                            <div className="kebab-menu">
                              {r.drop_requested_at && (
                                <>
                                  <button type="button" onClick={() => { resolveDropRequest(r, true); setRosterMenuOpenId(null); }}>
                                    Approve drop
                                  </button>
                                  <button type="button" onClick={() => { resolveDropRequest(r, false); setRosterMenuOpenId(null); }}>
                                    Reject drop
                                  </button>
                                </>
                              )}
                              <button type="button" onClick={() => { setEditRoster({ id: r.id, fullName: r.full_name, email: r.email || "" }); setRosterMenuOpenId(null); }}>
                                Edit name / email
                              </button>
                              <button type="button" onClick={() => { toggleRosterArchived(r); setRosterMenuOpenId(null); }}>
                                {r.archived_at ? "Restore" : "Archive"}
                              </button>
                              <button type="button" className="danger" onClick={() => { removeRosterEntry(r); setRosterMenuOpenId(null); }}>
                                Delete
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
