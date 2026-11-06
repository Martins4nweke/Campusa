// Course registration form (2026-11-02). A student prints a form listing the courses they are registered for this
// semester, each with its course coordinator (and the coordinator's signature, when they have uploaded one), sends it to
// their HOD for stamping, and downloads the stamped form from their portal once the HOD signs it with the department seal.
// Per-route auth (requireStudent / requireStaff), so this router is safe to mount early.
import { Router } from "express";
import multer from "multer";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { pool } from "../db/pool.js";
import { requireStaff, requireStudent } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { institutionAssets } from "../lib/storage.js";
import { ensureStandingColumns, examLabel } from "../lib/studentStanding.js";
import { loadCurrentPeriod } from "../lib/backRegPolicy.js";
import { recordActivity } from "../lib/auditLog.js";
import { ensureCarryoverSchema } from "../lib/carryoverSchema.js";
import { properName } from "../lib/nameCase.js";

export const courseRegFormRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } });

let ready = null;
function ensureTables() {
  ready ??= (async () => {
    await ensureStandingColumns();
    await pool.query("ALTER TABLE staff ADD COLUMN IF NOT EXISTS signature_key TEXT");
    await pool.query("ALTER TABLE students ADD COLUMN IF NOT EXISTS surname TEXT");
    await pool.query("ALTER TABLE students ADD COLUMN IF NOT EXISTS other_names TEXT");
    await pool.query(`CREATE TABLE IF NOT EXISTS course_reg_forms (
      id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      institution_id      UUID NOT NULL,
      student_id          UUID NOT NULL,
      department_id       UUID,
      academic_session_id UUID NOT NULL,
      term                TEXT NOT NULL,
      status              TEXT NOT NULL DEFAULT 'pending_hod',
      courses             JSONB NOT NULL DEFAULT '[]',
      hod_staff_id        UUID,
      hod_name            TEXT,
      seal_key            TEXT,
      note                TEXT,
      requested_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
      stamped_at          TIMESTAMPTZ,
      UNIQUE (student_id, academic_session_id, term)
    )`);
    // the HOD's own signature, kept with the form when they sign (2026-11-07: the HOD signs as well as stamps)
    await pool.query("ALTER TABLE course_reg_forms ADD COLUMN IF NOT EXISTS hod_signature_key TEXT");
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

// ---- Staff signature (a coordinator's signature image, shown on the forms of their courses) ----
courseRegFormRouter.get("/staff/me/signature", requireStaff, ah(async (req, res) => {
  await ensureTables();
  const r = (await pool.query("SELECT signature_key FROM staff WHERE id = $1", [req.staff.staffId])).rows[0];
  res.json({ signature: r?.signature_key ? { url: await institutionAssets.signedUrl(r.signature_key) } : null });
}));
courseRegFormRouter.post("/staff/me/signature", requireStaff, upload.single("file"), ah(async (req, res) => {
  await ensureTables();
  if (!req.file) return res.status(400).json({ error: "Choose an image of your signature." });
  if (!/^image\/(png|jpeg)$/.test(req.file.mimetype)) return res.status(400).json({ error: "Only PNG or JPEG images are accepted." });
  const key = `staff-signature/${req.staff.staffId}.${req.file.mimetype === "image/png" ? "png" : "jpg"}`;
  try {
    await institutionAssets.uploadBuffer(key, req.file.buffer, req.file.mimetype);
  } catch (err) {
    return res.status(err.status || 502).json({ error: `Could not save the signature: ${err.message}` });
  }
  await pool.query("UPDATE staff SET signature_key = $2 WHERE id = $1", [req.staff.staffId, key]);
  forgetImage(key); // forms show the new signature at once
  res.json({ signature: { url: await institutionAssets.signedUrl(key) } });
}));
courseRegFormRouter.delete("/staff/me/signature", requireStaff, ah(async (req, res) => {
  await ensureTables();
  const r = (await pool.query("SELECT signature_key FROM staff WHERE id = $1", [req.staff.staffId])).rows[0];
  if (r?.signature_key) await institutionAssets.removeObject(r.signature_key).catch(() => {});
  forgetImage(r?.signature_key);
  await pool.query("UPDATE staff SET signature_key = NULL WHERE id = $1", [req.staff.staffId]);
  res.json({ removed: true });
}));

// ---- Building a form ----
async function studentBlock(studentId) {
  return (
    await pool.query(
      `SELECT s.id, s.institution_id, s.full_name, s.surname, s.other_names, s.matric_number, s.current_level, s.professional_stage,
              s.department_id, d.name AS department_name, p.name AS programme_name, p.exam_name, st.name AS stream_name
         FROM students s LEFT JOIN departments d ON d.id = s.department_id LEFT JOIN programmes p ON p.id = s.programme_id
         LEFT JOIN programme_streams st ON st.id = s.stream_id WHERE s.id = $1`,
      [studentId]
    )
  ).rows[0];
}
async function registeredCourses(student, period) {
  await ensureCarryoverSchema();
  const r = await pool.query(
    `SELECT c.code, c.title, c.credit_units, c.course_status, c.coordinator_id, sf.full_name AS coordinator, sf.signature_key
       FROM courses c JOIN course_roster r ON r.course_id = c.id
       LEFT JOIN staff sf ON sf.id = c.coordinator_id
      WHERE c.institution_id = $1 AND r.matric_number = $2 AND r.registered_at IS NOT NULL AND r.archived_at IS NULL AND c.archived_at IS NULL
        AND c.academic_session_id = $3 AND lower(c.term) = lower($4)
      ORDER BY (c.course_status = 'E'), c.code`,
    [student.institution_id, student.matric_number, period.sessionId, period.term]
  );
  return r.rows.map((x) => ({ code: x.code, title: x.title, units: x.credit_units ?? null, status: x.course_status === "E" ? "E" : "C", coordinator: x.coordinator || null, coordinatorId: x.coordinator_id || null, sigKey: x.signature_key || null }));
}
const displayName = (s) => properName(s.surname ? `${s.surname} ${s.other_names || ""}` : s.full_name);

const clean = (t) => String(t ?? "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/[^\n\x20-\x7E\xA0-\xFF]/g, "?");
// Images on the form (signatures, letterhead, seal) are kept in memory for 10 minutes, so a form with ten courses by
// the same coordinator downloads that signature once, not ten times (2026-11-05). A new upload or removal clears it.
const imageCache = new Map(); // key -> { at, bytes }
const IMAGE_TTL_MS = 10 * 60 * 1000;
function forgetImage(key) { if (key) imageCache.delete(key); }
async function imageBytes(key) {
  // Only signatures are kept between forms (they repeat on every form; this file clears them on upload/removal).
  // A letterhead or seal is fetched fresh for each form, so a replaced one shows straight away.
  if (!key.startsWith("staff-signature/")) return new Uint8Array(await institutionAssets.downloadObject(key));
  const hit = imageCache.get(key);
  if (hit && Date.now() - hit.at < IMAGE_TTL_MS) return hit.bytes;
  const bytes = new Uint8Array(await institutionAssets.downloadObject(key));
  imageCache.set(key, { at: Date.now(), bytes });
  if (imageCache.size > 500) imageCache.delete(imageCache.keys().next().value);
  return bytes;
}
// Within one PDF, each image is embedded once and reused.
function embedder(pdf) {
  const done = new Map();
  return (key) => {
    if (!key) return Promise.resolve(null);
    if (!done.has(key)) {
      done.set(key, imageBytes(key)
        .then((bytes) => (/\.png$/i.test(key) ? pdf.embedPng(bytes) : pdf.embedJpg(bytes)))
        .catch(() => null));
    }
    return done.get(key);
  };
}

// The form (2026-11-05 layout): every cell is fitted by its measured width (no overlaps), long titles wrap to two
// lines, a long course list continues on the next page with the table heading repeated, and the totals and
// signature blocks always sit clear of the table.
export async function buildPdf({ student, institution, period, courses, form }) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const embed = embedder(pdf);
  // Fetch every image the form needs at the same time, before drawing.
  await Promise.all([institution.letterhead_key, form?.seal_key, form?.hod_signature_key, ...courses.map((c) => c.sigKey)].filter(Boolean).map((k) => embed(k)));
  const W = 595, H = 842, M = 40, BOTTOM = 50;
  const ink = rgb(0.1, 0.1, 0.12), soft = rgb(0.4, 0.42, 0.45), rule = rgb(0.78, 0.8, 0.8), band = rgb(0.91, 0.94, 0.91);
  let page = pdf.addPage([W, H]);
  const pages = [page];
  let y = H - M;
  const text = (t, x, yy, size = 10, f = font, color = ink) => page.drawText(clean(t), { x, y: yy, size, font: f, color });
  const width = (t, f, size) => f.widthOfTextAtSize(clean(t), size);
  // Shorten to fit a width, with "..." only when needed.
  const fit = (t, f, size, maxW) => {
    let s = clean(String(t ?? ""));
    if (width(s, f, size) <= maxW) return s;
    while (s.length > 1 && width(`${s}...`, f, size) > maxW) s = s.slice(0, -1);
    return `${s.trimEnd()}...`;
  };
  // Wrap into at most `lines` lines; the last one is shortened if the text is still longer.
  const wrap = (t, f, size, maxW, lines = 2) => {
    const words = clean(String(t ?? "")).split(/\s+/).filter(Boolean);
    const out = [];
    let cur = "";
    for (let i = 0; i < words.length; i++) {
      const next = cur ? `${cur} ${words[i]}` : words[i];
      if (width(next, f, size) <= maxW) { cur = next; continue; }
      if (out.length === lines - 1) { out.push(fit(`${cur} ${words.slice(i).join(" ")}`.trim(), f, size, maxW)); return out; }
      out.push(cur ? cur : fit(words[i], f, size, maxW));
      cur = cur ? words[i] : "";
    }
    if (cur) out.push(cur);
    return out.length ? out : [""];
  };

  // ---- heading ----
  const letter = await embed(institution.letterhead_key);
  if (letter) {
    const sc = Math.min((W - 2 * M) / letter.width, 70 / letter.height);
    page.drawImage(letter, { x: M, y: y - letter.height * sc, width: letter.width * sc, height: letter.height * sc });
    y -= letter.height * sc + 12;
  } else {
    const lines = wrap(institution.name, bold, 15, W - 2 * M, 2);
    for (const l of lines) { text(l, M, y - 14, 15, bold); y -= 19; }
    y -= 8;
  }
  text("COURSE REGISTRATION FORM", M, y - 8, 13, bold);
  y -= 28;

  // ---- student details: the value column starts after the widest label ----
  const details = [
    ["Name", displayName(student)],
    ["Matric number", student.matric_number],
    ["Department", student.department_name],
    ["Programme", student.programme_name],
    ["Level of study", [student.current_level ? `${student.current_level} level` : "", student.stream_name].filter(Boolean).join(" - ")],
  ];
  const prof = examLabel(student.professional_stage, student.exam_name); // professional programmes only (DPT, MBBS ...)
  if (prof) details.push(["Professional exam", prof]);
  details.push(["Academic year / semester", `${period.sessionName || ""} ${period.term || ""}`.trim()]);
  const labelW = Math.max(...details.map(([l]) => width(l, bold, 9))) + 14;
  for (const [label, value] of details) {
    text(label, M, y, 9, bold, soft);
    text(fit(value || "-", font, 10, W - 2 * M - labelW), M + labelW, y, 10);
    y -= 15;
  }
  y -= 10;

  // ---- table ----
  // C/E column (2026-11-05): C = compulsory, E = elective. Forms stamped before it existed show "-".
  const cols = [
    { t: "S/N", w: 26 }, { t: "Code", w: 84 }, { t: "Course title", w: 168 }, { t: "C/E", w: 26 },
    { t: "Units", w: 30 }, { t: "Lecturer", w: 90 }, { t: "Signature", w: 91 },
  ];
  const PAD = 4, ROW = 30;
  const head = () => {
    page.drawRectangle({ x: M, y: y - 6, width: W - 2 * M, height: 18, color: band });
    let x = M;
    for (const c of cols) { text(c.t, x + PAD, y, 8.5, bold); x += c.w; }
    y -= 8;
  };
  const newPage = () => {
    page = pdf.addPage([W, H]);
    pages.push(page);
    y = H - M;
    text(`${displayName(student)} - ${student.matric_number} (continued)`, M, y, 9, bold, soft);
    y -= 22;
    head();
  };
  head();
  let total = 0;
  let eUnits = 0;
  let n = 0;
  for (const c of courses) {
    if (y - ROW < BOTTOM) newPage();
    n++;
    total += Number(c.units) || 0;
    if (c.status === "E") eUnits += Number(c.units) || 0;
    const top = y;
    y -= ROW;
    const mid = top - ROW / 2 - 3; // baseline for a single centred line
    let x = M;
    text(String(n), x + PAD, mid, 9); x += cols[0].w;
    // Code: shrink a little before shortening, so long codes like DUFUHS-PST 402 stay whole.
    const codeSize = width(c.code, font, 9) <= cols[1].w - 2 * PAD ? 9 : 8;
    text(fit(c.code, font, codeSize, cols[1].w - 2 * PAD), x + PAD, mid, codeSize); x += cols[1].w;
    const tl = wrap(c.title, font, 8.5, cols[2].w - 2 * PAD, 2);
    tl.forEach((l, i) => text(l, x + PAD, tl.length === 1 ? mid : top - 12 - i * 10, 8.5));
    x += cols[2].w;
    text(c.status || "-", x + PAD + 4, mid, 9); x += cols[3].w;
    text(String(c.units ?? ""), x + PAD + 4, mid, 9); x += cols[4].w;
    const ll = wrap(c.coordinator || "-", font, 8, cols[5].w - 2 * PAD, 2);
    ll.forEach((l, i) => text(l, x + PAD, ll.length === 1 ? mid : top - 12 - i * 10, 8));
    x += cols[5].w;
    const sig = await embed(c.sigKey);
    if (sig) {
      const sc = Math.min((cols[6].w - 2 * PAD) / sig.width, (ROW - 6) / sig.height);
      page.drawImage(sig, { x: x + PAD, y: top - ROW + 3 + (ROW - 6 - sig.height * sc) / 2, width: sig.width * sc, height: sig.height * sc });
    }
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.4, color: rule });
  }

  // ---- totals and signatures (moved to a new page if they would not fit) ----
  if (y - 170 < BOTTOM) { page = pdf.addPage([W, H]); pages.push(page); y = H - M; }
  y -= 16;
  const hasStatus = courses.some((c) => c.status);
  text(`Total units: ${total}${hasStatus ? `   (compulsory ${total - eUnits}, elective ${eUnits})` : ""}`, M, y, 10, bold);
  if (hasStatus) { const k = "C = compulsory, E = elective"; text(k, W - M - width(k, font, 8), y, 8, font, soft); }
  y -= 46;
  text("Student's signature: ______________________      Date: ______________", M, y, 10);
  y -= 44;
  text("Head of Department", M, y, 9, bold);
  if (form?.status === "stamped") {
    text(`Signed by ${form.hod_name || ""} on ${new Date(form.stamped_at).toLocaleDateString("en-GB")}`, M, y - 14, 10);
    const seal = await embed(form.seal_key);
    if (seal) {
      const sc = Math.min(110 / seal.width, 110 / seal.height);
      page.drawImage(seal, { x: M + 260, y: y - seal.height * sc + 20, width: seal.width * sc, height: seal.height * sc });
    }
    // the HOD's signature (forms signed from 7 Nov 2026 on; earlier ones have the name and seal only)
    const hodSig = await embed(form.hod_signature_key);
    let below = 32;
    if (hodSig) {
      text("Signature:", M, y - 40, 10);
      const sc = Math.min(160 / hodSig.width, 34 / hodSig.height);
      page.drawImage(hodSig, { x: M + 62, y: y - 50, width: hodSig.width * sc, height: hodSig.height * sc });
      below = 68;
    }
    text("STAMPED - this form is approved by the department.", M, y - below, 10, bold, rgb(0.1, 0.4, 0.2));
  } else {
    text("Name and signature: ______________________      Date: ______________", M, y - 14, 10);
    text("Not yet stamped. Send it to your HOD from your portal to have it stamped.", M, y - 34, 9, font, rgb(0.6, 0.2, 0.2));
  }
  if (pages.length > 1) pages.forEach((p, i) => p.drawText(`Page ${i + 1} of ${pages.length}`, { x: W - M - 60, y: 24, size: 8, font, color: soft }));
  return Buffer.from(await pdf.save());
}

async function context(req) {
  await ensureTables();
  const student = await studentBlock(req.student.studentId);
  if (!student) return { error: "Student not found." };
  const period = await loadCurrentPeriod(student.institution_id);
  if (!period) return { error: "The department has not set the current semester yet." };
  period.sessionName = (await pool.query("SELECT name FROM academic_sessions WHERE id = $1", [period.sessionId])).rows[0]?.name || "";
  const institution = (await pool.query("SELECT name, letterhead_key FROM institutions WHERE id = $1", [student.institution_id])).rows[0];
  const form = (await pool.query("SELECT * FROM course_reg_forms WHERE student_id = $1 AND academic_session_id = $2 AND term = $3", [student.id, period.sessionId, period.term])).rows[0] || null;
  return { student, period, institution, form };
}

// ---- Student side ----
courseRegFormRouter.get("/student/reg-form", requireStudent, ah(async (req, res) => {
  const c = await context(req);
  if (c.error) return res.json({ unavailable: c.error });
  const live = await registeredCourses(c.student, c.period);
  const courses = c.form?.status === "stamped" ? c.form.courses : live;
  res.json({
    period: { session: c.period.sessionName, term: c.period.term },
    courses: courses.map((x) => ({ code: x.code, title: x.title, units: x.units, status: x.status || null, coordinator: x.coordinator, signed: !!x.sigKey })),
    form: c.form ? { status: c.form.status, requestedAt: c.form.requested_at, stampedAt: c.form.stamped_at, note: c.form.note } : null,
    ready: !!c.student.department_id && live.length > 0,
    missing: !c.student.department_id ? "Your department is not set yet. Please ask your department." : live.length === 0 ? "Register your courses for this semester first." : null,
  });
}));
courseRegFormRouter.get("/student/reg-form/pdf", requireStudent, ah(async (req, res) => {
  const c = await context(req);
  if (c.error) return res.status(400).json({ error: c.error });
  const live = await registeredCourses(c.student, c.period);
  const courses = c.form?.status === "stamped" ? c.form.courses : live;
  if (!courses.length) return res.status(400).json({ error: "Register your courses for this semester first." });
  const pdf = await buildPdf({ student: c.student, institution: c.institution, period: c.period, courses, form: c.form });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `${req.query.download ? "attachment" : "inline"}; filename="course-registration-${c.student.matric_number.replace(/[^A-Za-z0-9]+/g, "-")}.pdf"`);
  res.send(pdf);
}));
courseRegFormRouter.post("/student/reg-form/request", requireStudent, ah(async (req, res) => {
  const c = await context(req);
  if (c.error) return res.status(400).json({ error: c.error });
  if (!c.student.department_id) return res.status(400).json({ error: "Your department is not set yet. Please ask your department." });
  if (c.form?.status === "stamped") return res.status(409).json({ error: "This form is already stamped. Download it from your portal." });
  const courses = await registeredCourses(c.student, c.period);
  if (!courses.length) return res.status(400).json({ error: "Register your courses for this semester first." });
  await pool.query(
    `INSERT INTO course_reg_forms (institution_id, student_id, department_id, academic_session_id, term, status, courses, note, requested_at)
     VALUES ($1,$2,$3,$4,$5,'pending_hod',$6,NULL,now())
     ON CONFLICT (student_id, academic_session_id, term)
     DO UPDATE SET status = 'pending_hod', courses = EXCLUDED.courses, note = NULL, department_id = EXCLUDED.department_id, requested_at = now()`,
    [c.student.institution_id, c.student.id, c.student.department_id, c.period.sessionId, c.period.term, JSON.stringify(courses)]
  );
  res.json({ ok: true });
}));

