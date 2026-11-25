// Thesis format checker (2026-11-23).
// The department (its HOD, or the thesis coordinator the HOD names) sets the format rules for each programme,
// starting from a template, another programme's rules or a correctly formatted sample thesis, and publishes them
// as numbered versions. Students (and staff, e.g. supervisors checking a draft) upload a Word file and get a
// report against the latest published version, plus the rules as a PDF.
// The uploaded file is read in memory and not kept: only the report is saved.
// No AI is used anywhere: same file + same rules = same report.
import { requireTool } from "../lib/toolLocks.js";
import { Router } from "express";
import multer from "multer";
import crypto from "crypto";
import { pool } from "../db/pool.js";
import { requireStaff, requireStudent } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { institutionAssets } from "../lib/storage.js";
import { ensureThesisTables } from "../lib/thesis/store.js";
import { readDocx, NotADocxError } from "../lib/thesis/docxRead.js";
import { checkThesis } from "../lib/thesis/check.js";
import { learnRules } from "../lib/thesis/learn.js";
import { normalizeRules, templateRules, TEMPLATES } from "../lib/thesis/rules.js";
import { rulesPdf, reportPdf, certificatePdf } from "../lib/thesis/pdf.js";
import { fixDocx, FIX_GROUPS } from "../lib/thesis/fix.js";

export const thesisCheckRouter = Router();
thesisCheckRouter.use("/staff/thesis", requireStaff, requireTool("thesis")); // the platform admin can close the tool (and let a pilot in)
thesisCheckRouter.use("/student/thesis", requireStudent, requireTool("thesis"));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 30 * 1024 * 1024 } });
const UUID = /^[0-9a-f-]{36}$/i;

