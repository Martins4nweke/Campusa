// Admission eligibility check (2026-09-29). Evaluated live every time the
// Registrar's list loads, so changing a rule (Institution admin ->
// Admissions setup) re-sorts eligible/ineligible immediately. Returns
// plain-English reasons, one per failed rule.
//
// Rules (all set by the University admin):
//   * minimum age (from date of birth);
//   Undergraduate programmes:
//   * JAMB total >= cut-off (programme's own, else university-wide);
//   * JAMB subjects include every one the programme requires;
//   * WAEC: each of the programme's 5 required subjects present at the
//     minimum grade or better (best grade across sittings);
//   * WAEC sittings within the allowed number.
//   Postgraduate programmes (2026-10-03):
//   * first degree class at or above the programme's minimum class;
//   * CGPA at or above the programme's minimum (scales are compared fairly).
//   * application fee confirmed by Accounts (when a fee is set) — added
//     2026-09-29 (Uchay: the fee "must count as part of eligibility").
// Separately (not eligibility): the university entrance exam result
// against the programme's cut-off.

import { WAEC_GRADES } from "./admissionLists.js";
import { evaluatePostgradRules } from "./postgradAdmission.js";
import { applicationFeeFor } from "./applicationFee.js";

function gradeRank(grade) {
  const i = WAEC_GRADES.indexOf(grade);
  return i === -1 ? Infinity : i; // lower index = better grade
}

function ageOn(dob, onDate) {
  if (!dob) return null;
  const d = new Date(dob);
  const now = onDate ? new Date(onDate) : new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age -= 1;
  return age;
}

// app: applications row. programme: { name, degree_awarded, level,
// jamb_cutoff, entrance_exam_cutoff, min_degree_class, min_cgpa,
// min_cgpa_scale, waec_subjects[], jamb_subjects[] }. inst: institutions row.
export function evaluateApplication(app, programme, inst) {
  const reasons = [];
  const degree = programme?.degree_awarded || programme?.name || "this programme";
  const isPostgrad = programme?.level === "postgraduate";

  if (!programme) reasons.push("No programme chosen.");

  // Age
  const age = ageOn(app.date_of_birth, inst.application_close_date);
  if (inst.admission_min_age != null) {
    if (age == null) reasons.push("Date of birth missing.");
    else if (age < inst.admission_min_age) reasons.push(`Age ${age} — minimum age is ${inst.admission_min_age}.`);
  }

  let jambTotal = 0;
  let jambCutoff = null;
  let postgrad = null;

  if (isPostgrad) {
    // First degree class and CGPA (no JAMB / WAEC for postgraduate).
    postgrad = evaluatePostgradRules(app, programme);
    reasons.push(...postgrad.reasons);
  } else {
    // JAMB
    const jamb = (app.jamb_subjects || []).filter((r) => r.subject);
    jambTotal = jamb.reduce((s, r) => s + (Number(r.score) || 0), 0);
    jambCutoff = programme?.jamb_cutoff ?? inst.admission_jamb_cutoff ?? null;
    if (jambCutoff != null && jambTotal < jambCutoff) reasons.push(`JAMB score ${jambTotal} — cut-off is ${jambCutoff}.`);
    for (const subj of programme?.jamb_subjects || []) {
      if (!jamb.some((r) => r.subject === subj)) reasons.push(`JAMB: ${subj} not taken — required for ${degree}.`);
    }

    // WAEC
    const waec = (app.waec_results || []).filter((r) => r.subject);
    const minGrade = inst.admission_min_waec_grade || "C6";
    for (const subj of programme?.waec_subjects || []) {
      const rows = waec.filter((r) => r.subject === subj && r.grade);
      if (!rows.length) {
        reasons.push(`WAEC: ${subj} missing — required for ${degree}.`);
        continue;
      }
      const best = rows.reduce((b, r) => (gradeRank(r.grade) < gradeRank(b.grade) ? r : b));
      if (gradeRank(best.grade) > gradeRank(minGrade)) reasons.push(`WAEC: ${subj} ${best.grade} — ${minGrade} or better required.`);
    }
    const sittingsUsed = new Set(waec.map((r) => Number(r.sitting) || 1)).size;
    if (sittingsUsed > (inst.admission_max_waec_sittings || 2)) reasons.push("WAEC results from two sittings — only one sitting is accepted.");
  }

  const academicReasons = reasons.length;

  // Application fee — confirmed by Accounts from the uploaded receipt.
  // The fee for this programme's class (undergraduate / postgraduate).
  const feeRequired = applicationFeeFor(app, programme, inst) > 0;
  const feeStatus = !feeRequired ? "not_required" : app.payment_confirmed ? "confirmed" : app.fee_rejected_reason ? "rejected" : "awaiting";
  if (feeStatus === "awaiting") reasons.push("Application fee not yet confirmed by Accounts.");
  if (feeStatus === "rejected") reasons.push(`Application fee receipt not accepted by Accounts: ${app.fee_rejected_reason}`);

  // Entrance exam
  const cutoff = programme?.entrance_exam_cutoff != null ? Number(programme.entrance_exam_cutoff) : null;
  const score = app.entrance_exam_score != null ? Number(app.entrance_exam_score) : null;
  // A programme can admit without an entrance test (Programmes & pass marks -> "No entrance test").
  let entranceStatus = programme?.no_entrance_test ? "not_required" : "awaiting_score";
  if (score != null && !programme?.no_entrance_test) entranceStatus = cutoff == null ? "no_cutoff" : score >= cutoff ? "passed" : "below_cutoff";

  return {
    eligible: reasons.length === 0,
    // Eligible on everything except the fee (drives the "fee pending" view).
    academicallyEligible: academicReasons === 0,
    reasons,
    age,
    jambTotal,
    jambCutoff,
    degreeClassLabel: postgrad ? postgrad.degreeClassLabel : null,
    cgpaText: postgrad ? postgrad.cgpaText : null,
    feeStatus,
    entrance: { score, cutoff, max: inst.entrance_exam_max_score || 100, status: entranceStatus },
  };
}

