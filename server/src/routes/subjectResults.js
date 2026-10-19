// Results of professional-programme subjects: calculation, confirmation by the owning department, and the
// approval chain for each home programme:
//
//   servicing HOD confirms -> home programme HOD -> Dean of the home faculty -> Exams and Records -> Registrar/VC -> final
//
// Each stage can send the result back ONE step with a note (the first stage sends it back to the owning
// department, which unlocks the scores). Exams and Records only records, but every result passes through it.
// The servicing department's Dean is not in the chain.

import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStaff, requireStudent } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { recordActivity } from "../lib/auditLog.js";
import { ensureProfSchema, canManageDepartment, loadOfferingStudents } from "../lib/profProgrammes.js";
import { computeLines, loadComputeInput, snapshotOf } from "../lib/profResults.js";
import { loadSubjectSheetContext, generateSubjectSheetPdf, generateBulkSubjectSheetPdf } from "../lib/profSheet.js";
import { getGradeBands, scoreToGrade, recomputeCgpaForStudents } from "../lib/grading.js";

export const subjectResultsRouter = Router();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (v) => UUID_RE.test(String(v || ""));
const guard = ah(async (_req, _res, next) => { await ensureProfSchema(); next(); });
subjectResultsRouter.use("/staff/subject-results", requireStaff, guard);
subjectResultsRouter.use("/staff/subject-cats", requireStaff, guard);
subjectResultsRouter.use("/student/subject-results", requireStudent, guard);

export const STAGES = ["pending_home_hod", "pending_dean", "pending_exams_records", "pending_registrar"];
const NEXT = { pending_home_hod: "pending_dean", pending_dean: "pending_exams_records", pending_exams_records: "pending_registrar", pending_registrar: "final_approved" };
const BACK = { pending_home_hod: "returned", pending_dean: "pending_home_hod", pending_exams_records: "pending_dean", pending_registrar: "pending_exams_records" };
export const STAGE_LABEL = {
  draft: "Not confirmed yet", returned: "Sent back to the owning department", pending_home_hod: "With the programme's head of department",
  pending_dean: "With the Dean", pending_exams_records: "With Exams and Records", pending_registrar: "With the Registrar / VC", final_approved: "Final",
};
const ROLE_LABEL = { pending_home_hod: "Head of department", pending_dean: "Dean", pending_exams_records: "Exams and Records", pending_registrar: "Registrar / VC" };

function auditOf(req, action, id, after) {
  return recordActivity({
    institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: "Subject results",
    action, entityType: "subject_programme_result", entityId: id, after,
  });
}

const summarise = (lines) => {
  const c = { students: lines.length, pass: 0, passResit: 0, fail: 0, incomplete: 0, distinction: 0 };
  for (const l of lines) {
    if (l.outcome === "pass") c.pass += 1;
    else if (l.outcome === "pass_resit") c.passResit += 1;
    else if (l.outcome === "fail") c.fail += 1;
    else c.incomplete += 1;
    if (l.distinction) c.distinction += 1;
  }
  return c;
};

// Which roles the caller holds on a result row (row must carry department_id of the HOME programme, faculty_id, subject department).
async function rolesOn(staff, row) {
  const roles = new Set();
  if (staff.isInstitutionCoordinator) roles.add("admin");
  if (await canManageDepartment(staff, row.subject_department_id)) roles.add("owner");
  const dep = (await pool.query("SELECT head_staff_id, faculty_id FROM departments WHERE id = $1", [row.programme_department_id])).rows[0];
  if (dep && dep.head_staff_id === staff.staffId) roles.add("home_hod");
  if (dep) {
    const f = (await pool.query("SELECT dean_staff_id FROM faculties WHERE id = $1", [dep.faculty_id])).rows[0];
    if (f && f.dean_staff_id === staff.staffId) roles.add("dean");
  }
  const er = await pool.query(
    `SELECT 1 FROM staff s JOIN exams_records_offices o ON o.id = s.exams_records_office_id
     WHERE s.id = $1 AND o.institution_id = $2`, [staff.staffId, staff.institutionId]);
  if (er.rowCount) roles.add("exams_records");
  if (staff.isVc || staff.isRegistrar) roles.add("signatory");
  return roles;
}
const STAGE_ROLE = { pending_home_hod: "home_hod", pending_dean: "dean", pending_exams_records: "exams_records", pending_registrar: "signatory" };