function bad(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

async function staffContext(req) {
  await ensureThesisTables();
  const r = await pool.query(
    `SELECT s.id, s.full_name, d.id AS department_id, d.name AS department_name, d.head_staff_id, d.thesis_coordinator_staff_id,
            c.full_name AS coordinator_name, i.name AS institution_name, i.logo_key
     FROM staff s
     JOIN institutions i ON i.id = s.institution_id
     LEFT JOIN departments d ON d.id = s.department_id
     LEFT JOIN staff c ON c.id = d.thesis_coordinator_staff_id
     WHERE s.id = $1 AND s.institution_id = $2`,
    [req.staff.staffId, req.staff.institutionId]
  );
  const me = r.rows[0];
  if (!me) throw bad(401, "Sign in required.");
  me.isHod = !!me.department_id && me.head_staff_id === me.id;
  me.isCoordinator = !!me.department_id && me.thesis_coordinator_staff_id === me.id;
  me.canManage = me.isHod || me.isCoordinator;
  return me;
}

async function studentContext(req) {
  await ensureThesisTables();
  const r = await pool.query(
    `SELECT st.id, st.full_name, st.matric_number, st.programme_id, d.id AS department_id, d.name AS department_name,
            i.name AS institution_name, i.logo_key
     FROM students st JOIN institutions i ON i.id = st.institution_id
     LEFT JOIN departments d ON d.id = st.department_id
     WHERE st.id = $1 AND st.institution_id = $2`,
    [req.student.studentId, req.student.institutionId]
  );
  if (!r.rows[0]) throw bad(401, "Sign in required.");
  return r.rows[0];
}

async function logoOf(ctx) {
  if (!ctx.logo_key) return null;
  try {
    return await institutionAssets.downloadObject(ctx.logo_key);
  } catch {
    return null;
  }
}

async function loadSet(id, departmentId) {
  if (!UUID.test(id || "")) throw bad(404, "These rules weren't found.");
  const r = await pool.query(
    `SELECT rs.*, p.name AS programme_name,
            (SELECT row_to_json(v) FROM (SELECT id, version, rules, published_by_name, published_role, published_at FROM thesis_rule_versions
              WHERE rule_set_id = rs.id ORDER BY version DESC LIMIT 1) v) AS latest
     FROM thesis_rule_sets rs LEFT JOIN programmes p ON p.id = rs.programme_id
     WHERE rs.id = $1 AND rs.department_id = $2 AND NOT rs.archived`,
    [id, departmentId]
  );
  if (!r.rows[0]) throw bad(404, "These rules weren't found.");
  return r.rows[0];
}

const setSummary = (s) => ({
  id: s.id,
  label: s.label,
  programmeId: s.programme_id,
  programmeName: s.programme_name || null,
  version: s.latest?.version || null,
  publishedAt: s.latest?.published_at || null,
  publishedBy: s.latest ? `${s.latest.published_by_name}${s.latest.published_role ? ` (${s.latest.published_role})` : ""}` : null,
  unpublishedChanges: !s.latest || JSON.stringify(normalizeRules(s.latest.rules)) !== JSON.stringify(normalizeRules(s.draft)),
  draftUpdatedAt: s.draft_updated_at,
});

async function listSets(departmentId, publishedOnly) {
  const r = await pool.query(
    `SELECT rs.*, p.name AS programme_name,
            (SELECT row_to_json(v) FROM (SELECT id, version, rules, published_by_name, published_role, published_at FROM thesis_rule_versions
              WHERE rule_set_id = rs.id ORDER BY version DESC LIMIT 1) v) AS latest
     FROM thesis_rule_sets rs LEFT JOIN programmes p ON p.id = rs.programme_id
     WHERE rs.department_id = $1 AND NOT rs.archived ORDER BY rs.label`,
    [departmentId]
  );
  return r.rows.filter((s) => !publishedOnly || s.latest);
}

async function readUpload(req) {
  if (!req.file) throw bad(400, "Choose a Word (.docx) file.");
  if (/\.doc$/i.test(req.file.originalname)) throw bad(400, "This is an old Word (.doc) file. In Word, choose File > Save As > Word Document (.docx), then check that file.");
  if (/\.pdf$/i.test(req.file.originalname)) throw bad(400, "PDFs can't be checked: the formatting is fixed inside them. Upload the Word (.docx) file instead.");
  try {
    return await readDocx(req.file.buffer);
  } catch (err) {
    if (err instanceof NotADocxError) throw bad(400, err.message);
    throw bad(400, "This Word file couldn't be read. Open it in Word, save it again as .docx and try once more.");
  }
}

async function runAndSave({ req, ctx, version, who, buffer, name }) {
  const model = buffer ? await readDocx(buffer) : await readUpload(req);
  const report = checkThesis(model, normalizeRules(version.rules));
  const fileName = String(name || req.file.originalname || "thesis.docx").slice(0, 200);
  const hash = crypto.createHash("sha256").update(buffer || req.file.buffer).digest("hex"); // the file's fingerprint, to confirm a handed-in copy later
  const ins = await pool.query(
    `INSERT INTO thesis_checks (institution_id, student_id, staff_id, rule_version_id, file_name, score, must_count, format_count, advice_count, report, file_hash, department_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id, created_at`,
    [who.institutionId, who.studentId || null, who.staffId || null, version.id, fileName, report.score, report.counts.must, report.counts.format, report.counts.advice, report, hash, ctx.department_id]
  );
  const prev = await pool.query(
    `SELECT score FROM thesis_checks WHERE ${who.studentId ? "student_id" : "staff_id"} = $1 AND rule_version_id IN
       (SELECT id FROM thesis_rule_versions WHERE rule_set_id = (SELECT rule_set_id FROM thesis_rule_versions WHERE id = $2))
       AND id <> $3 ORDER BY created_at DESC LIMIT 1`,
    [who.studentId || who.staffId, version.id, ins.rows[0].id]
  );
  return { id: ins.rows[0].id, createdAt: ins.rows[0].created_at, fileName, previousScore: prev.rows[0]?.score ?? null, report };
}

async function checkRow(id, ownerCol, ownerId) {
  if (!UUID.test(id || "")) throw bad(404, "This check wasn't found.");
  const r = await pool.query(
    `SELECT c.*, v.version, rs.label, rs.id AS rule_set_id FROM thesis_checks c
     JOIN thesis_rule_versions v ON v.id = c.rule_version_id JOIN thesis_rule_sets rs ON rs.id = v.rule_set_id
     WHERE c.id = $1 AND c.${ownerCol} = $2`,
    [id, ownerId]
  );
  if (!r.rows[0]) throw bad(404, "This check wasn't found.");
  return r.rows[0];
}

async function history(ownerCol, ownerId) {
  const r = await pool.query(
    `SELECT c.id, c.file_name, c.score, c.must_count, c.format_count, c.advice_count, c.created_at, v.version, rs.label, rs.id AS rule_set_id,
            c.final_at, c.review_status, c.review_note, c.reviewed_by_name, c.reviewed_at, c.certificate_code
     FROM thesis_checks c JOIN thesis_rule_versions v ON v.id = c.rule_version_id JOIN thesis_rule_sets rs ON rs.id = v.rule_set_id
     WHERE c.${ownerCol} = $1 ORDER BY c.created_at DESC LIMIT 30`,
    [ownerId]
  );
  return r.rows.map((c) => ({ id: c.id, fileName: c.file_name, score: c.score, must: c.must_count, format: c.format_count, advice: c.advice_count, createdAt: c.created_at, version: c.version, label: c.label, ruleSetId: c.rule_set_id, ...finalInfo(c) }));
}

const finalInfo = (c) => ({
  finalAt: c.final_at || null,
  certificate: c.final_at && c.review_status === "confirmed" && c.must_count === 0 ? c.certificate_code || "ready" : null,
  review: c.review_status ? { status: c.review_status, note: c.review_note, by: c.reviewed_by_name, at: c.reviewed_at } : null,
});

function sendPdf(res, buf, name) {
  res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${name.replace(/[^\w.\- ]+/g, "")}"`);
  res.send(buf);
}

// ---------------------------------------------------------------- staff: rules
thesisCheckRouter.get(
  "/staff/thesis/overview",
  ah(async (req, res) => {
    const me = await staffContext(req);
    if (!me.department_id) return res.json({ department: null });
    const [sets, programmes, staff] = await Promise.all([
      listSets(me.department_id, false),
      pool.query("SELECT id, name, level FROM programmes WHERE department_id = $1 ORDER BY name", [me.department_id]),
      me.isHod ? pool.query("SELECT id, full_name FROM staff WHERE department_id = $1 AND id <> $2 ORDER BY full_name", [me.department_id, me.id]) : { rows: [] },
    ]);
    res.json({
      department: { id: me.department_id, name: me.department_name, institution: me.institution_name },
      me: { isHod: me.isHod, isCoordinator: me.isCoordinator, canManage: me.canManage },
      coordinator: me.thesis_coordinator_staff_id ? { id: me.thesis_coordinator_staff_id, name: me.coordinator_name } : null,
      staff: staff.rows.map((s) => ({ id: s.id, name: s.full_name })),
      programmes: programmes.rows,
      templates: Object.entries(TEMPLATES).map(([key, t]) => ({ key, label: t.label })),
      sets: sets.filter((s) => me.canManage || s.latest).map(setSummary),
      history: await history("staff_id", me.id),
    });
  })
);

thesisCheckRouter.put(
  "/staff/thesis/coordinator",
  ah(async (req, res) => {
    const me = await staffContext(req);
    if (!me.isHod) throw bad(403, "Only the HOD can name the thesis coordinator.");
    const id = req.body?.staffId || null;
    if (id) {
      const ok = await pool.query("SELECT 1 FROM staff WHERE id = $1 AND department_id = $2", [id, me.department_id]);
      if (!ok.rows[0]) throw bad(400, "Choose someone in your department.");
    }
    await pool.query("UPDATE departments SET thesis_coordinator_staff_id = $1 WHERE id = $2", [id, me.department_id]);
    res.json({ ok: true });
  })
);

thesisCheckRouter.post(
  "/staff/thesis/rule-sets",
  ah(async (req, res) => {
    const me = await staffContext(req);
    if (!me.canManage) throw bad(403, "Only the HOD or the thesis coordinator can set thesis rules.");
    const label = String(req.body?.label || "").trim().slice(0, 80);
    if (!label) throw bad(400, 'Give the rules a name, for example "MSc dissertation".');
    const dup = await pool.query("SELECT 1 FROM thesis_rule_sets WHERE department_id = $1 AND lower(label) = lower($2) AND NOT archived", [me.department_id, label]);
    if (dup.rows[0]) throw bad(409, "Your department already has rules with that name.");
    let programmeId = req.body?.programmeId || null;
    if (programmeId) {
      const ok = await pool.query("SELECT 1 FROM programmes WHERE id = $1 AND department_id = $2", [programmeId, me.department_id]);
      if (!ok.rows[0]) programmeId = null;
    }
    let draft;
    const from = String(req.body?.from || "vancouver");
    if (from.startsWith("copy:")) {
      const src = await loadSet(from.slice(5), me.department_id);
      draft = normalizeRules(src.draft);
    } else draft = templateRules(from);
    if (req.body?.work) draft.terms.work = String(req.body.work).slice(0, 40);
    const r = await pool.query(
      `INSERT INTO thesis_rule_sets (institution_id, department_id, programme_id, label, draft, draft_updated_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [req.staff.institutionId, me.department_id, programmeId, label, draft, me.id]
    );
    res.status(201).json({ id: r.rows[0].id });
  })
);

thesisCheckRouter.get(
  "/staff/thesis/rule-sets/:id",
  ah(async (req, res) => {
    const me = await staffContext(req);
    const s = await loadSet(req.params.id, me.department_id);
    if (!me.canManage && !s.latest) throw bad(404, "These rules weren't found.");
    const versions = await pool.query("SELECT version, published_by_name, published_role, published_at FROM thesis_rule_versions WHERE rule_set_id = $1 ORDER BY version DESC", [s.id]);
    res.json({
      ...setSummary(s),
      draft: me.canManage ? normalizeRules(s.draft) : null,
      published: s.latest ? normalizeRules(s.latest.rules) : null,
      versions: versions.rows,
      canManage: me.canManage,
    });
  })
);

thesisCheckRouter.put(
  "/staff/thesis/rule-sets/:id",
  ah(async (req, res) => {
    const me = await staffContext(req);
    if (!me.canManage) throw bad(403, "Only the HOD or the thesis coordinator can change thesis rules.");
    const s = await loadSet(req.params.id, me.department_id);
    const draft = normalizeRules(req.body?.rules || s.draft);
    const label = req.body?.label ? String(req.body.label).trim().slice(0, 80) : s.label;
    let programmeId = req.body?.programmeId === undefined ? s.programme_id : req.body.programmeId || null;
    if (programmeId) {
      const ok = await pool.query("SELECT 1 FROM programmes WHERE id = $1 AND department_id = $2", [programmeId, me.department_id]);
      if (!ok.rows[0]) programmeId = null;
    }
    await pool.query("UPDATE thesis_rule_sets SET draft = $1, label = $2, programme_id = $3, draft_updated_at = now(), draft_updated_by = $4 WHERE id = $5", [draft, label, programmeId, me.id, s.id]);
    res.json({ ok: true, rules: draft });
  })
);

thesisCheckRouter.post(
  "/staff/thesis/rule-sets/:id/learn",
  upload.single("file"),
  ah(async (req, res) => {
    const me = await staffContext(req);
    if (!me.canManage) throw bad(403, "Only the HOD or the thesis coordinator can change thesis rules.");
    const s = await loadSet(req.params.id, me.department_id);
    const model = await readUpload(req);
    let start = s.draft;
    try {
      if (req.body?.rules) start = JSON.parse(req.body.rules); // the form as it is on screen, unsaved changes included
    } catch {
      /* keep the saved draft */
    }
    res.json(learnRules(model, start)); // not saved: the coordinator reviews, then saves
  })
);

thesisCheckRouter.post(
  "/staff/thesis/rule-sets/:id/publish",
  ah(async (req, res) => {
    const me = await staffContext(req);
    if (!me.canManage) throw bad(403, "Only the HOD or the thesis coordinator can publish thesis rules.");
    const s = await loadSet(req.params.id, me.department_id);
    const version = (s.latest?.version || 0) + 1;
    await pool.query(
      `INSERT INTO thesis_rule_versions (rule_set_id, version, rules, published_by, published_by_name, published_role) VALUES ($1,$2,$3,$4,$5,$6)`,
      [s.id, version, normalizeRules(s.draft), me.id, me.full_name, me.isHod ? "HOD" : "Thesis coordinator"]
    );
    res.json({ version });
  })
);

thesisCheckRouter.delete(
  "/staff/thesis/rule-sets/:id",
  ah(async (req, res) => {
    const me = await staffContext(req);
    if (!me.canManage) throw bad(403, "Only the HOD or the thesis coordinator can remove thesis rules.");
    const s = await loadSet(req.params.id, me.department_id);
    await pool.query("UPDATE thesis_rule_sets SET archived = true WHERE id = $1", [s.id]);
    res.json({ ok: true });
  })
);

thesisCheckRouter.get(
  "/staff/thesis/rule-sets/:id/pdf",
  ah(async (req, res) => {
    const me = await staffContext(req);
    const s = await loadSet(req.params.id, me.department_id);
    const draft = req.query.draft === "1" && me.canManage;
    if (!draft && !s.latest) throw bad(404, "These rules haven't been published yet.");
    const buf = await rulesPdf({
      rules: normalizeRules(draft ? s.draft : s.latest.rules),
      institution: me.institution_name,
      department: me.department_name,
      label: s.label,
      version: s.latest?.version,
      approvedBy: s.latest ? `${s.latest.published_by_name} (${s.latest.published_role})` : null,
      approvedAt: s.latest?.published_at,
      logo: await logoOf(me),
      draft,
    });
    sendPdf(res, buf, `${s.label} rules${draft ? " (draft)" : ` v${s.latest.version}`}.pdf`);
  })
);

// ---------------------------------------------------------------- staff: check a file (e.g. a supervisor)
thesisCheckRouter.post(
  "/staff/thesis/check",
  upload.single("file"),
  ah(async (req, res) => {
    const me = await staffContext(req);
    if (!me.department_id) throw bad(400, "You aren't in a department yet.");
    const s = await loadSet(req.body?.ruleSetId, me.department_id);
    if (!s.latest) throw bad(400, "These rules haven't been published yet.");
    res.json(await runAndSave({ req, ctx: me, version: s.latest, who: { institutionId: req.staff.institutionId, staffId: me.id } }));
  })
);
thesisCheckRouter.get(
  "/staff/thesis/checks/:id",
  ah(async (req, res) => {
    const c = await checkRow(req.params.id, "staff_id", req.staff.staffId);
    res.json({ id: c.id, fileName: c.file_name, createdAt: c.created_at, label: c.label, version: c.version, ruleSetId: c.rule_set_id, report: c.report });
  })
);
thesisCheckRouter.get(
  "/staff/thesis/checks/:id/pdf",
  ah(async (req, res) => {
    const me = await staffContext(req);
    const c = await checkRow(req.params.id, "staff_id", me.id);
    const buf = await reportPdf({ report: c.report, institution: me.institution_name, department: me.department_name, label: c.label, version: c.version, student: me.full_name, fileName: c.file_name, logo: await logoOf(me) });
    sendPdf(res, buf, `Format check - ${c.file_name.replace(/\.docx$/i, "")}.pdf`);
  })
);

// ---------------------------------------------------------------- students
thesisCheckRouter.get(
  "/student/thesis/overview",
  ah(async (req, res) => {
    const me = await studentContext(req);
    if (!me.department_id) return res.json({ department: null, sets: [], history: await history("student_id", me.id) });
    const sets = (await listSets(me.department_id, true)).map(setSummary);
    const mine = sets.find((s) => s.programmeId && s.programmeId === me.programme_id);
    res.json({ department: { name: me.department_name, institution: me.institution_name }, sets, defaultSetId: mine?.id || sets[0]?.id || null, history: await history("student_id", me.id) });
  })
);
thesisCheckRouter.get(
  "/student/thesis/rule-sets/:id/pdf",
  ah(async (req, res) => {
    const me = await studentContext(req);
    if (!me.department_id) throw bad(404, "These rules weren't found.");
    const s = await loadSet(req.params.id, me.department_id);
    if (!s.latest) throw bad(404, "These rules haven't been published yet.");
    const buf = await rulesPdf({
      rules: normalizeRules(s.latest.rules),
      institution: me.institution_name,
      department: me.department_name,
      label: s.label,
      version: s.latest.version,
      approvedBy: `${s.latest.published_by_name} (${s.latest.published_role})`,
      approvedAt: s.latest.published_at,
      logo: await logoOf(me),
    });
    sendPdf(res, buf, `${s.label} rules v${s.latest.version}.pdf`);
  })
);
thesisCheckRouter.post(
  "/student/thesis/check",
  upload.single("file"),
  ah(async (req, res) => {
    const me = await studentContext(req);
    if (!me.department_id) throw bad(400, "Your account isn't linked to a department yet. Ask your department to add you.");
    const s = await loadSet(req.body?.ruleSetId, me.department_id);
    if (!s.latest) throw bad(400, "These rules haven't been published yet.");
    res.json(await runAndSave({ req, ctx: me, version: s.latest, who: { institutionId: req.student.institutionId, studentId: me.id } }));
  })
);
thesisCheckRouter.get(
  "/student/thesis/checks/:id",
  ah(async (req, res) => {
    const c = await checkRow(req.params.id, "student_id", req.student.studentId);
    res.json({ id: c.id, fileName: c.file_name, createdAt: c.created_at, label: c.label, version: c.version, ruleSetId: c.rule_set_id, report: c.report, ...finalInfo(c) });
  })
);
thesisCheckRouter.get(
  "/student/thesis/checks/:id/pdf",
  ah(async (req, res) => {
    const me = await studentContext(req);
    const c = await checkRow(req.params.id, "student_id", me.id);
    const buf = await reportPdf({ report: c.report, institution: me.institution_name, department: me.department_name, label: c.label, version: c.version, student: `${me.full_name} (${me.matric_number})`, fileName: c.file_name, logo: await logoOf(me) });
    sendPdf(res, buf, `Format check - ${c.file_name.replace(/\.docx$/i, "")}.pdf`);
  })
);

// ---------------------------------------------------------------- final submissions
// The student marks a check as their final submission. It must have nothing left to "must fix". A newer final
// submission replaces an older one for the same rules (and clears any review of the older one).
thesisCheckRouter.post(
  "/student/thesis/checks/:id/final",
  ah(async (req, res) => {
    const me = await studentContext(req);
    const c = await checkRow(req.params.id, "student_id", me.id);
    if (c.must_count > 0) throw bad(400, `Fix the ${c.must_count} must-fix ${c.must_count === 1 ? "item" : "items"} first, then check the file again.`);
    if (c.final_at) return res.json({ ok: true, finalAt: c.final_at });
    await pool.query(
      `UPDATE thesis_checks SET final_at = NULL, review_status = NULL, review_note = NULL, reviewed_by = NULL, reviewed_by_name = NULL, reviewed_at = NULL
       WHERE student_id = $1 AND final_at IS NOT NULL AND rule_version_id IN (SELECT id FROM thesis_rule_versions WHERE rule_set_id = $2)`,
      [me.id, c.rule_set_id]
    );
    const r = await pool.query("UPDATE thesis_checks SET final_at = now(), department_id = COALESCE(department_id, $2) WHERE id = $1 RETURNING final_at", [c.id, me.department_id]);
    res.json({ ok: true, finalAt: r.rows[0].final_at });
  })
);

async function coordinatorContext(req) {
  const me = await staffContext(req);
  if (!me.canManage) throw bad(403, "Only the HOD or the thesis coordinator can see final submissions.");
  return me;
}
async function submissionRow(id, departmentId) {
  if (!UUID.test(id || "")) throw bad(404, "This submission wasn't found.");
  const r = await pool.query(
    `SELECT c.*, v.version, rs.label, rs.id AS rule_set_id, st.full_name AS student_name, st.matric_number
     FROM thesis_checks c JOIN thesis_rule_versions v ON v.id = c.rule_version_id JOIN thesis_rule_sets rs ON rs.id = v.rule_set_id
     JOIN students st ON st.id = c.student_id
     WHERE c.id = $1 AND c.final_at IS NOT NULL AND rs.department_id = $2`,
    [id, departmentId]
  );
  if (!r.rows[0]) throw bad(404, "This submission wasn't found.");
  return r.rows[0];
}
const submissionSummary = (c) => ({
  id: c.id,
  student: c.student_name,
  matric: c.matric_number,
  label: c.label,
  version: c.version,
  ruleSetId: c.rule_set_id,
  fileName: c.file_name,
  score: c.score,
  must: c.must_count,
  format: c.format_count,
  advice: c.advice_count,
  checkedAt: c.created_at,
  ...finalInfo(c),
});

thesisCheckRouter.get(
  "/staff/thesis/submissions",
  ah(async (req, res) => {
    const me = await coordinatorContext(req);
    const r = await pool.query(
      `SELECT c.*, v.version, rs.label, rs.id AS rule_set_id, st.full_name AS student_name, st.matric_number
       FROM thesis_checks c JOIN thesis_rule_versions v ON v.id = c.rule_version_id JOIN thesis_rule_sets rs ON rs.id = v.rule_set_id
       JOIN students st ON st.id = c.student_id
       WHERE c.final_at IS NOT NULL AND rs.department_id = $1 ORDER BY (c.review_status IS NULL) DESC, c.final_at DESC LIMIT 300`,
      [me.department_id]
    );
    res.json({ submissions: r.rows.map(submissionSummary) });
  })
);
thesisCheckRouter.get(
  "/staff/thesis/submissions/:id",
  ah(async (req, res) => {
    const me = await coordinatorContext(req);
    const c = await submissionRow(req.params.id, me.department_id);
    res.json({ ...submissionSummary(c), report: c.report });
  })
);
thesisCheckRouter.get(
  "/staff/thesis/submissions/:id/pdf",
  ah(async (req, res) => {
    const me = await coordinatorContext(req);
    const c = await submissionRow(req.params.id, me.department_id);
    const buf = await reportPdf({ report: c.report, institution: me.institution_name, department: me.department_name, label: c.label, version: c.version, student: `${c.student_name} (${c.matric_number})`, fileName: c.file_name, logo: await logoOf(me) });
    sendPdf(res, buf, `Format check - ${c.student_name}.pdf`);
  })
);
// The coordinator uploads the copy the student handed in. Same fingerprint = the very file that was checked.
// A different file is checked afresh against the same rules, so the coordinator sees whether it still passes.
thesisCheckRouter.post(
  "/staff/thesis/submissions/:id/verify",
  upload.single("file"),
  ah(async (req, res) => {
    const me = await coordinatorContext(req);
    const c = await submissionRow(req.params.id, me.department_id);
    if (!req.file) throw bad(400, "Choose the Word (.docx) file the student handed in.");
    const hash = crypto.createHash("sha256").update(req.file.buffer).digest("hex");
    if (c.file_hash && hash === c.file_hash) return res.json({ same: true });
    const model = await readUpload(req);
    const v = await pool.query("SELECT rules FROM thesis_rule_versions WHERE id = $1", [c.rule_version_id]);
    const report = checkThesis(model, normalizeRules(v.rows[0].rules));
    res.json({ same: false, report, fileName: String(req.file.originalname || "").slice(0, 200) });
  })
);
thesisCheckRouter.post(
  "/staff/thesis/submissions/:id/review",
  ah(async (req, res) => {
    const me = await coordinatorContext(req);
    const c = await submissionRow(req.params.id, me.department_id);
    const status = req.body?.status;
    if (!["confirmed", "returned", "clear"].includes(status)) throw bad(400, "Choose confirm or return.");
    const note = String(req.body?.note || "").trim().slice(0, 1000);
    if (status === "returned" && !note) throw bad(400, "Say what the student needs to change.");
    if (status === "clear") await pool.query("UPDATE thesis_checks SET review_status = NULL, review_note = NULL, reviewed_by = NULL, reviewed_by_name = NULL, reviewed_at = NULL WHERE id = $1", [c.id]);
    else
      await pool.query("UPDATE thesis_checks SET review_status = $1, review_note = $2, reviewed_by = $3, reviewed_by_name = $4, reviewed_at = now() WHERE id = $5", [status, note || null, me.id, `${me.full_name} (${me.isHod ? "HOD" : "Thesis coordinator"})`, c.id]);
    res.json({ ok: true });
  })
);

// ---------------------------------------------------------------- automatic fix (package 2)
// The student (or staff member) chooses the same Word file again: nothing is stored, so its fingerprint must match
// the checked file. Varsitor writes a corrected copy (formatting only, or as tracked changes), checks the copy,
// saves that check, and sends the copy back. The new check's id comes in the X-Thesis-Check header.
async function fixRoute(req, res, ownerCol, ownerId, ctx, who) {
  const c = await checkRow(req.params.id, ownerCol, ownerId);
  if (!req.file) throw bad(400, "Choose the Word file you checked.");
  const hash = crypto.createHash("sha256").update(req.file.buffer).digest("hex");
  if (c.file_hash && hash !== c.file_hash) throw bad(400, `This isn't the file you checked ("${c.file_name}"). Choose that file, or check this one first.`);
  let groups = FIX_GROUPS;
  try {
    if (req.body?.groups) groups = JSON.parse(req.body.groups).filter((g) => FIX_GROUPS.includes(g));
  } catch {
    /* all groups */
  }
  const tracked = req.body?.tracked === "1" || req.body?.tracked === "true";
  const v = await pool.query("SELECT id, version, rules FROM thesis_rule_versions WHERE id = $1", [c.rule_version_id]);
  const model = await readUpload(req);
  const { buffer, done, notes } = await fixDocx(model, normalizeRules(v.rows[0].rules), { groups, tracked });
  const name = c.file_name.replace(/(_formatted)?\.docx$/i, "") + "_formatted.docx";
  const saved = await runAndSave({ req, ctx, version: v.rows[0], who, buffer, name });
  res.setHeader("Access-Control-Expose-Headers", "X-Thesis-Check, X-Thesis-Fixed, Content-Disposition");
  res.setHeader("X-Thesis-Check", saved.id);
  res.setHeader("X-Thesis-Fixed", encodeURIComponent(JSON.stringify({ done, notes })));
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  res.setHeader("Content-Disposition", `attachment; filename="${name.replace(/[^\w.\- ]+/g, "")}"`);
  res.send(buffer);
}
thesisCheckRouter.post(
  "/student/thesis/checks/:id/fix",
  upload.single("file"),
  ah(async (req, res) => {
    const me = await studentContext(req);
    await fixRoute(req, res, "student_id", me.id, me, { institutionId: req.student.institutionId, studentId: me.id });
  })
);
thesisCheckRouter.post(
  "/staff/thesis/checks/:id/fix",
  upload.single("file"),
  ah(async (req, res) => {
    const me = await staffContext(req);
    await fixRoute(req, res, "staff_id", me.id, me, { institutionId: req.staff.institutionId, staffId: me.id });
  })
);

// ---------------------------------------------------------------- compliance certificate
// Ready once the final submission is confirmed and nothing is left to must-fix. The code (TC-XXXX-XXXX) is made the
// first time it is downloaded and kept. The public page /verify/<code> shows whether it is still valid: it stops
// being valid if the coordinator undoes the confirmation or the student submits a newer final version.
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = () => {
  const s = [...crypto.randomBytes(8)].map((x) => CODE_CHARS[x % CODE_CHARS.length]).join("");
  return `TC-${s.slice(0, 4)}-${s.slice(4)}`;
};
function appBase(req) {
  const o = String(req.query.origin || "");
  if (/^https?:\/\/[\w.\-:]+$/i.test(o)) return o.replace(/\/$/, "");
  return ((process.env.CLIENT_URL || process.env.CORS_ORIGIN || "").split(",")[0] || "").trim().replace(/\/$/, "") || "https://varsitor.com";
}
const certificateReady = (c) => !!(c.final_at && c.review_status === "confirmed" && c.must_count === 0);
async function certificateFor(req, res, c, ctx) {
  if (!certificateReady(c)) throw bad(400, "The certificate is ready once your final submission has been confirmed by the thesis coordinator.");
  let code = c.certificate_code;
  let issued = c.certificate_issued_at;
  for (let k = 0; k < 5 && !code; k++) {
    const r = await pool
      .query("UPDATE thesis_checks SET certificate_code = $1, certificate_issued_at = now() WHERE id = $2 AND certificate_code IS NULL RETURNING certificate_code, certificate_issued_at", [newCode(), c.id])
      .catch(() => ({ rows: [] }));
    if (r.rows[0]) (code = r.rows[0].certificate_code), (issued = r.rows[0].certificate_issued_at);
  }
  if (!code) throw bad(500, "The certificate couldn't be made. Try again.");
  const v = await pool.query("SELECT rules FROM thesis_rule_versions WHERE id = $1", [c.rule_version_id]);
  const buf = await certificatePdf({
    institution: ctx.institution_name,
    department: ctx.department_name,
    logo: await logoOf(ctx),
    work: normalizeRules(v.rows[0]?.rules).terms.work,
    title: c.report?.stats?.title || null,
    student: c.student_name,
    matric: c.matric_number,
    label: c.label,
    version: c.version,
    score: c.score,
    confirmedBy: c.reviewed_by_name,
    confirmedAt: c.reviewed_at,
    hash: c.file_hash || "",
    code,
    verifyUrl: `${appBase(req)}/verify/${code}`,
    issuedAt: issued,
  });
  sendPdf(res, buf, `Certificate ${code}.pdf`);
}
thesisCheckRouter.get(
  "/student/thesis/checks/:id/certificate",
  ah(async (req, res) => {
    const me = await studentContext(req);
    const c = await checkRow(req.params.id, "student_id", me.id);
    await certificateFor(req, res, { ...c, student_name: me.full_name, matric_number: me.matric_number }, me);
  })
);
thesisCheckRouter.get(
  "/staff/thesis/submissions/:id/certificate",
  ah(async (req, res) => {
    const me = await coordinatorContext(req);
    const c = await submissionRow(req.params.id, me.department_id);
    await certificateFor(req, res, c, me);
  })
);
// Public: anyone with the code can check a certificate. Shows only what is printed on it: no marks, no files.
thesisCheckRouter.get(
  "/thesis/verify/:code",
  ah(async (req, res) => {
    await ensureThesisTables();
    const code = String(req.params.code || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 20);
    const r = await pool.query(
      `SELECT c.final_at, c.review_status, c.must_count, c.certificate_issued_at, c.report->'stats'->>'title' AS title, st.full_name,
              rs.label, v.version, v.rules->'terms'->>'work' AS work, d.name AS department, i.name AS institution
       FROM thesis_checks c JOIN students st ON st.id = c.student_id
       JOIN thesis_rule_versions v ON v.id = c.rule_version_id JOIN thesis_rule_sets rs ON rs.id = v.rule_set_id
       JOIN departments d ON d.id = rs.department_id JOIN institutions i ON i.id = c.institution_id
       WHERE c.certificate_code = $1`,
      [code]
    );
    const c = r.rows[0];
    if (!c) return res.status(404).json({ found: false });
    res.json({
      found: true,
      valid: certificateReady(c),
      code,
      student: c.full_name,
      title: c.title,
      work: c.work || "thesis",
      rules: `${c.label}, version ${c.version}`,
      department: c.department,
      institution: c.institution,
      issuedAt: c.certificate_issued_at,
    });
  })
);