// ---- HOD side ----
async function headedDepartmentIds(staff) {
  return (await pool.query("SELECT id FROM departments WHERE head_staff_id = $1 AND institution_id = $2", [staff.staffId, staff.institutionId])).rows.map((r) => r.id);
}
courseRegFormRouter.get("/staff/hod/reg-forms", requireStaff, ah(async (req, res) => {
  await ensureTables();
  const depts = await headedDepartmentIds(req.staff);
  if (!depts.length) return res.json({ forms: [] });
  const r = await pool.query(
    `SELECT f.id, f.status, f.requested_at, f.stamped_at, f.courses, s.full_name, s.surname, s.other_names, s.matric_number, s.current_level, d.name AS department_name
       FROM course_reg_forms f JOIN students s ON s.id = f.student_id LEFT JOIN departments d ON d.id = f.department_id
      WHERE f.department_id = ANY($1::uuid[]) AND (f.status = 'pending_hod' OR f.stamped_at > now() - interval '14 days')
      ORDER BY (f.status = 'pending_hod') DESC, f.requested_at DESC LIMIT 300`,
    [depts]
  );
  res.json({ forms: r.rows.map((x) => ({ id: x.id, status: x.status, requestedAt: x.requested_at, stampedAt: x.stamped_at, name: displayName(x), matric: x.matric_number, level: x.current_level, department: x.department_name, courses: (x.courses || []).length })) });
}));
async function ownForm(req, res) {
  await ensureTables();
  const f = (await pool.query("SELECT * FROM course_reg_forms WHERE id = $1 AND institution_id = $2", [req.params.fid, req.staff.institutionId])).rows[0];
  if (!f) {
    res.status(404).json({ error: "Form not found." });
    return null;
  }
  const dep = (await pool.query("SELECT id, head_staff_id, seal_key FROM departments WHERE id = $1", [f.department_id])).rows[0];
  if (!dep || dep.head_staff_id !== req.staff.staffId) {
    res.status(403).json({ error: "You're not the head of this student's department." });
    return null;
  }
  return { f, dep };
}
courseRegFormRouter.post("/staff/hod/reg-forms/:fid/sign", requireStaff, ah(async (req, res) => {
  const o = await ownForm(req, res);
  if (!o) return;
  if (!o.dep.seal_key) return res.status(400).json({ error: "Upload the departmental seal first (HOD page, Settings tab), then sign." });
  const me = (await pool.query("SELECT full_name, signature_key FROM staff WHERE id = $1", [req.staff.staffId])).rows[0];
  if (!me?.signature_key) return res.status(400).json({ error: "Upload your signature first (HOD page, Settings tab, \"My signature\"), then sign." });
  await pool.query("UPDATE course_reg_forms SET status = 'stamped', hod_staff_id = $2, hod_name = $3, seal_key = $4, hod_signature_key = $5, stamped_at = now(), note = NULL WHERE id = $1", [o.f.id, req.staff.staffId, me?.full_name || "", o.dep.seal_key, me.signature_key]);
  await recordActivity({ institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: "hod", action: "regform.sign", entityType: "student", entityId: o.f.student_id, matricNumber: null, before: null, after: { formId: o.f.id } });
  res.json({ ok: true });
}));
courseRegFormRouter.post("/staff/hod/reg-forms/:fid/reject", requireStaff, ah(async (req, res) => {
  const o = await ownForm(req, res);
  if (!o) return;
  await pool.query("UPDATE course_reg_forms SET status = 'rejected', note = $2 WHERE id = $1", [o.f.id, String(req.body?.note || "").slice(0, 300) || "Please check your courses and send it again."]);
  res.json({ ok: true });
}));