const ROW_SQL = `
  SELECT r.*, o.institution_id, o.academic_session_id, s.id AS subject_id, s.code AS subject_code, s.name AS subject_name,
         s.department_id AS subject_department_id, sd.name AS subject_department_name, a.name AS session_name,
         p.name AS programme_name, p.department_id AS programme_department_id, pd.name AS programme_department_name
  FROM subject_programme_results r
  JOIN subject_offerings o ON o.id = r.offering_id
  JOIN subjects s ON s.id = o.subject_id
  JOIN departments sd ON sd.id = s.department_id
  JOIN academic_sessions a ON a.id = o.academic_session_id
  JOIN programmes p ON p.id = r.programme_id
  JOIN departments pd ON pd.id = p.department_id`;

async function loadRow(id, staff) {
  if (!isId(id)) return null;
  const r = await pool.query(ROW_SQL + " WHERE r.id = $1 AND o.institution_id = $2", [id, staff.institutionId]);
  return r.rows[0] || null;
}

async function linesOf(resultId) {
  const r = await pool.query("SELECT * FROM subject_result_lines WHERE result_id = $1 ORDER BY full_name, matric_number", [resultId]);
  return r.rows.map((l) => ({
    matricNumber: l.matric_number, fullName: l.full_name, catPercent: l.cat_percent === null ? null : Number(l.cat_percent),
    mainPercent: l.main_percent === null ? null : Number(l.main_percent), totalPercent: l.total_percent === null ? null : Number(l.total_percent),
    outcome: l.outcome, distinction: !!l.detail?.distinction, reasons: l.detail?.reasons || [], resitCourses: l.detail?.resitCourses || [], courses: l.detail?.courses || [],
  }));
}

const rowOut = (r, extra = {}) => ({
  id: r.id, offeringId: r.offering_id, subjectCode: r.subject_code, subjectName: r.subject_name, sessionName: r.session_name,
  programmeId: r.programme_id, programmeName: r.programme_name, programmeDepartment: r.programme_department_name, subjectDepartment: r.subject_department_name,
  status: r.status, stageLabel: STAGE_LABEL[r.status] || r.status, returnNote: r.return_note, returnedFrom: r.returned_from,
  confirmedAt: r.confirmed_at, ...extra,
});

// ---------- owning department: preview and confirm ----------

async function programmesOnOffering(o, institutionId) {
  const { students } = await loadOfferingStudents(o.id, institutionId);
  const map = new Map();
  for (const s of students) if (s.programmeId && !map.has(s.programmeId)) map.set(s.programmeId, s.programmeName);
  return [...map].map(([id, name]) => ({ id, name }));
}

async function loadOwnedOffering(req, res) {
  if (!isId(req.params.id)) { res.status(404).json({ error: "Subject offering not found." }); return null; }
  const o = (await pool.query(
    `SELECT o.*, s.department_id, s.code, s.name FROM subject_offerings o JOIN subjects s ON s.id = o.subject_id
     WHERE o.id = $1 AND o.institution_id = $2`, [req.params.id, req.staff.institutionId])).rows[0];
  if (!o) { res.status(404).json({ error: "Subject offering not found." }); return null; }
  if (!(await canManageDepartment(req.staff, o.department_id))) { res.status(403).json({ error: "Only the Institution admin or the head of the department that owns this subject can see or confirm its results." }); return null; }
  return o;
}

