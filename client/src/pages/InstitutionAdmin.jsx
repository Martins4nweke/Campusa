import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import { staffApi, getStoredStaff, clearSession } from "../lib/staffApi.js";
import PaymentsPanel from "../components/PaymentsPanel.jsx";
import AcademicPeriods from "../components/AcademicPeriods.jsx";
import PlanPanel from "../components/PlanPanel.jsx";
import CollapsibleSection from "../components/CollapsibleSection.jsx";
import OfficeTabs, { useOfficeTab } from "../components/OfficeTabs.jsx";
import ClassListUpload from "../components/ClassListUpload.jsx";
import SemesterDates from "../components/SemesterDates.jsx"; // lecture delivery part 2 (2026-11-16)
import { InstitutionLookCard } from "../components/LookAndFeel.jsx"; // look and feel A/B/C (2026-11-23)
import "./StaffDashboard.css";
import "./ExamBuilder.css";

// Institution Coordinator admin screen (see PLATFORM_BLUEPRINT.md
// §1/§2, Phase 1 + Phase 4) — closes the gap left in Phase 1, where
// these actions only existed as API routes. Anyone can open this page;
// every call here is server-gated to isInstitutionCoordinator, so a
// non-coordinator just sees 403s (shown as plain errors below, same as
// Registrar.jsx's forbidden-state pattern would, kept simple here since
// an institution coordinator is rare and usually knows who they are).
export default function InstitutionAdmin() {
  const navigate = useNavigate();
  const staff = getStoredStaff();

  const [faculties, setFaculties] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [uploadDept, setUploadDept] = useState(""); // class list upload: which department (2026-11-05)
  const [sessions, setSessions] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const [newFaculty, setNewFaculty] = useState({ name: "", shortCode: "" });
  const [newDept, setNewDept] = useState({ facultyId: "", name: "", shortCode: "" });
  const [newSession, setNewSession] = useState({ name: "", currentTerm: "" });
  const [settings, setSettings] = useState({
    termSystem: "semester",
    maxCreditLoadPerTerm: "",
    maxCreditLoadPerSession: "",
    carryoverCgpaPolicy: "average_all",
    admissionOfferValidityDays: 21,
    admissionFeeAmount: "",
    admissionFeeCurrency: "NGN",
    admissionBankName: "",
    admissionBankAccountName: "",
    admissionBankAccountNumber: "",
    // Simpler admission (2026-10-21): who must approve, both optional.
    admissionOffersNeedRegistrar: true,
    admissionNeedsHodApproval: false,
    // Transcript-family fees (see varsitor-pending-corrections.md
    // Sections B/G/H) — Student transcript stays one flat fee, Official
    // transcript splits National vs. 4 International regions, Academic
    // verification is one flat university-wide fee. All three reuse the
    // admission bank details above rather than duplicating them.
    studentTranscriptFeeAmount: "",
    officialTranscriptFeeNational: "",
    officialTranscriptFeeAfrica: "",
    officialTranscriptFeeAmerica: "",
    officialTranscriptFeeEurope: "",
    officialTranscriptFeeAsia: "",
    academicVerificationFeeAmount: "",
  });
  const [deptAssign, setDeptAssign] = useState({ staffId: "", departmentId: "" });
  const [roleAssign, setRoleAssign] = useState({ staffId: "", isVc: false, isRegistrar: false, isAccounts: false, isInstitutionCoordinator: false });
  const [matricPattern, setMatricPattern] = useState(null);
  const [matricSample, setMatricSample] = useState({ sample: "", departmentShortCode: "" });
  const [assets, setAssets] = useState({ letterhead: null, vc: null, registrar: null, accounts: null, stamp: null, logo: null });
  const [assetUploading, setAssetUploading] = useState({});

  // Student registration-fee exemption (see DECISIONS.md "Semester
  // registration: separate from course registration, gated by payment
  // or exemption") — search-first (matric number or name), same "no
  // raw-UUID text box" reasoning as the Exams & Records course picker.
  const [studentQuery, setStudentQuery] = useState("");
  const [studentResults, setStudentResults] = useState([]);
  const [studentSearching, setStudentSearching] = useState(false);
  // "Find a student" (2026-09-29): browse (blank search lists everyone,
  // newest first), filter by department/level, page with Load more, and
  // manage one student at a time in an expanded row.
  const [studentFilters, setStudentFilters] = useState({ departmentId: "", level: "" });
  const [studentTotal, setStudentTotal] = useState(0);
  const [studentOffset, setStudentOffset] = useState(0);
  const [openStudentId, setOpenStudentId] = useState(null);
  const [emailDraft, setEmailDraft] = useState({}); // student id -> email being typed

  // Grading scale + degree classification (Phase 6 — see DECISIONS.md
  // "Phase 6 — grading scale"). Edited as a whole small list at a time;
  // savingBands/savingClassifications separately since either card can
  // be mid-save independent of the other.
  const [gradeBands, setGradeBands] = useState([]);
  const [savingBands, setSavingBands] = useState(false);
  const [classifications, setClassifications] = useState([]);
  const [savingClassifications, setSavingClassifications] = useState(false);

  // Exams and Records office (see DECISIONS.md "Exams and Records
  // office") — head + members, distinct from the plain VC/Registrar/
  // Accounts role flags above. examsRecordsOffice is null until a head
  // or member has ever been assigned (the office is created lazily).
  const [examsRecordsOffice, setExamsRecordsOffice] = useState(null);
  const [examsRecordsMembers, setExamsRecordsMembers] = useState([]);

  // Head of Accounts (see DECISIONS.md "Head of Accounts") — a
  // distinguishing title within the plain is_accounts flag, not a
  // separate office like Exams & Records above (Accounts membership is
  // already the is_accounts checkbox further down this page).
  const [accountsHeadId, setAccountsHeadId] = useState(null);
  const [accountsMembers, setAccountsMembers] = useState([]);

  // Graduation requirements (see PLATFORM_BLUEPRINT.md §6/§9 Phase 6) —
  // an institution-wide default plus optional per-programme overrides,
  // same delete-and-reinsert-the-whole-set shape as gradeBands/
  // classifications above for the override list.
  const [programmes, setProgrammes] = useState([]);
  const [gradRequirements, setGradRequirements] = useState({ minCgpa: "", minCreditUnits: "" });
  const [savingGradRequirements, setSavingGradRequirements] = useState(false);
  const [gradOverrides, setGradOverrides] = useState([]);
  const [savingGradOverrides, setSavingGradOverrides] = useState(false);

  // School-fee schedule — second, separate payment from the flat
  // acceptance fee, varying by department + level (see DECISIONS.md
  // "School fees: second payment stage"). Same delete-and-reinsert-the-
  // whole-set shape as gradOverrides above.
  const [schoolFees, setSchoolFees] = useState([]);
  const [savingSchoolFees, setSavingSchoolFees] = useState(false);

  // Audit log (Phase 7, see DECISIONS.md "Phase 7: audit log") —
  // filters are all optional; an empty search just shows the most
  // recent entries institution-wide.
  // Tabs (2026-10-21): one group of settings at a time.
  const [tab, setTab] = useOfficeTab("institution-admin", ["structure", "people", "rules", "fees", "branding", "records"], "structure");
  const [auditFilters, setAuditFilters] = useState({ matricNumber: "", actorRole: "", action: "", entityType: "" });
  const [auditEntries, setAuditEntries] = useState([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditOffset, setAuditOffset] = useState(0);
  const [auditLoading, setAuditLoading] = useState(false);
  const AUDIT_PAGE_SIZE = 50;

  function flash(msg) {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  }

  function loadAll() {
    staffApi.listFaculties().then(({ faculties }) => setFaculties(faculties)).catch((err) => setError(err.message));
    staffApi.listDepartments().then(({ departments }) => setDepartments(departments)).catch((err) => setError(err.message));
    staffApi.listAcademicSessions().then(({ sessions }) => setSessions(sessions)).catch((err) => setError(err.message));
    staffApi.listInstitutionStaff().then(({ staff }) => setStaffList(staff)).catch((err) => setError(err.message));
    staffApi.getMatricPattern().then(({ pattern }) => setMatricPattern(pattern)).catch((err) => setError(err.message));
    staffApi.getInstitutionAssets().then(({ assets }) => setAssets(assets)).catch((err) => setError(err.message));
    // See DECISIONS.md "Institution settings not loading on refresh" —
    // this was the missing piece; the save side always worked.
    staffApi
      .getInstitutionSettings()
      .then(({ settings: saved }) =>
        setSettings({
          termSystem: saved.termSystem || "semester",
          maxCreditLoadPerTerm: saved.maxCreditLoadPerTerm ?? "",
          maxCreditLoadPerSession: saved.maxCreditLoadPerSession ?? "",
          carryoverCgpaPolicy: saved.carryoverCgpaPolicy || "average_all",
          admissionOfferValidityDays: saved.admissionOfferValidityDays ?? 21,
          admissionFeeAmount: saved.admissionFeeAmount ?? "",
          admissionFeeCurrency: saved.admissionFeeCurrency || "NGN",
          admissionBankName: saved.admissionBankName || "",
          admissionBankAccountName: saved.admissionBankAccountName || "",
          admissionBankAccountNumber: saved.admissionBankAccountNumber || "",
          admissionOffersNeedRegistrar: saved.admissionOffersNeedRegistrar !== false,
          admissionNeedsHodApproval: saved.admissionNeedsHodApproval === true,
          studentTranscriptFeeAmount: saved.studentTranscriptFeeAmount ?? "",
          officialTranscriptFeeNational: saved.officialTranscriptFeeNational ?? "",
          officialTranscriptFeeAfrica: saved.officialTranscriptFeeAfrica ?? "",
          officialTranscriptFeeAmerica: saved.officialTranscriptFeeAmerica ?? "",
          officialTranscriptFeeEurope: saved.officialTranscriptFeeEurope ?? "",
          officialTranscriptFeeAsia: saved.officialTranscriptFeeAsia ?? "",
          academicVerificationFeeAmount: saved.academicVerificationFeeAmount ?? "",
        })
      )
      .catch((err) => setError(err.message));
    staffApi
      .getGradeBands()
      .then(({ bands }) => setGradeBands(bands.length ? bands : [{ letterGrade: "", minScore: "", maxScore: "", gradePoint: "" }]))
      .catch((err) => setError(err.message));
    staffApi
      .getClassifications()
      .then(({ classifications: saved }) =>
        setClassifications(saved.length ? saved : [{ label: "", minCgpa: "", maxCgpa: "" }])
      )
      .catch((err) => setError(err.message));
    staffApi
      .getSchoolFees()
      .then(({ fees }) => setSchoolFees(fees.length ? fees : [{ departmentId: "", level: 100, amount: "" }]))
      .catch((err) => setError(err.message));
    staffApi
      .getExamsRecordsOffice()
      .then(({ office, members }) => {
        setExamsRecordsOffice(office);
        setExamsRecordsMembers(members);
      })
      .catch((err) => setError(err.message));
    staffApi
      .getAccountsOffice()
      .then(({ headStaffId, members }) => {
        setAccountsHeadId(headStaffId);
        setAccountsMembers(members);
      })
      .catch((err) => setError(err.message));
    staffApi.getAcademicStructure().then(({ programmes }) => setProgrammes(programmes)).catch((err) => setError(err.message));
    staffApi
      .getGraduationRequirements()
      .then(({ default: def, programmeOverrides }) => {
        setGradRequirements({ minCgpa: def.minCgpa ?? "", minCreditUnits: def.minCreditUnits ?? "" });
        setGradOverrides(
          programmeOverrides.length
            ? programmeOverrides.map((o) => ({ ...o, minCgpa: o.minCgpa ?? "", minCreditUnits: o.minCreditUnits ?? "" }))
            : [{ programmeId: "", minCgpa: "", minCreditUnits: "" }]
        );
      })
      .catch((err) => setError(err.message));
  }

  useEffect(() => {
    if (!staff) {
      navigate("/staff/login");
      return;
    }
    loadAll();
    loadStudents(0);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function createFaculty(e) {
    e.preventDefault();
    setError(null);
    try {
      await staffApi.createFaculty(newFaculty.name, newFaculty.shortCode);
      setNewFaculty({ name: "", shortCode: "" });
      flash("Faculty created.");
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function createDepartment(e) {
    e.preventDefault();
    setError(null);
    try {
      await staffApi.createDepartment(newDept.facultyId, newDept.name, newDept.shortCode);
      setNewDept({ facultyId: "", name: "", shortCode: "" });
      flash("Department created.");
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function createSession(e) {
    e.preventDefault();
    setError(null);
    try {
      await staffApi.createAcademicSession(newSession.name, newSession.currentTerm);
      setNewSession({ name: "", currentTerm: "" });
      flash("Academic session created.");
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function setCurrent(id, currentTerm) {
    setError(null);
    try {
      await staffApi.setCurrentSession(id, currentTerm);
      flash("Set as current session.");
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveSettings(e) {
    e.preventDefault();
    setError(null);
    try {
      await staffApi.updateInstitutionSettings({
        termSystem: settings.termSystem,
        maxCreditLoadPerTerm: settings.maxCreditLoadPerTerm ? Number(settings.maxCreditLoadPerTerm) : undefined,
        maxCreditLoadPerSession: settings.maxCreditLoadPerSession ? Number(settings.maxCreditLoadPerSession) : undefined,
        carryoverCgpaPolicy: settings.carryoverCgpaPolicy,
        admissionOfferValidityDays: settings.admissionOfferValidityDays ? Number(settings.admissionOfferValidityDays) : undefined,
        admissionFeeAmount: settings.admissionFeeAmount !== "" ? Number(settings.admissionFeeAmount) : undefined,
        admissionFeeCurrency: settings.admissionFeeCurrency || undefined,
        admissionBankName: settings.admissionBankName || undefined,
        admissionBankAccountName: settings.admissionBankAccountName || undefined,
        admissionBankAccountNumber: settings.admissionBankAccountNumber || undefined,
        admissionOffersNeedRegistrar: settings.admissionOffersNeedRegistrar,
        admissionNeedsHodApproval: settings.admissionNeedsHodApproval,
        studentTranscriptFeeAmount: settings.studentTranscriptFeeAmount !== "" ? Number(settings.studentTranscriptFeeAmount) : undefined,
        officialTranscriptFeeNational: settings.officialTranscriptFeeNational !== "" ? Number(settings.officialTranscriptFeeNational) : undefined,
        officialTranscriptFeeAfrica: settings.officialTranscriptFeeAfrica !== "" ? Number(settings.officialTranscriptFeeAfrica) : undefined,
        officialTranscriptFeeAmerica: settings.officialTranscriptFeeAmerica !== "" ? Number(settings.officialTranscriptFeeAmerica) : undefined,
        officialTranscriptFeeEurope: settings.officialTranscriptFeeEurope !== "" ? Number(settings.officialTranscriptFeeEurope) : undefined,
        officialTranscriptFeeAsia: settings.officialTranscriptFeeAsia !== "" ? Number(settings.officialTranscriptFeeAsia) : undefined,
        academicVerificationFeeAmount: settings.academicVerificationFeeAmount !== "" ? Number(settings.academicVerificationFeeAmount) : undefined,
      });
      flash("Settings saved.");
    } catch (err) {
      setError(err.message);
    }
  }

  async function assignDepartment(e) {
    e.preventDefault();
    setError(null);
    try {
      await staffApi.setStaffDepartment(deptAssign.staffId, deptAssign.departmentId || null);
      flash("Department assigned.");
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function assignRoles(e) {
    e.preventDefault();
    setError(null);
    try {
      await staffApi.setStaffRoles(roleAssign.staffId, {
        isVc: roleAssign.isVc,
        isRegistrar: roleAssign.isRegistrar,
        isAccounts: roleAssign.isAccounts,
        isInstitutionCoordinator: roleAssign.isInstitutionCoordinator,
      });
      flash("Roles updated.");
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  // Students with no department or level can't have their fees found.
  // Shows how many, with a one-click fill from the matric number + session.
  const [missingStanding, setMissingStanding] = useState(0);
  const [fillingStanding, setFillingStanding] = useState(false);
  const [fillStandingMsg, setFillStandingMsg] = useState(null);
  useEffect(() => {
    staffApi.missingStudentStanding().then((r) => setMissingStanding(r.count || 0)).catch(() => {});
  }, []);
  async function fillMissingStanding() {
    setFillingStanding(true);
    setFillStandingMsg(null);
    try {
      const r = await staffApi.fillMissingStudentStanding();
      setMissingStanding(r.count || 0);
      setFillStandingMsg(
        `Updated ${r.updated} student${r.updated === 1 ? "" : "s"}.` +
          (r.stillMissing ? ` ${r.stillMissing} still need a person to set their department or level (use Manage).` : "")
      );
      loadStudents(0);
    } catch (err) {
      setFillStandingMsg(err.message);
    } finally {
      setFillingStanding(false);
    }
  }

  const STUDENT_PAGE_SIZE = 25;

  async function loadStudents(nextOffset = 0) {
    setStudentSearching(true);
    setError(null);
    try {
      const { students, total } = await staffApi.searchStudents(studentQuery.trim(), {
        ...studentFilters,
        limit: STUDENT_PAGE_SIZE,
        offset: nextOffset,
      });
      setStudentResults((prev) => (nextOffset === 0 ? students : [...prev, ...students]));
      setStudentTotal(total ?? students.length);
      setStudentOffset(nextOffset);
      if (nextOffset === 0) setOpenStudentId(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setStudentSearching(false);
    }
  }

  function searchStudents(e) {
    e.preventDefault();
    loadStudents(0);
  }

  async function toggleStudentExemption(s) {
    setError(null);
    try {
      const { student } = await staffApi.setStudentRegistrationExemption(s.id, !s.registration_fee_exempt);
      setStudentResults((prev) => prev.map((x) => (x.id === student.id ? { ...x, registration_fee_exempt: student.registration_fee_exempt } : x)));
      flash(student.registration_fee_exempt ? `${student.full_name} exempted from semester-registration payment.` : `${student.full_name}'s exemption removed.`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveStudentEmail(s) {
    const next = (emailDraft[s.id] ?? s.email ?? "").trim();
    if (!next || next.toLowerCase() === (s.email || "").toLowerCase()) return;
    setError(null);
    try {
      const { student, courseRosterRows } = await staffApi.setStudentEmail(s.id, next);
      setStudentResults((prev) => prev.map((x) => (x.id === student.id ? { ...x, email: student.email } : x)));
      setEmailDraft((prev) => { const n = { ...prev }; delete n[s.id]; return n; });
      flash(`${student.full_name}'s email is now ${student.email} (updated on ${courseRosterRows} course roster row${courseRosterRows === 1 ? "" : "s"}).`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function changeStudentStatus(s, status) {
    if (!status || status === s.status) return;
    setError(null);
    try {
      const { student } = await staffApi.updateStudentStatus(s.id, status);
      setStudentResults((prev) => prev.map((x) => (x.id === student.id ? { ...x, status: student.status } : x)));
      flash(`${student.full_name}'s status set to "${student.status}".`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveStudentStanding(s, fields) {
    setError(null);
    try {
      const { student } = await staffApi.setStudentAcademicStanding(s.id, fields);
      setStudentResults((prev) =>
        prev.map((x) =>
          x.id === student.id
            ? {
                ...x,
                department_id: student.department_id,
                current_level: student.current_level,
                department_name: departments.find((d) => d.id === student.department_id)?.name || x.department_name,
                programme_id: student.programme_id,
                programme_name: programmes.find((p) => p.id === student.programme_id)?.name ?? (student.programme_id ? x.programme_name : null),
              }
            : x
        )
      );
      flash(`${student.full_name}'s academic standing updated.`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function searchAuditLog(e, nextOffset = 0) {
    if (e) e.preventDefault();
    setAuditLoading(true);
    setError(null);
    try {
      const { entries, total } = await staffApi.getAuditLog({ ...auditFilters, limit: AUDIT_PAGE_SIZE, offset: nextOffset });
      setAuditEntries(entries);
      setAuditTotal(total);
      setAuditOffset(nextOffset);
    } catch (err) {
      setError(err.message);
    } finally {
      setAuditLoading(false);
    }
  }

  async function uploadAsset(slot, file) {
    if (!file) return;
    setError(null);
    setAssetUploading((prev) => ({ ...prev, [slot]: true }));
    try {
      const { url, key } = await staffApi.uploadInstitutionAsset(slot, file);
      setAssets((prev) => ({ ...prev, [slot]: { key, url } }));
      flash(`${slot === "letterhead" ? "Letterhead" : slot === "logo" ? "Logo" : `${slot} signature`} uploaded.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setAssetUploading((prev) => ({ ...prev, [slot]: false }));
    }
  }

  async function removeAsset(slot) {
    setError(null);
    try {
      await staffApi.removeInstitutionAsset(slot);
      setAssets((prev) => ({ ...prev, [slot]: null }));
      flash("Removed.");
    } catch (err) {
      setError(err.message);
    }
  }

  async function learnPattern(e) {
    e.preventDefault();
    setError(null);
    try {
      const { pattern } = await staffApi.learnMatricPattern(matricSample.sample, matricSample.departmentShortCode);
      setMatricPattern(pattern);
      flash("Matric-number pattern learned — new admissions will use it.");
    } catch (err) {
      setError(err.message);
    }
  }

  // Grading scale — a small editable list, saved as a whole set (see
  // routes/institutionAdmin.js's grading/bands PUT — delete + reinsert,
  // same shape as everywhere else in this file that edits a list).
  function addBandRow() {
    setGradeBands((prev) => [...prev, { letterGrade: "", minScore: "", maxScore: "", gradePoint: "" }]);
  }
  function updateBandRow(index, field, value) {
    setGradeBands((prev) => prev.map((b, i) => (i === index ? { ...b, [field]: value } : b)));
  }
  function removeBandRow(index) {
    setGradeBands((prev) => prev.filter((_, i) => i !== index));
  }
  async function saveBands(e) {
    e.preventDefault();
    setError(null);
    setSavingBands(true);
    try {
      await staffApi.saveGradeBands(
        gradeBands.map((b) => ({
          letterGrade: b.letterGrade,
          minScore: Number(b.minScore),
          maxScore: Number(b.maxScore),
          gradePoint: Number(b.gradePoint),
        }))
      );
      flash("Grading scale saved — every course's combined score now maps through these bands.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingBands(false);
    }
  }

  // Degree classification thresholds — same one-shot list-save shape.
  function addClassificationRow() {
    setClassifications((prev) => [...prev, { label: "", minCgpa: "", maxCgpa: "" }]);
  }
  function updateClassificationRow(index, field, value) {
    setClassifications((prev) => prev.map((c, i) => (i === index ? { ...c, [field]: value } : c)));
  }
  function removeClassificationRow(index) {
    setClassifications((prev) => prev.filter((_, i) => i !== index));
  }
  async function saveClassificationsList(e) {
    e.preventDefault();
    setError(null);
    setSavingClassifications(true);
    try {
      await staffApi.saveClassifications(
        classifications.map((c) => ({
          label: c.label,
          minCgpa: Number(c.minCgpa),
          maxCgpa: c.maxCgpa === "" || c.maxCgpa === null ? null : Number(c.maxCgpa),
        }))
      );
      flash("Classification thresholds saved.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingClassifications(false);
    }
  }

  // Graduation requirements — institution-wide default (PATCH, same
  // COALESCE-partial-update shape as saveSettings) plus per-programme
  // overrides (PUT the whole list, same one-shot shape as
  // saveClassificationsList — blank programmeId rows are dropped before
  // sending, same as an unfilled trailing row in that list).
  async function saveGradRequirements(e) {
    e.preventDefault();
    setError(null);
    setSavingGradRequirements(true);
    try {
      await staffApi.updateGraduationRequirementsDefault({
        minCgpa: gradRequirements.minCgpa === "" ? undefined : Number(gradRequirements.minCgpa),
        minCreditUnits: gradRequirements.minCreditUnits === "" ? undefined : Number(gradRequirements.minCreditUnits),
      });
      flash("Graduation requirement default saved.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingGradRequirements(false);
    }
  }

  function addGradOverrideRow() {
    setGradOverrides((prev) => [...prev, { programmeId: "", minCgpa: "", minCreditUnits: "" }]);
  }
  function updateGradOverrideRow(index, field, value) {
    setGradOverrides((prev) => prev.map((o, i) => (i === index ? { ...o, [field]: value } : o)));
  }
  function removeGradOverrideRow(index) {
    setGradOverrides((prev) => prev.filter((_, i) => i !== index));
  }
  async function saveGradOverridesList(e) {
    e.preventDefault();
    setError(null);
    setSavingGradOverrides(true);
    try {
      await staffApi.saveGraduationRequirementOverrides(
        gradOverrides
          .filter((o) => o.programmeId)
          .map((o) => ({
            programmeId: o.programmeId,
            minCgpa: o.minCgpa === "" ? null : Number(o.minCgpa),
            minCreditUnits: o.minCreditUnits === "" ? null : Number(o.minCreditUnits),
          }))
      );
      flash("Per-programme graduation requirement overrides saved.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingGradOverrides(false);
    }
  }

  // School-fee schedule — same one-shot list-save shape as the two above.
  function addSchoolFeeRow() {
    setSchoolFees((prev) => [...prev, { departmentId: "", level: 100, amount: "" }]);
  }
  function updateSchoolFeeRow(index, field, value) {
    setSchoolFees((prev) => prev.map((f, i) => (i === index ? { ...f, [field]: value } : f)));
  }
  function removeSchoolFeeRow(index) {
    setSchoolFees((prev) => prev.filter((_, i) => i !== index));
  }
  async function saveSchoolFeesList(e) {
    e.preventDefault();
    setError(null);
    setSavingSchoolFees(true);
    try {
      await staffApi.saveSchoolFees(
        schoolFees
          .filter((f) => f.departmentId)
          .map((f) => ({
            departmentId: f.departmentId,
            level: Number(f.level),
            amount: Number(f.amount),
          }))
      );
      flash("School-fee schedule saved — new offer letters will quote these amounts.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingSchoolFees(false);
    }
  }

  // Exams and Records office — set/clear the head, and toggle membership
  // for one staff at a time (see routes/institutionAdmin.js's
  // exams-records routes for why the head is auto-added as a member).
  async function setExamsRecordsHead(headStaffId) {
    setError(null);
    try {
      const { office } = await staffApi.setExamsRecordsHead(headStaffId || null);
      setExamsRecordsOffice(office);
      flash(headStaffId ? "Head assigned." : "Head cleared.");
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function setAccountsHead(headStaffId) {
    setError(null);
    try {
      const { headStaffId: saved } = await staffApi.setAccountsHead(headStaffId || null);
      setAccountsHeadId(saved);
      flash(headStaffId ? "Head of Accounts assigned." : "Head of Accounts cleared.");
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function toggleExamsRecordsMember(staffId, member) {
    setError(null);
    try {
      await staffApi.setExamsRecordsMembership(staffId, member);
      flash(member ? "Added to Exams and Records." : "Removed from Exams and Records.");
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function assignDean(facultyId, deanStaffId) {
    setError(null);
    try {
      await staffApi.updateFaculty(facultyId, { deanStaffId });
      flash("Dean assigned.");
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  // Institution Coordinator override for HOD (see DECISIONS.md
  // "Institution Coordinator override for HOD") — the server route
  // (PATCH /institution-admin/departments/:id) already supported setting
  // or changing headStaffId, same as updateFaculty's deanStaffId
  // above; this was just never wired up on this page. Passing "" clears
  // it (headStaffId: null), used by the "Remove HOD" button below.
  // Admissions department (2026-09-29) — one per institution; its HOD
  // owns every admission setting (see HOD page -> Admissions).
  async function setAdmissionsDepartment(departmentId, isAdmissions) {
    setError(null);
    try {
      await staffApi.updateDepartment(departmentId, { isAdmissions });
      flash(isAdmissions ? "Marked as the admissions department — its HOD now manages admissions." : "No longer the admissions department.");
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function assignHod(departmentId, headStaffId) {
    setError(null);
    try {
      await staffApi.updateDepartment(departmentId, { headStaffId: headStaffId || null });
      flash(headStaffId ? "HOD assigned." : "HOD removed.");
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand />
        <StaffNav />
        <div className="dash-header-right">
          <span className="dash-sub" style={{ marginBottom: 0 }}>{staff?.fullName}</span>
          <button className="btn tiny" onClick={() => { clearSession(); navigate("/staff/login"); }}>Sign out</button>
        </div>
      </header>

      <main style={{ maxWidth: 1000, margin: "0 auto", padding: "20px 22px 40px" }}>
        {error && <p className="dash-error">{error}</p>}
        {notice && <p className="dash-notice">{notice}</p>}

        <PlanPanel />
        <OfficeTabs
          value={tab}
          onChange={setTab}
          tabs={[
            { key: "structure", label: "Structure" },
            { key: "people", label: "People & roles" },
            { key: "rules", label: "Academic rules" },
            { key: "fees", label: "Settings & fees" },
            { key: "branding", label: "Branding" },
            { key: "records", label: "Students & records" },
          ]}
        />

        {tab === "structure" && (
        <div className="card builder-card">
          <span className="eyebrow">Faculties</span>
          {faculties.map((f) => (
            <div key={f.id} className="question-row">
              <p style={{ margin: 0 }}>
                {f.shortCode} — {f.name} · Dean: {f.deanName || "unassigned"}
              </p>
              <select
                value=""
                onChange={(e) => e.target.value && assignDean(f.id, e.target.value)}
              >
                <option value="">Assign dean…</option>
                {staffList.map((ex) => (
                  <option key={ex.id} value={ex.id}>{ex.fullName}</option>
                ))}
              </select>
            </div>
          ))}
          <form onSubmit={createFaculty} className="new-exam-form">
            <input placeholder="Faculty name" required value={newFaculty.name} onChange={(e) => setNewFaculty({ ...newFaculty, name: e.target.value })} />
            <input placeholder="Short code (e.g. HSC)" required value={newFaculty.shortCode} onChange={(e) => setNewFaculty({ ...newFaculty, shortCode: e.target.value })} />
            <button className="btn primary" type="submit" style={{ width: "100%", justifyContent: "center" }}>+ New faculty</button>
          </form>
        </div>
        )}

        {tab === "structure" && (
        <div className="card builder-card">
          <span className="eyebrow">Departments</span>
          <p className="dash-sub">
            HOD is normally self-serve (any course coordinator in a department can appoint its first HOD, and the
            current HOD hands off to a colleague themselves) — the picker below is the Institution Coordinator override
            for the rest: setting the very first HOD without waiting on a course coordinator, or stepping in if a
            handoff is stuck (e.g. the current HOD is unreachable). Mark one department (e.g. "Admissions Office") as the
            admissions department: its HOD sets up applications for intending students and runs the entrance test.
          </p>
          {departments.map((d) => (
            <div key={d.id} className="question-row">
              <p style={{ margin: 0 }}>
                {d.shortCode} — {d.name} · HOD: {d.headName || "unassigned"}
                {d.isAdmissions && <span className="chip-plain" style={{ marginLeft: 8 }}>Admissions department</span>}
              </p>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button
                  className={`btn tiny${d.isAdmissions ? " primary" : ""}`}
                  type="button"
                  title="The admissions department's HOD sets up applications, runs the entrance test and owns every admission setting."
                  onClick={() => setAdmissionsDepartment(d.id, !d.isAdmissions)}
                >
                  {d.isAdmissions ? "Admissions dept ✓" : "Make admissions dept"}
                </button>
                <select
                  value=""
                  onChange={(e) => e.target.value && assignHod(d.id, e.target.value)}
                >
                  <option value="">{d.headName ? "Change HOD…" : "Assign HOD…"}</option>
                  {staffList.map((ex) => (
                    <option key={ex.id} value={ex.id}>{ex.fullName}</option>
                  ))}
                </select>
                {d.headName && (
                  <button className="btn tiny" type="button" onClick={() => assignHod(d.id, "")}>Remove HOD</button>
                )}
              </div>
            </div>
          ))}
          <form onSubmit={createDepartment} className="new-exam-form">
            <select required value={newDept.facultyId} onChange={(e) => setNewDept({ ...newDept, facultyId: e.target.value })}>
              <option value="">Faculty…</option>
              {faculties.map((f) => (
                <option key={f.id} value={f.id}>{f.shortCode} — {f.name}</option>
              ))}
            </select>
            <input placeholder="Department name" required value={newDept.name} onChange={(e) => setNewDept({ ...newDept, name: e.target.value })} />
            <input placeholder="Short code (e.g. MED)" required value={newDept.shortCode} onChange={(e) => setNewDept({ ...newDept, shortCode: e.target.value })} />
            <button className="btn primary" type="submit" style={{ width: "100%", justifyContent: "center" }}>+ New department</button>
          </form>
        </div>
        )}

        {tab === "structure" && (
        <div className="card builder-card">
          <span className="eyebrow">Academic sessions</span>
          {sessions.map((s) => (
            <div key={s.id} className="question-row">
              <p style={{ margin: 0 }}>{s.name} {s.isCurrent && "· current"} {s.currentTerm && `(${s.currentTerm})`}</p>
              {!s.isCurrent && <button className="btn tiny" onClick={() => setCurrent(s.id, s.currentTerm)}>Set as current</button>}
            </div>
          ))}
          <form onSubmit={createSession} className="new-exam-form">
            <input placeholder='Session name (e.g. "2025/2026")' required value={newSession.name} onChange={(e) => setNewSession({ ...newSession, name: e.target.value })} />
            <input placeholder="Current term (optional, e.g. First)" value={newSession.currentTerm} onChange={(e) => setNewSession({ ...newSession, currentTerm: e.target.value })} />
            <button className="btn primary" type="submit" style={{ width: "100%", justifyContent: "center" }}>+ New session</button>
          </form>
        </div>
        )}

        {tab === "structure" && <AcademicPeriods sessions={sessions} onMessage={flash} onError={setError} />}
        {tab === "structure" && sessions.length > 0 && <SemesterDates scope="institution" />}

        {tab === "fees" && (
        <div className="card builder-card">
          <span className="eyebrow">Institution settings</span>
          <form onSubmit={saveSettings} className="new-exam-form">
            <select value={settings.termSystem} onChange={(e) => setSettings({ ...settings, termSystem: e.target.value })}>
              <option value="semester">Semester</option>
              <option value="trimester">Trimester</option>
              <option value="quarter">Quarter</option>
            </select>
            <input placeholder="Max credit load per term" type="number" value={settings.maxCreditLoadPerTerm} onChange={(e) => setSettings({ ...settings, maxCreditLoadPerTerm: e.target.value })} />
            <input placeholder="Max credit load per session" type="number" value={settings.maxCreditLoadPerSession} onChange={(e) => setSettings({ ...settings, maxCreditLoadPerSession: e.target.value })} />
            <label className="dash-sub" style={{ display: "block", marginTop: 6 }}>
              Carry-over CGPA policy — when a student retakes a failed course in a later session, which attempt(s) count?
            </label>
            <select value={settings.carryoverCgpaPolicy} onChange={(e) => setSettings({ ...settings, carryoverCgpaPolicy: e.target.value })}>
              <option value="average_all">Average all attempts (most Nigerian universities — UNILAG/UNN/OAU-style)</option>
              <option value="best_replaces">Best grade replaces earlier attempts</option>
            </select>
            <label className="dash-sub" style={{ display: "block", marginTop: 6 }}>
              Admission offer link validity — how many days a candidate has to accept before their offer link expires
            </label>
            <input
              placeholder="Admission offer validity (days)"
              type="number"
              min="1"
              max="180"
              value={settings.admissionOfferValidityDays}
              onChange={(e) => setSettings({ ...settings, admissionOfferValidityDays: e.target.value })}
            />
            <label className="dash-sub" style={{ display: "block", marginTop: 6 }}>
              Acceptance fee &amp; bank details — paid after accepting an offer, before the school fees. Printed on every offer letter and shown in the applicant portal. Leave blank to keep the generic "confirmed by the Accounts office" wording.
            </label>
            <div className="question-row" style={{ gap: 8 }}>
              <input
                placeholder="Acceptance fee (e.g. 45000)"
                type="number"
                min="0"
                step="0.01"
                style={{ flex: 2 }}
                value={settings.admissionFeeAmount}
                onChange={(e) => setSettings({ ...settings, admissionFeeAmount: e.target.value })}
              />
              <input
                placeholder="Currency"
                style={{ flex: 1 }}
                value={settings.admissionFeeCurrency}
                onChange={(e) => setSettings({ ...settings, admissionFeeCurrency: e.target.value })}
              />
            </div>
            <input
              placeholder="Bank name"
              value={settings.admissionBankName}
              onChange={(e) => setSettings({ ...settings, admissionBankName: e.target.value })}
            />
            <input
              placeholder="Account name"
              value={settings.admissionBankAccountName}
              onChange={(e) => setSettings({ ...settings, admissionBankAccountName: e.target.value })}
            />
            <input
              placeholder="Account number"
              value={settings.admissionBankAccountNumber}
              onChange={(e) => setSettings({ ...settings, admissionBankAccountNumber: e.target.value })}
            />

            <label className="dash-sub" style={{ display: "block", marginTop: 16 }}>
              Who approves admission (both optional)
            </label>
            <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 14 }}>
              <input
                type="checkbox"
                checked={settings.admissionOffersNeedRegistrar}
                onChange={(e) => setSettings({ ...settings, admissionOffersNeedRegistrar: e.target.checked })}
              />
              <span>
                Offers need the Registrar's approval. On: when the Admissions office approves applicants, the Registrar presses "Approve — send offers".
                Off: the Admissions office's approval sends the offers at once. (When the Registrar or VC ticks applicants themselves, offers always go at once.)
              </span>
            </label>
            <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 14 }}>
              <input
                type="checkbox"
                checked={settings.admissionNeedsHodApproval}
                onChange={(e) => setSettings({ ...settings, admissionNeedsHodApproval: e.target.checked })}
              />
              <span>
                Department HOD approves each new student. Off (usual): the matric number is issued as soon as Accounts confirms both fees.
                On: after both fees, the candidate goes to their department's HOD, who issues the matric number.
              </span>
            </label>

            <label className="dash-sub" style={{ display: "block", marginTop: 16 }}>
              Transcript &amp; verification fees — reuses the bank details above; only the amounts differ per service.
              Leave any blank to keep it unset (the student-facing request form shows "not set" until you fill it in).
            </label>
            {/* Every fee box carries a visible label (2026-09-29): with only
                placeholders, a filled-in box lost its name — e.g. the Africa
                and Europe boxes read as a bare "500000" with no indication of
                which region they were for. */}
            <div className="fee-grid">
              {[
                ["studentTranscriptFeeAmount", "Student transcript (flat, self-download)"],
                ["officialTranscriptFeeNational", "Official transcript — National"],
                ["officialTranscriptFeeAfrica", "Official transcript — International: Africa"],
                ["officialTranscriptFeeEurope", "Official transcript — International: Europe"],
                ["officialTranscriptFeeAmerica", "Official transcript — International: America"],
                ["officialTranscriptFeeAsia", "Official transcript — International: Asia"],
                ["academicVerificationFeeAmount", "Verification of Academic Records (flat, university-wide)"],
              ].map(([key, label]) => (
                <label key={key} className="fee-field">
                  <span>{label}</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Not set"
                    value={settings[key]}
                    onChange={(e) => setSettings({ ...settings, [key]: e.target.value })}
                  />
                </label>
              ))}
            </div>

            <button className="btn primary" type="submit" style={{ width: "100%", justifyContent: "center", marginTop: 10 }}>Save settings</button>
          </form>
        </div>
        )}

        {tab === "branding" && <InstitutionLookCard />}
        {tab === "branding" && (
        <div className="card builder-card">
          <span className="eyebrow">Institution branding — letterhead + signatures</span>
          <p className="dash-sub">
            Used to stamp generated documents (the admission offer letter, and now the official transcript PDF).
            PNG or JPEG only. One image per slot; uploading again replaces it.
          </p>
          {[
            { slot: "logo", label: "University logo (shown small, across every page)" },
            { slot: "letterhead", label: "Institution letterhead" },
            { slot: "vc", label: "VC signature" },
            { slot: "registrar", label: "Registrar signature" },
            { slot: "accounts", label: "Accounts officer signature" },
            { slot: "stamp", label: "Official stamp (watermarks every transcript page)" },
          ].map(({ slot, label }) => (
            <div key={slot} className="question-row" style={{ alignItems: "center", gap: 12 }}>
              {assets[slot]?.url ? (
                <img src={assets[slot].url} alt={label} style={{ height: 40, maxWidth: 160, objectFit: "contain", background: "#fff", border: "1px solid var(--border)", borderRadius: 4 }} />
              ) : (
                <span className="dash-sub" style={{ width: 160 }}>Not uploaded</span>
              )}
              <span style={{ flex: 1 }}>{label}</span>
              <input
                type="file"
                accept="image/png,image/jpeg"
                style={{ maxWidth: 200 }}
                disabled={assetUploading[slot]}
                onChange={(e) => uploadAsset(slot, e.target.files[0])}
              />
              {assets[slot] && (
                <button className="btn tiny" onClick={() => removeAsset(slot)}>Remove</button>
              )}
            </div>
          ))}
        </div>
        )}

        {tab === "fees" && (
        <div className="card builder-card">
          <span className="eyebrow">Matric-number pattern (Phase 5 admission)</span>
          {matricPattern ? (
            <p className="dash-sub">
              Learned: {matricPattern.prefix}{matricPattern.delimiter}DEPT{matricPattern.delimiter}
              {"Y".repeat(matricPattern.yearDigits)}{matricPattern.delimiter}{"N".repeat(matricPattern.seqDigits)}
              — every HOD admission approval uses this shape.
            </p>
          ) : (
            <p className="dash-sub">Not learned yet — HOD admission approval is blocked until this is set.</p>
          )}
          <form onSubmit={learnPattern} className="new-exam-form">
            <input
              placeholder="Sample matric number (e.g. DUFUHS/MED/21/001)"
              required
              value={matricSample.sample}
              onChange={(e) => setMatricSample({ ...matricSample, sample: e.target.value })}
            />
            <select
              required
              value={matricSample.departmentShortCode}
              onChange={(e) => setMatricSample({ ...matricSample, departmentShortCode: e.target.value })}
            >
              <option value="">Which department is that sample from?…</option>
              {departments.map((d) => (
                <option key={d.id} value={d.shortCode}>{d.shortCode} — {d.name}</option>
              ))}
            </select>
            <button className="btn primary" type="submit" style={{ width: "100%", justifyContent: "center" }}>Learn pattern</button>
          </form>
        </div>
        )}

        {tab === "rules" && (
        <div className="card builder-card">
          <span className="eyebrow">Grading scale</span>
          <p className="dash-sub">
            Maps a course's combined score (CA + main, see Courses page) to a letter grade and grade point. These bands
            are yours to set — they aren't fixed by the platform. Grade points feed the CGPA (a fixed credit-weighted
            average across every HOD-approved-or-later course), so keep bands non-overlapping and covering 0–100.
          </p>
          <form onSubmit={saveBands} className="new-exam-form" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
            {gradeBands.map((band, i) => (
              <div key={i} className="question-row" style={{ gap: 6 }}>
                <input
                  placeholder="Letter (e.g. A)"
                  required
                  style={{ maxWidth: 90 }}
                  value={band.letterGrade}
                  onChange={(e) => updateBandRow(i, "letterGrade", e.target.value)}
                />
                <input
                  placeholder="Min score"
                  type="number"
                  required
                  style={{ maxWidth: 110 }}
                  value={band.minScore}
                  onChange={(e) => updateBandRow(i, "minScore", e.target.value)}
                />
                <input
                  placeholder="Max score"
                  type="number"
                  required
                  style={{ maxWidth: 110 }}
                  value={band.maxScore}
                  onChange={(e) => updateBandRow(i, "maxScore", e.target.value)}
                />
                <input
                  placeholder="Grade point"
                  type="number"
                  step="0.1"
                  required
                  style={{ maxWidth: 110 }}
                  value={band.gradePoint}
                  onChange={(e) => updateBandRow(i, "gradePoint", e.target.value)}
                />
                <button className="btn tiny" type="button" onClick={() => removeBandRow(i)}>Remove</button>
              </div>
            ))}
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn tiny" type="button" onClick={addBandRow}>+ Add band</button>
              <button className="btn primary" type="submit" disabled={savingBands} style={{ flex: 1, justifyContent: "center" }}>
                {savingBands ? "Saving…" : "Save grading scale"}
              </button>
            </div>
          </form>
        </div>
        )}

        {tab === "rules" && (
        <div className="card builder-card">
          <span className="eyebrow">Degree classification</span>
          <p className="dash-sub">
            Maps a student's CGPA to a classification label (e.g. First Class, Second Class Upper). Also yours to set.
            Leave the top band's max CGPA blank to mean "and above".
          </p>
          <form onSubmit={saveClassificationsList} className="new-exam-form" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
            {classifications.map((c, i) => (
              <div key={i} className="question-row" style={{ gap: 6 }}>
                <input
                  placeholder="Label (e.g. First Class)"
                  required
                  style={{ flex: 1, minWidth: 160 }}
                  value={c.label}
                  onChange={(e) => updateClassificationRow(i, "label", e.target.value)}
                />
                <input
                  placeholder="Min CGPA"
                  type="number"
                  step="0.01"
                  required
                  style={{ maxWidth: 110 }}
                  value={c.minCgpa}
                  onChange={(e) => updateClassificationRow(i, "minCgpa", e.target.value)}
                />
                <input
                  placeholder="Max CGPA (optional)"
                  type="number"
                  step="0.01"
                  style={{ maxWidth: 140 }}
                  value={c.maxCgpa ?? ""}
                  onChange={(e) => updateClassificationRow(i, "maxCgpa", e.target.value)}
                />
                <button className="btn tiny" type="button" onClick={() => removeClassificationRow(i)}>Remove</button>
              </div>
            ))}
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn tiny" type="button" onClick={addClassificationRow}>+ Add classification</button>
              <button className="btn primary" type="submit" disabled={savingClassifications} style={{ flex: 1, justifyContent: "center" }}>
                {savingClassifications ? "Saving…" : "Save classifications"}
              </button>
            </div>
          </form>
        </div>
        )}

        {tab === "rules" && (
        <div className="card builder-card">
          <span className="eyebrow">Graduation requirements</span>
          <p className="dash-sub">
            The minimum CGPA and credit units a student needs before a Dean can declare them eligible for graduation
            (see Dean dashboard → Graduation candidates). Leave either blank to skip that check. This default applies
            institution-wide; set a per-programme override below only where a programme needs a different threshold.
          </p>
          <form onSubmit={saveGradRequirements} className="new-exam-form">
            <input
              placeholder="Min CGPA (blank = no check)"
              type="number"
              step="0.01"
              value={gradRequirements.minCgpa}
              onChange={(e) => setGradRequirements({ ...gradRequirements, minCgpa: e.target.value })}
            />
            <input
              placeholder="Min credit units (blank = no check)"
              type="number"
              value={gradRequirements.minCreditUnits}
              onChange={(e) => setGradRequirements({ ...gradRequirements, minCreditUnits: e.target.value })}
            />
            <button className="btn primary" type="submit" disabled={savingGradRequirements} style={{ width: "100%", justifyContent: "center" }}>
              {savingGradRequirements ? "Saving…" : "Save default"}
            </button>
          </form>

          <p className="dash-sub" style={{ marginTop: 14, fontWeight: 600 }}>Per-programme overrides</p>
          <form onSubmit={saveGradOverridesList} className="new-exam-form" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
            {gradOverrides.map((o, i) => (
              <div key={i} className="question-row" style={{ gap: 6 }}>
                <select
                  required
                  style={{ flex: 1, minWidth: 160 }}
                  value={o.programmeId}
                  onChange={(e) => updateGradOverrideRow(i, "programmeId", e.target.value)}
                >
                  <option value="">Programme…</option>
                  {programmes.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
                <input
                  placeholder="Min CGPA (blank = use default)"
                  type="number"
                  step="0.01"
                  style={{ maxWidth: 170 }}
                  value={o.minCgpa}
                  onChange={(e) => updateGradOverrideRow(i, "minCgpa", e.target.value)}
                />
                <input
                  placeholder="Min credit units (blank = use default)"
                  type="number"
                  style={{ maxWidth: 190 }}
                  value={o.minCreditUnits}
                  onChange={(e) => updateGradOverrideRow(i, "minCreditUnits", e.target.value)}
                />
                <button className="btn tiny" type="button" onClick={() => removeGradOverrideRow(i)}>Remove</button>
              </div>
            ))}
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn tiny" type="button" onClick={addGradOverrideRow}>+ Add override</button>
              <button className="btn primary" type="submit" disabled={savingGradOverrides} style={{ flex: 1, justifyContent: "center" }}>
                {savingGradOverrides ? "Saving…" : "Save overrides"}
              </button>
            </div>
          </form>
        </div>
        )}

        {tab === "fees" && (
        <div className="card builder-card">
          <span className="eyebrow">School-fee schedule</span>
          <p className="dash-sub">
            The second payment stage — due after a candidate clears their admission acceptance fee and before their department's HOD can approve them. Varies by department and level; a candidate whose department + level has no row here just gets the generic "confirmed by the Accounts office" wording on their offer letter.
          </p>
          <form onSubmit={saveSchoolFeesList} className="new-exam-form" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
            {schoolFees.map((f, i) => (
              <div key={i} className="question-row" style={{ gap: 6 }}>
                <select
                  required
                  style={{ flex: 1, minWidth: 160 }}
                  value={f.departmentId}
                  onChange={(e) => updateSchoolFeeRow(i, "departmentId", e.target.value)}
                >
                  <option value="">Department…</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
                <input
                  placeholder="Level (e.g. 100)"
                  type="number"
                  min="1"
                  style={{ maxWidth: 130 }}
                  value={f.level}
                  onChange={(e) => updateSchoolFeeRow(i, "level", e.target.value)}
                />
                <input
                  placeholder="Amount"
                  type="number"
                  min="0"
                  step="0.01"
                  style={{ maxWidth: 160 }}
                  value={f.amount}
                  onChange={(e) => updateSchoolFeeRow(i, "amount", e.target.value)}
                />
                <button className="btn tiny" type="button" onClick={() => removeSchoolFeeRow(i)}>Remove</button>
              </div>
            ))}
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn tiny" type="button" onClick={addSchoolFeeRow}>+ Add row</button>
              <button className="btn primary" type="submit" disabled={savingSchoolFees} style={{ flex: 1, justifyContent: "center" }}>
                {savingSchoolFees ? "Saving…" : "Save school-fee schedule"}
              </button>
            </div>
          </form>
        </div>
        )}

        {tab === "people" && (
        <div className="card builder-card">
          <span className="eyebrow">Exams and Records office</span>
          <p className="dash-sub">
            Ratifies results between Dean and Registrar/VC, and logs appeals/exceptions (flag-only — an actual score
            correction still goes back through the course's HOD). Its own unit, not a plain role flag: any member can
            act on the queue and appeals; the head is just a distinguishing title.
          </p>
          <div className="question-row">
            <p style={{ margin: 0 }}>
              Head: {examsRecordsMembers.find((m) => m.id === examsRecordsOffice?.headStaffId)?.fullName || "unassigned"}
            </p>
            <select
              value=""
              onChange={(e) => e.target.value && setExamsRecordsHead(e.target.value)}
            >
              <option value="">{examsRecordsOffice?.headStaffId ? "Change head…" : "Assign head…"}</option>
              {staffList.map((ex) => (
                <option key={ex.id} value={ex.id}>{ex.fullName}</option>
              ))}
            </select>
            {examsRecordsOffice?.headStaffId && (
              <button className="btn tiny" type="button" onClick={() => setExamsRecordsHead(null)}>Clear head</button>
            )}
          </div>
          <p className="dash-sub" style={{ marginTop: 10 }}>Members</p>
          {examsRecordsMembers.length === 0 && <p className="dash-sub">None yet.</p>}
          {examsRecordsMembers.map((m) => (
            <div key={m.id} className="question-row">
              <p style={{ margin: 0 }}>
                {m.fullName} ({m.email}) {m.id === examsRecordsOffice?.headStaffId && "· head"}
              </p>
              <button className="btn tiny" type="button" onClick={() => toggleExamsRecordsMember(m.id, false)}>Remove</button>
            </div>
          ))}
          <select
            value=""
            onChange={(e) => e.target.value && toggleExamsRecordsMember(e.target.value, true)}
          >
            <option value="">+ Add member…</option>
            {staffList
              .filter((ex) => !examsRecordsMembers.some((m) => m.id === ex.id))
              .map((ex) => (
                <option key={ex.id} value={ex.id}>{ex.fullName} ({ex.email})</option>
              ))}
          </select>
        </div>
        )}

        {tab === "people" && (
        <div className="card builder-card">
          <span className="eyebrow">Head of Accounts</span>
          <p className="dash-sub">
            A distinguishing title within Accounts, not a stronger permission — every Accounts officer still confirms
            payments the same way. It's what lets the Messages page tell "message the head" from "message a fellow
            officer" apart (see the Messages tab). The head must already be checked as Accounts below before you can
            assign them here.
          </p>
          <div className="question-row">
            <p style={{ margin: 0 }}>
              Head: {accountsMembers.find((m) => m.id === accountsHeadId)?.fullName || "unassigned"}
            </p>
            <select
              value=""
              onChange={(e) => e.target.value && setAccountsHead(e.target.value)}
            >
              <option value="">{accountsHeadId ? "Change head…" : "Assign head…"}</option>
              {accountsMembers.map((m) => (
                <option key={m.id} value={m.id}>{m.fullName}</option>
              ))}
            </select>
            {accountsHeadId && (
              <button className="btn tiny" type="button" onClick={() => setAccountsHead(null)}>Clear head</button>
            )}
          </div>
          {accountsMembers.length === 0 && <p className="dash-sub">No Accounts officers yet — check someone's Accounts box below first.</p>}
        </div>
        )}

        {tab === "people" && (
        <div className="card builder-card">
          <span className="eyebrow">Assign home department</span>
          <form onSubmit={assignDepartment} className="new-exam-form">
            <select required value={deptAssign.staffId} onChange={(e) => setDeptAssign({ ...deptAssign, staffId: e.target.value })}>
              <option value="">Staff…</option>
              {staffList.map((ex) => (
                <option key={ex.id} value={ex.id}>{ex.fullName} ({ex.email})</option>
              ))}
            </select>
            <select value={deptAssign.departmentId} onChange={(e) => setDeptAssign({ ...deptAssign, departmentId: e.target.value })}>
              <option value="">No department</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.shortCode} — {d.name}</option>
              ))}
            </select>
            <button className="btn primary" type="submit" style={{ width: "100%", justifyContent: "center" }}>Assign</button>
          </form>
        </div>
        )}

        {tab === "people" && (
        <div className="card builder-card">
          <span className="eyebrow">Assign VC / Registrar / Accounts / Institution Coordinator</span>
          <p className="dash-sub">
            Institution Coordinator is transferable: check it for a colleague to add them (an institution can have more
            than one), then come back, pick yourself, and uncheck it to step down — you can't remove the last remaining
            one this way, so an institution can never be left with none.
          </p>
          <form onSubmit={assignRoles} className="new-exam-form">
            <select
              required
              value={roleAssign.staffId}
              onChange={(e) => {
                // Pre-fill from whoever is selected, not a blank slate —
                // otherwise submitting without touching every checkbox
                // would silently strip roles this staff already had
                // (see DECISIONS.md "Institution Coordinator self-serve
                // transfer").
                const selected = staffList.find((ex) => ex.id === e.target.value);
                setRoleAssign({
                  staffId: e.target.value,
                  isVc: selected?.isVc || false,
                  isRegistrar: selected?.isRegistrar || false,
                  isAccounts: selected?.isAccounts || false,
                  isInstitutionCoordinator: selected?.isInstitutionCoordinator || false,
                });
              }}
            >
              <option value="">Staff…</option>
              {staffList.map((ex) => (
                <option key={ex.id} value={ex.id}>{ex.fullName} ({ex.email})</option>
              ))}
            </select>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
              <input type="checkbox" checked={roleAssign.isVc} onChange={(e) => setRoleAssign({ ...roleAssign, isVc: e.target.checked })} /> VC
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
              <input type="checkbox" checked={roleAssign.isRegistrar} onChange={(e) => setRoleAssign({ ...roleAssign, isRegistrar: e.target.checked })} /> Registrar
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
              <input type="checkbox" checked={roleAssign.isAccounts} onChange={(e) => setRoleAssign({ ...roleAssign, isAccounts: e.target.checked })} /> Accounts
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={roleAssign.isInstitutionCoordinator}
                onChange={(e) => setRoleAssign({ ...roleAssign, isInstitutionCoordinator: e.target.checked })}
              /> Institution Coordinator
            </label>
            <button className="btn primary" type="submit" style={{ width: "100%", justifyContent: "center" }}>Save roles</button>
          </form>
        </div>
        )}

        {/* Find a student (2026-09-29) — replaces three separate cards
            (fee exemption, status, department/programme/level) that all
            shared one search box hidden in the first card. One list, one
            student managed at a time. */}
        {tab === "records" && (
        <CollapsibleSection
          title={`Find a student${studentTotal ? ` (${studentTotal.toLocaleString()})` : ""}`}
          subtitle="Browse or search every student, then click Manage to change their status, semester-fee exemption, department, programme or level."
          defaultOpen
        >
          <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <label className="dash-sub" htmlFor="upload-dept">Upload a department's class list:</label>
            <select id="upload-dept" value={uploadDept} onChange={(e) => setUploadDept(e.target.value)}>
              <option value="">Choose the department</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          {uploadDept && <ClassListUpload departmentId={uploadDept} />}
          {(missingStanding > 0 || fillStandingMsg) && (
            <div className="card" style={{ marginBottom: 10, padding: 12, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
              <span className="dash-sub" style={{ margin: 0, flex: 1, minWidth: 220 }}>
                {fillStandingMsg ||
                  `${missingStanding} student${missingStanding === 1 ? " has" : "s have"} no department or level, so their school fees can't be found.`}
              </span>
              {missingStanding > 0 && (
                <button type="button" className="btn tiny" disabled={fillingStanding} onClick={fillMissingStanding}>
                  {fillingStanding ? "Filling…" : "Fill automatically"}
                </button>
              )}
            </div>
          )}
          <form onSubmit={searchStudents} className="row" style={{ gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            <input
              placeholder="Search by name or matric number (leave blank to list everyone)"
              value={studentQuery}
              onChange={(e) => setStudentQuery(e.target.value)}
              style={{ flex: 2, minWidth: 240 }}
            />
            <select
              value={studentFilters.departmentId}
              onChange={(e) => setStudentFilters({ ...studentFilters, departmentId: e.target.value })}
              style={{ minWidth: 180 }}
            >
              <option value="">All departments</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <select
              value={studentFilters.level}
              onChange={(e) => setStudentFilters({ ...studentFilters, level: e.target.value })}
            >
              <option value="">All levels</option>
              {[100, 200, 300, 400, 500, 600, 700].map((l) => <option key={l} value={l}>{l} Level</option>)}
            </select>
            <button className="btn primary" type="submit" disabled={studentSearching}>
              {studentSearching ? "Searching…" : "Search"}
            </button>
          </form>

          <p className="dash-sub" style={{ marginBottom: 6 }}>
            {studentTotal.toLocaleString()} student{studentTotal === 1 ? "" : "s"}
            {studentResults.length < studentTotal ? ` — showing ${studentResults.length}` : ""}
          </p>

          <div style={{ overflow: "auto", maxHeight: 520, border: "1px solid var(--border)", borderRadius: 8 }}>
            <table className="data-table">
              <thead style={{ position: "sticky", top: 0, background: "var(--surface)", zIndex: 1 }}>
                <tr>
                  <th>Student</th>
                  <th>Department / programme</th>
                  <th>Level</th>
                  <th>Status</th>
                  <th>Fee exemption</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {studentResults.map((s) => [
                  <tr key={s.id}>
                    <td>
                      {s.full_name}
                      <div className="mono dash-sub" style={{ marginBottom: 0 }}>{s.matric_number}</div>
                    </td>
                    <td>
                      {s.department_name || <span className="dash-sub">Not set</span>}
                      {s.programme_name && <div className="dash-sub" style={{ marginBottom: 0 }}>{s.programme_name}</div>}
                    </td>
                    <td>{s.current_level ? `${s.current_level}L` : "—"}</td>
                    <td style={{ fontWeight: 600, color: (s.status || "active") === "active" ? undefined : "#b7791f" }}>
                      {(s.status || "active").replace("_", " ")}
                    </td>
                    <td>{s.registration_fee_exempt ? "Exempted" : "—"}</td>
                    <td>
                      <button
                        type="button"
                        className={`btn tiny${openStudentId === s.id ? " primary" : ""}`}
                        onClick={() => setOpenStudentId(openStudentId === s.id ? null : s.id)}
                      >
                        {openStudentId === s.id ? "Close" : "Manage"}
                      </button>
                    </td>
                  </tr>,
                  openStudentId === s.id && (
                    <tr key={`${s.id}-manage`} className="data-table-subrow">
                      <td colSpan={6}>
                        <div className="student-manage">
                          <div>
                            <strong>Status</strong>
                            <p className="dash-sub">
                              A graduated, suspended or withdrawn student is blocked from course registration, roster
                              changes, drop requests and grade edits. Use this to correct a mistaken change too.
                            </p>
                            <select value="" onChange={(e) => changeStudentStatus(s, e.target.value)} style={{ width: 200 }}>
                              <option value="" disabled>Change from “{(s.status || "active").replace("_", " ")}” to…</option>
                              {["active", "on_probation", "suspended", "withdrawn", "graduated"]
                                .filter((opt) => opt !== (s.status || "active"))
                                .map((opt) => <option key={opt} value={opt}>{opt.replace("_", " ")}</option>)}
                            </select>
                          </div>
                          <div>
                            <strong>Email</strong>
                            <p className="dash-sub">
                              Changes the email on the student record and on every course and exam roster they are on.
                              Their matric number and sign-in don't change.
                            </p>
                            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                              <input
                                type="email"
                                placeholder="student@example.com"
                                value={emailDraft[s.id] ?? s.email ?? ""}
                                onChange={(e) => setEmailDraft((prev) => ({ ...prev, [s.id]: e.target.value }))}
                                style={{ width: 240 }}
                              />
                              <button
                                className="btn tiny primary"
                                disabled={!(emailDraft[s.id] || "").trim() || (emailDraft[s.id] || "").trim().toLowerCase() === (s.email || "").toLowerCase()}
                                onClick={() => saveStudentEmail(s)}
                              >
                                Save email
                              </button>
                            </div>
                          </div>
                          <div>
                            <strong>Semester-fee exemption</strong>
                            <p className="dash-sub">
                              A scholarship/waiver student skips Accounts entirely — their semester registration confirms instantly.
                            </p>
                            <button className={`btn tiny ${s.registration_fee_exempt ? "primary" : ""}`} onClick={() => toggleStudentExemption(s)}>
                              {s.registration_fee_exempt ? "Exempted — remove" : "Grant exemption"}
                            </button>
                          </div>
                          <div>
                            <strong>Department, programme &amp; level</strong>
                            <p className="dash-sub">
                              Department and level set the school-fee amount; programme prints on the transcript.
                            </p>
                            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                              <select
                                value={s.department_id || ""}
                                onChange={(e) => saveStudentStanding(s, { departmentId: e.target.value })}
                                style={{ width: 180 }}
                              >
                                <option value="">Department…</option>
                                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                              </select>
                              <input
                                key={`${s.id}-${s.current_level}`}
                                placeholder="Level"
                                type="number"
                                min="1"
                                style={{ width: 90 }}
                                defaultValue={s.current_level || ""}
                                onBlur={(e) => {
                                  const lvl = Number(e.target.value);
                                  if (lvl && lvl !== s.current_level) saveStudentStanding(s, { currentLevel: lvl });
                                }}
                              />
                              <select
                                value={s.programme_id || ""}
                                onChange={(e) => saveStudentStanding(s, { programmeId: e.target.value })}
                                style={{ width: 220 }}
                                disabled={!s.department_id}
                              >
                                <option value="">{s.department_id ? "Programme…" : "Set department first"}</option>
                                {programmes.filter((p) => p.departmentId === s.department_id).map((p) => (
                                  <option key={p.id} value={p.id}>{p.name}</option>
                                ))}
                              </select>
                            </div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  ),
                ])}
                {studentResults.length === 0 && !studentSearching && (
                  <tr><td colSpan={6} className="data-table-empty">No students match.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          {studentResults.length < studentTotal && (
            <button type="button" className="btn" style={{ marginTop: 10 }} disabled={studentSearching} onClick={() => loadStudents(studentOffset + STUDENT_PAGE_SIZE)}>
              {studentSearching ? "Loading…" : "Load more"}
            </button>
          )}
        </CollapsibleSection>
        )}

        {/* Payments record (2026-09-29) — sits next to the audit log. */}
        {tab === "records" && <PaymentsPanel />}

        {tab === "records" && (
        <div className="card builder-card">
          <span className="eyebrow">Audit log</span>
          <p className="dash-sub">
            A cross-cutting, append-only record of results decisions, transcript/admission actions, graduation
            declarations, student-status changes, role assignments, and roster/registration changes — who did it,
            when, and what changed. Kept indefinitely, for appeals and legal/compliance review. Nothing here can be
            edited or deleted through the app.
          </p>
          <form onSubmit={(e) => searchAuditLog(e, 0)} className="row" style={{ gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            <input
              placeholder="Matric number"
              value={auditFilters.matricNumber}
              onChange={(e) => setAuditFilters((prev) => ({ ...prev, matricNumber: e.target.value }))}
              style={{ width: 160 }}
            />
            <input
              placeholder="Action — any word, e.g. transcript, payment"
              value={auditFilters.action}
              onChange={(e) => setAuditFilters((prev) => ({ ...prev, action: e.target.value }))}
              style={{ width: 220 }}
            />
            <input
              placeholder="Role — e.g. accounts, registrar, hod"
              value={auditFilters.actorRole}
              onChange={(e) => setAuditFilters((prev) => ({ ...prev, actorRole: e.target.value }))}
              style={{ width: 160 }}
            />
            <input
              placeholder="Record type — e.g. course, transcript"
              value={auditFilters.entityType}
              onChange={(e) => setAuditFilters((prev) => ({ ...prev, entityType: e.target.value }))}
              style={{ width: 160 }}
            />
            <button className="btn primary" type="submit" disabled={auditLoading}>
              {auditLoading ? "Searching…" : "Search"}
            </button>
          </form>
          {auditEntries.length === 0 && !auditLoading && (
            <p className="dash-sub">No entries yet — search above, or leave the filters blank and search to see the most recent activity.</p>
          )}
          {auditEntries.map((entry) => (
            <div key={entry.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4 }}>
              <p style={{ margin: 0 }}>
                <strong>{entry.action}</strong> by {entry.actorName || "Unknown"} ({entry.actorRole})
                {entry.matricNumber ? ` — ${entry.matricNumber}` : ""}
                <span className="dash-sub" style={{ marginLeft: 8 }}>{new Date(entry.createdAt).toLocaleString()}</span>
              </p>
              {(entry.before || entry.after) && (
                <p className="dash-sub" style={{ margin: 0 }}>
                  {entry.before ? `Before: ${JSON.stringify(entry.before)} ` : ""}
                  {entry.after ? `After: ${JSON.stringify(entry.after)}` : ""}
                </p>
              )}
              {entry.reason && <p className="dash-sub" style={{ margin: 0 }}>Reason: {entry.reason}</p>}
            </div>
          ))}
          {auditTotal > AUDIT_PAGE_SIZE && (
            <div className="row" style={{ gap: 8, marginTop: 10, alignItems: "center" }}>
              <button
                className="btn tiny"
                type="button"
                disabled={auditOffset === 0 || auditLoading}
                onClick={() => searchAuditLog(null, Math.max(0, auditOffset - AUDIT_PAGE_SIZE))}
              >
                ← Newer
              </button>
              <span className="dash-sub" style={{ margin: 0 }}>
                {auditOffset + 1}–{Math.min(auditOffset + AUDIT_PAGE_SIZE, auditTotal)} of {auditTotal}
              </span>
              <button
                className="btn tiny"
                type="button"
                disabled={auditOffset + AUDIT_PAGE_SIZE >= auditTotal || auditLoading}
                onClick={() => searchAuditLog(null, auditOffset + AUDIT_PAGE_SIZE)}
              >
                Older →
              </button>
            </div>
          )}
        </div>
        )}
      </main>
    </div>
  );
}