// One overall admission status for the Registrar's list.
export function admissionStatus(app, ev) {
  if (app.registrar_decision === "offered") {
    const c = app.candidate_status;
    if (!c || c === "uploaded") return { key: "offered", label: "Approved — offer letter not sent yet (waiting for the Registrar)" };
    if (c === "withdrawn") return { key: "offered", label: "Offer withdrawn" };
    if (c === "accepted") return { key: "offered", label: "Accepted — paying fees" };
    if (c === "forwarded_to_hod") return { key: "offered", label: "Fees paid — with the HOD" };
    if (c === "admitted") return { key: "offered", label: "Admitted" };
    return { key: "offered", label: "Offered admission" };
  }
  if (app.registrar_decision === "not_offered") return { key: "not_offered", label: "Not offered" };
  if (!ev.academicallyEligible) return { key: "ineligible", label: "Not eligible" };
  if (ev.feeStatus === "rejected") return { key: "awaiting_fee", label: "Not eligible yet — fee receipt rejected" };
  if (ev.feeStatus === "awaiting") return { key: "awaiting_fee", label: "Not eligible yet — fee awaiting Accounts" };
  if (ev.entrance.status === "not_required") return { key: "qualified", label: "Qualified — no entrance test" };
  if (ev.entrance.status === "awaiting_score") return { key: "awaiting_exam", label: "Eligible — awaiting entrance exam" };
  if (ev.entrance.status === "below_cutoff") return { key: "below_cutoff", label: "Below entrance exam cut-off" };
  if (ev.entrance.status === "passed") return { key: "qualified", label: "Qualified — passed cut-off" };
  return { key: "scored", label: "Entrance exam scored (no cut-off set)" };
}