subjectResultsRouter.get("/staff/subject-offerings/:id/results", requireStaff, guard, ah(async (req, res) => {
  const o = await loadOwnedOffering(req, res); if (!o) return;
  const out = [];
  for (const prog of await programmesOnOffering(o, req.staff.institutionId)) {
    const row = (await pool.query("SELECT * FROM subject_programme_results WHERE offering_id = $1 AND programme_id = $2", [o.id, prog.id])).rows[0];
    const sent = row && !["draft", "returned"].includes(row.status);
    let lines;
    if (sent) lines = await linesOf(row.id);
    else {
      const input = await loadComputeInput(o.id, req.staff.institutionId, prog.id);
      lines = computeLines(input);
    }
    out.push({
      programmeId: prog.id, programmeName: prog.name, resultId: row?.id || null, status: row?.status || "draft",
      stageLabel: STAGE_LABEL[row?.status || "draft"], returnNote: row?.return_note || null, returnedFrom: row?.returned_from || null,
      hasSnapshot: !!row?.policy_snapshot, snapshotTakenAt: row?.policy_snapshot?.takenAt || null, confirmedAt: row?.confirmed_at || null,
      sent, summary: summarise(lines), lines,
    });
  }
  res.json({ programmes: out });
}));

subjectResultsRouter.post("/staff/subject-offerings/:id/confirm", requireStaff, guard, ah(async (req, res) => {
  const o = await loadOwnedOffering(req, res); if (!o) return;
  const wanted = Array.isArray(req.body?.programmeIds) ? req.body.programmeIds : null;
  const keepSnapshot = !!req.body?.keepSnapshot;
  const programmes = (await programmesOnOffering(o, req.staff.institutionId)).filter((p) => !wanted || wanted.includes(p.id));
  if (programmes.length === 0) return res.status(400).json({ error: "No students from Professional programmes are on this subject yet." });
  const confirmed = [];
  const skipped = [];
  for (const prog of programmes) {
    const cur = (await pool.query("SELECT * FROM subject_programme_results WHERE offering_id = $1 AND programme_id = $2", [o.id, prog.id])).rows[0];
    if (cur && !["draft", "returned"].includes(cur.status)) { skipped.push({ programmeName: prog.name, reason: "Already sent on." }); continue; }
    let settingsOverride;
    if (keepSnapshot && cur?.policy_snapshot?.settings) settingsOverride = cur.policy_snapshot.settings;
    const input = await loadComputeInput(o.id, req.staff.institutionId, prog.id, settingsOverride);
    const lines = computeLines(input);
    if (lines.length === 0) { skipped.push({ programmeName: prog.name, reason: "No students." }); continue; }
    const snapshot = keepSnapshot && cur?.policy_snapshot ? cur.policy_snapshot : snapshotOf(input);
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      const ins = await c.query(
        `INSERT INTO subject_programme_results (offering_id, programme_id, status, return_note, returned_from, policy_snapshot, confirmed_at, confirmed_by, updated_at)
         VALUES ($1,$2,'pending_home_hod', NULL, NULL, $3, now(), $4, now())
         ON CONFLICT (offering_id, programme_id) DO UPDATE SET status = 'pending_home_hod', return_note = NULL, returned_from = NULL,
           policy_snapshot = EXCLUDED.policy_snapshot, confirmed_at = now(), confirmed_by = EXCLUDED.confirmed_by, updated_at = now()
         RETURNING id`, [o.id, prog.id, JSON.stringify(snapshot), req.staff.staffId]);
      const rid = ins.rows[0].id;
      await c.query("DELETE FROM subject_result_lines WHERE result_id = $1", [rid]);
      for (const l of lines) {
        await c.query(
          `INSERT INTO subject_result_lines (result_id, matric_number, full_name, cat_percent, main_percent, total_percent, outcome, detail)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [rid, l.matricNumber, l.fullName, l.catPercent, l.mainPercent, l.totalPercent, l.outcome,
            JSON.stringify({ distinction: l.distinction, reasons: l.reasons, resitCourses: l.resitCourses, courses: l.courses })]);
      }
      await c.query("INSERT INTO subject_result_events (result_id, action, stage, note, staff_id) VALUES ($1,'confirmed','owner',$2,$3)",
        [rid, keepSnapshot ? "Confirmed again under the earlier rules." : null, req.staff.staffId]);
      await c.query("COMMIT");
      confirmed.push({ programmeName: prog.name, resultId: rid, summary: summarise(lines) });
      await auditOf(req, "subject_result.confirmed", rid, { offeringId: o.id, programmeId: prog.id, keepSnapshot });
    } catch (err) {
      await c.query("ROLLBACK").catch(() => {});
      throw err;
    } finally { c.release(); }
  }
  res.json({ confirmed, skipped });
}));

// ---------- the chain ----------

subjectResultsRouter.get("/staff/subject-results/inbox", ah(async (req, res) => {
  const rows = (await pool.query(ROW_SQL + " WHERE o.institution_id = $1 AND r.status = ANY($2) ORDER BY r.confirmed_at", [req.staff.institutionId, STAGES])).rows;
  const items = [];
  for (const r of rows) {
    const roles = await rolesOn(req.staff, r);
    if (!roles.has(STAGE_ROLE[r.status])) continue;
    const lines = await linesOf(r.id);
    items.push(rowOut(r, { summary: summarise(lines), yourRole: ROLE_LABEL[r.status] }));
  }
  res.json({ items });
}));

subjectResultsRouter.get("/staff/subject-results/:id", ah(async (req, res) => {
  const r = await loadRow(req.params.id, req.staff);
  if (!r) return res.status(404).json({ error: "Result not found." });
  const roles = await rolesOn(req.staff, r);
  if (roles.size === 0) return res.status(403).json({ error: "You are not part of this result's approval." });
  const lines = await linesOf(r.id);
  const events = (await pool.query(
    `SELECT e.*, st.full_name AS staff_name FROM subject_result_events e LEFT JOIN staff st ON st.id = e.staff_id WHERE e.result_id = $1 ORDER BY e.created_at`, [r.id])).rows;
  res.json({
    result: rowOut(r, { summary: summarise(lines) }), lines, snapshot: r.policy_snapshot,
    canAct: roles.has(STAGE_ROLE[r.status] || "none"),
    events: events.map((e) => ({ action: e.action, stage: e.stage, note: e.note, by: e.staff_name, at: e.created_at })),
  });
}));

async function actOn(req, res, decision) {
  const r = await loadRow(req.params.id, req.staff);
  if (!r) return res.status(404).json({ error: "Result not found." });
  if (!STAGES.includes(r.status)) return res.status(409).json({ error: "This result is not waiting for anyone's decision." });
  const roles = await rolesOn(req.staff, r);
  if (!roles.has(STAGE_ROLE[r.status])) return res.status(403).json({ error: `This result is with the ${ROLE_LABEL[r.status].toLowerCase()}.` });
  const note = String(req.body?.note || "").trim();
  let next, action;
  if (decision === "approve") { next = NEXT[r.status]; action = next === "final_approved" ? "finalised" : "approved"; }
  else {
    if (!note) return res.status(400).json({ error: "Write a short note saying what must be fixed." });
    next = BACK[r.status]; action = "returned";
  }
  await pool.query(
    `UPDATE subject_programme_results SET status = $2, return_note = $3, returned_from = $4, updated_at = now() WHERE id = $1`,
    [r.id, next, decision === "return" ? note : null, decision === "return" ? r.status : null]);
  // Keep the seal in force at the moment of approval (a later change of seal must not alter an old sheet).
  if (decision === "approve" && r.status === "pending_home_hod") {
    await pool.query("UPDATE subject_programme_results SET hod_seal_key = (SELECT seal_key FROM departments WHERE id = $2) WHERE id = $1", [r.id, r.programme_department_id]);
  } else if (decision === "approve" && r.status === "pending_dean") {
    await pool.query(
      `UPDATE subject_programme_results SET dean_seal_key = (SELECT f.seal_key FROM departments d JOIN faculties f ON f.id = d.faculty_id WHERE d.id = $2) WHERE id = $1`,
      [r.id, r.programme_department_id]);
  }
  await pool.query("INSERT INTO subject_result_events (result_id, action, stage, note, staff_id) VALUES ($1,$2,$3,$4,$5)",
    [r.id, action, r.status, note || null, req.staff.staffId]);
  if (next === "final_approved") {
    // The result now counts in each student's CGPA, semester results and transcript.
    const ms = (await pool.query("SELECT matric_number FROM subject_result_lines WHERE result_id = $1", [r.id])).rows.map((x) => x.matric_number);
    try { await recomputeCgpaForStudents(req.staff.institutionId, ms); } catch (err) { console.error("CGPA update after subject result failed:", err.message); }
  }
  await auditOf(req, `subject_result.${action}`, r.id, { from: r.status, to: next, note: note || undefined });
  res.json({ status: next, stageLabel: STAGE_LABEL[next] });
}
subjectResultsRouter.post("/staff/subject-results/:id/approve", ah((req, res) => actOn(req, res, "approve")));
subjectResultsRouter.post("/staff/subject-results/:id/return", ah((req, res) => actOn(req, res, "return")));

// ---------- course lecturers: the CATs they enter ----------

subjectResultsRouter.get("/staff/subject-cats", ah(async (req, res) => {
  const rows = (await pool.query(
    `SELECT o.id AS offering_id, s.code AS subject_code, s.name AS subject_name, a.name AS session_name, a.is_current,
            c.id AS course_id, c.code AS course_code, c.title AS course_title
     FROM subject_offering_courses soc
     JOIN subject_offerings o ON o.id = soc.offering_id
     JOIN subjects s ON s.id = o.subject_id AND s.archived_at IS NULL
     JOIN academic_sessions a ON a.id = o.academic_session_id
     JOIN courses c ON c.id = soc.course_id
     WHERE o.institution_id = $1 AND (c.coordinator_id = $2 OR EXISTS (
       SELECT 1 FROM course_invigilators ci WHERE ci.course_id = c.id AND ci.staff_id = $2 AND ci.role = 'co_lecturer'))
     ORDER BY a.is_current DESC, a.created_at DESC, c.code`, [req.staff.institutionId, req.staff.staffId])).rows;
  const out = [];
  for (const r of rows) {
    const parts = (await pool.query("SELECT id, name, mode, max_score FROM subject_exam_parts WHERE offering_id = $1 AND component = 'cat' ORDER BY position, name", [r.offering_id])).rows;
    out.push({
      offeringId: r.offering_id, subjectCode: r.subject_code, subjectName: r.subject_name, sessionName: r.session_name, isCurrent: !!r.is_current,
      courseId: r.course_id, courseCode: r.course_code, courseTitle: r.course_title,
      parts: parts.map((p) => ({ id: p.id, name: p.name, mode: p.mode, maxScore: Number(p.max_score) })),
    });
  }
  res.json({ items: out });
}));

// ---------- result sheet PDF ----------

subjectResultsRouter.get("/staff/subject-results/:id/sheet.pdf", ah(async (req, res) => {
  const r = await loadRow(req.params.id, req.staff);
  if (!r) return res.status(404).json({ error: "Result not found." });
  if ((await rolesOn(req.staff, r)).size === 0) return res.status(403).json({ error: "You are not part of this result's approval." });
  const ctx = await loadSubjectSheetContext(r.id, req.staff.institutionId);
  if (!ctx || ctx.notConfirmed) return res.status(409).json({ error: "The result sheet is available once the owning department has confirmed the results." });
  const pdf = await generateSubjectSheetPdf(ctx);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `inline; filename="${String(r.subject_code).replace(/[^A-Za-z0-9_-]/g, "")}-result-sheet.pdf"`);
  res.send(pdf);
}));

subjectResultsRouter.get("/staff/subject-offerings/:id/results/sheets.pdf", requireStaff, guard, ah(async (req, res) => {
  const o = await loadOwnedOffering(req, res); if (!o) return;
  const ids = (await pool.query(
    `SELECT r.id FROM subject_programme_results r JOIN programmes p ON p.id = r.programme_id
     WHERE r.offering_id = $1 AND r.status NOT IN ('draft','returned') ORDER BY p.name`, [o.id])).rows.map((x) => x.id);
  if (ids.length === 0) return res.status(409).json({ error: "Nothing has been confirmed yet, so there are no sheets to print." });
  const pdf = await generateBulkSubjectSheetPdf(ids, req.staff.institutionId);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `inline; filename="${String(o.code).replace(/[^A-Za-z0-9_-]/g, "")}-result-sheets.pdf"`);
  res.send(pdf);
}));

// ---------- the student's own view ----------
// Only FINAL results appear, only the student's own line. Grades come from the institution's grade bands.

subjectResultsRouter.get("/student/subject-results", ah(async (req, res) => {
  const bands = await getGradeBands(req.student.institutionId);
  const rows = (await pool.query(
    `SELECT l.*, r.id AS result_id, r.offering_id, r.policy_snapshot, s.code AS subject_code, s.name AS subject_name,
            a.name AS session_name, o.term, p.name AS programme_name
     FROM subject_result_lines l
     JOIN subject_programme_results r ON r.id = l.result_id AND r.status = 'final_approved'
     JOIN subject_offerings o ON o.id = r.offering_id
     JOIN subjects s ON s.id = o.subject_id
     JOIN academic_sessions a ON a.id = o.academic_session_id
     JOIN programmes p ON p.id = r.programme_id
     WHERE o.institution_id = $1 AND upper(l.matric_number) = upper($2)
     ORDER BY a.created_at DESC, s.code`, [req.student.institutionId, req.student.matricNumber])).rows;
  const courseIds = [...new Set(rows.flatMap((l) => (l.detail?.courses || []).map((c) => c.courseId)))];
  const titles = new Map();
  if (courseIds.length) for (const c of (await pool.query("SELECT id, title FROM courses WHERE id = ANY($1)", [courseIds])).rows) titles.set(c.id, c.title);
  const gradeOf = (pct) => (pct === null || pct === undefined ? null : scoreToGrade(bands, pct));
  const results = rows.map((l) => {
    const g = gradeOf(l.total_percent === null ? null : Number(l.total_percent));
    return {
      resultId: l.result_id, subjectCode: l.subject_code, subjectName: l.subject_name, sessionName: l.session_name, term: l.term, programmeName: l.programme_name,
      catPercent: l.cat_percent === null ? null : Number(l.cat_percent), mainPercent: l.main_percent === null ? null : Number(l.main_percent),
      totalPercent: l.total_percent === null ? null : Number(l.total_percent), letterGrade: g ? g.letterGrade : null,
      outcome: l.outcome, distinction: !!l.detail?.distinction, resitCourses: l.detail?.resitCourses || [], reasons: l.detail?.reasons || [],
      courses: (l.detail?.courses || []).map((c) => {
        const cg = gradeOf(c.total);
        return { code: c.code, title: titles.get(c.courseId) || null, creditUnits: c.credit, catPercent: c.catPercent, totalPercent: c.total, letterGrade: cg ? cg.letterGrade : null, gradePoint: cg ? cg.gradePoint : null };
      }),
    };
  });
  res.json({ results });
}));
