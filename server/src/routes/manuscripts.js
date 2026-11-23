// Manuscript checker (2026-11-23), under Tools for staff and students.
//  1. Find the journal (OpenAlex, free). 2. Its requirements: saved ones, or read once from the author guidelines with
//  OpenAI (web search), or from guidelines text the person pastes; the person reviews them and can suggest corrections
//  for everyone (the platform admin approves). 3. Download the author-guide summary (PDF). 4. Upload the Word
//  manuscript: report, Fix (corrected copy; same file chosen again, nothing stored), pre-submission certificate.
// Same routes for staff (/staff/manuscripts/...) and students (/student/manuscripts/...).
import { Router } from "express";
import multer from "multer";
import crypto from "crypto";
import { pool } from "../db/pool.js";
import { requireStaff, requireStudent, requirePlatformAdmin } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { requireTool } from "../lib/toolLocks.js"; // platform admin can turn the tool off (2026-11-23)
import { readDocx, NotADocxError } from "../lib/thesis/docxRead.js";
import { fixDocx } from "../lib/thesis/fix.js";
import { normalizeRules } from "../lib/thesis/rules.js";
import { ensureJournalTables, REFRESH_DAYS, monthSpend, spendCap, setSpendCap } from "../lib/journals/store.js";
import { searchJournals, OpenAlexError, likeness } from "../lib/journals/openalex.js";

// Titles from the uploaded index lists, for spelling-forgiving name search (kept in memory for an hour).
let titles = { at: 0, list: [] };
async function listTitles() {
  if (Date.now() - titles.at < 3600000) return titles.list;
  await ensureJournalTables();
  const r = await pool.query("SELECT DISTINCT ON (lower(title)) title, issn FROM journal_index_lists WHERE title IS NOT NULL LIMIT 120000");
  titles = { at: Date.now(), list: r.rows };
  return titles.list;
}
import { readGuidelinesOnline, readGuidelinesText, checkIndexing, CapReachedError, AiUnavailableError } from "../lib/journals/openai.js";
import { findJournals, describe, saveIndexing, replaceList, normIssn, LISTS } from "../lib/journals/finder.js"; // journal finder (2026-11-23)
import * as XLSX from "xlsx";
import { normalizeRequirements, isClarivate } from "../lib/journals/requirements.js";
import { checkManuscript } from "../lib/journals/checkManuscript.js";
import { guidePdf, manuscriptReportPdf, manuscriptCertificatePdf } from "../lib/journals/pdf.js";

export const manuscriptsRouter = Router();
manuscriptsRouter.use("/staff/manuscripts", requireStaff, requireTool("manuscript"));
manuscriptsRouter.use("/student/manuscripts", requireStudent, requireTool("manuscript"));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 30 * 1024 * 1024 } });
const UUID = /^[0-9a-f-]{36}$/i;
const bad = (status, message) => Object.assign(new Error(message), { status });

async function ownerOf(req, kind) {
  await ensureJournalTables();
  if (kind === "staff") {
    const r = await pool.query("SELECT id, full_name, institution_id FROM staff WHERE id = $1", [req.staff.staffId]);
    if (!r.rows[0]) throw bad(401, "Sign in required.");
    return { kind, id: r.rows[0].id, name: r.rows[0].full_name, institutionId: r.rows[0].institution_id };
  }
  const r = await pool.query("SELECT id, full_name, matric_number, institution_id FROM students WHERE id = $1", [req.student.studentId]);
  if (!r.rows[0]) throw bad(401, "Sign in required.");
  return { kind, id: r.rows[0].id, name: r.rows[0].full_name, institutionId: r.rows[0].institution_id };
}

async function journalRow(id) {
  if (!UUID.test(id || "")) throw bad(404, "This journal wasn't found.");
  const r = await pool.query("SELECT * FROM journals WHERE id = $1", [id]);
  if (!r.rows[0]) throw bad(404, "This journal wasn't found.");
  return r.rows[0];
}
const journalOut = (j) => ({
  id: j.id,
  name: j.name,
  issn: j.issn,
  publisher: j.publisher,
  homepage: j.homepage,
  status: j.read_status,
  error: j.read_status === "failed" ? j.read_error : null,
  readAt: j.read_at,
  stale: !!j.read_at && Date.now() - new Date(j.read_at) > REFRESH_DAYS * 86400000,
  checks: j.checks_count,
  requirements: j.requirements ? normalizeRequirements(j.requirements) : null,
  impactFactorOk: j.requirements ? isClarivate(j.requirements.impactFactor) : false,
});

function sendFile(res, buf, name, type = "application/pdf") {
  res.setHeader("Access-Control-Expose-Headers", "Content-Disposition, X-Manuscript-Check, X-Manuscript-Fixed");
  res.setHeader("Content-Type", type);
  res.setHeader("Content-Disposition", `attachment; filename="${name.replace(/[^\w.\- ]+/g, "")}"`);
  res.send(buf);
}

async function readUpload(req) {
  if (!req.file) throw bad(400, "Choose a Word (.docx) file.");
  if (/\.pdf$/i.test(req.file.originalname)) throw bad(400, "PDFs can't be checked. Upload the Word (.docx) file.");
  if (/\.doc$/i.test(req.file.originalname)) throw bad(400, "This is an old Word (.doc) file. Save it as .docx first.");
  try {
    return await readDocx(req.file.buffer);
  } catch (err) {
    throw bad(400, err instanceof NotADocxError ? err.message : "This Word file couldn't be read. Save it again as .docx and try once more.");
  }
}

async function checkRow(id, owner) {
  if (!UUID.test(id || "")) throw bad(404, "This check wasn't found.");
  const r = await pool.query(
    "SELECT c.*, j.name AS journal_name, j.issn, j.read_at FROM manuscript_checks c JOIN journals j ON j.id = c.journal_id WHERE c.id = $1 AND c.owner_kind = $2 AND c.owner_id = $3",
    [id, owner.kind, owner.id]
  );
  if (!r.rows[0]) throw bad(404, "This check wasn't found.");
  return r.rows[0];
}
const checkOut = (c) => ({ id: c.id, journalId: c.journal_id, journal: c.journal_name, articleType: c.article_type, fileName: c.file_name, createdAt: c.created_at, score: c.score, must: c.must_count, report: c.report, certificate: c.must_count === 0 ? c.certificate_code || "ready" : null });

function both(method, path, ...handlers) {
  for (const kind of ["staff", "student"]) {
    const h = handlers.map((fn, k) => (k === handlers.length - 1 ? ah((req, res) => fn(req, res, kind)) : fn));
    manuscriptsRouter[method](`/${kind}/manuscripts${path}`, ...h);
  }
}

// ---------------- journals
both("get", "/journals", async (req, res) => {
  await ensureJournalTables();
  const q = String(req.query.q || "").trim();
  if (q.length < 3) return res.json({ journals: [] });
  let error = null;
  let fuzzy = false;
  const [found, savedAll, listed] = await Promise.all([
    searchJournals(q)
      .then((r) => ((fuzzy = r.fuzzy), r.list))
      .catch((e) => {
        if (!(e instanceof OpenAlexError)) throw e;
        error = e.message;
        return [];
      }),
    pool.query("SELECT * FROM journals ORDER BY checks_count DESC LIMIT 3000"),
    listTitles(),
  ]);
  // Journals already in Varsitor and in the uploaded index lists also count, spelling forgiven.
  const saved = { rows: savedAll.rows.map((j) => ({ j, l: j.issn === q ? 1 : likeness(q, j.name) })).filter((x) => x.l >= 0.5).sort((a, b) => b.l - a.l).slice(0, 5).map((x) => x.j) };
  if (!found.length && !saved.rows.length && listed.length) {
    const best = listed.map((t) => ({ ...t, l: likeness(q, t.title) })).filter((t) => t.l >= 0.5).sort((a, b) => b.l - a.l).slice(0, 5);
    for (const t of best) found.push({ openalexId: null, name: t.title, issn: t.issn, publisher: null, homepage: null, works: 0 });
    if (best.length) fuzzy = true;
  }
  const byOa = new Map(saved.rows.filter((j) => j.openalex_id).map((j) => [j.openalex_id, j]));
  const out = found.map((f) => ({ ...f, saved: byOa.has(f.openalexId) ? journalOut(byOa.get(f.openalexId)) : null }));
  for (const j of saved.rows) if (!j.openalex_id || !out.some((o) => o.openalexId === j.openalex_id)) out.push({ openalexId: j.openalex_id, name: j.name, issn: j.issn, publisher: j.publisher, homepage: j.homepage, saved: journalOut(j) });
  res.json({ journals: out.slice(0, 10), error, fuzzy });
});

// ---------------- journal finder (2026-11-23)
both("get", "/finder", async (req, res) => {
  await ensureJournalTables();
  res.json({ journals: await findJournals(req.query.topic) });
});
// "Check" Web of Science / Scopus / AJOL for one journal: one web search, saved for everyone.
both("post", "/finder/check", async (req, res) => {
  await ensureJournalTables();
  const b = req.body || {};
  const issns = [...new Set([].concat(b.issns || [], b.issn || []).map(normIssn).filter(Boolean))].slice(0, 4);
  if (!issns.length || !b.name) throw bad(400, "This journal has no ISSN, so its indexing can't be checked.");
  const j = { openalexId: String(b.openalexId || "").slice(0, 40), name: String(b.name).slice(0, 300), issn: issns[0], issns, publisher: b.publisher ? String(b.publisher).slice(0, 200) : null, homepage: b.homepage ? String(b.homepage).slice(0, 300) : null, isOa: !!b.isOa, inDoaj: !!b.inDoaj, apcUsd: b.apcUsd ?? null, works: Number(b.works) || 0, citedness: b.citedness ?? null, hIndex: b.hIndex ?? null, onTopic: b.onTopic ?? null, country: b.country || null };
  const [before] = await describe([j]);
  if (!before.checked) {
    try {
      await saveIndexing(issns, await checkIndexing(j));
    } catch (err) {
      if (!(err instanceof CapReachedError || err instanceof AiUnavailableError)) console.error("[journal finder] indexing check:", err);
      throw bad(400, err instanceof CapReachedError || err instanceof AiUnavailableError ? err.message : "The indexing check didn't work this time. Try again later.");
    }
  }
  res.json((await describe([j]))[0]);
});

// Pick a journal: makes its row and, if its requirements aren't saved (or are old), reads them once.
both("post", "/journals/prepare", async (req, res) => {
  await ensureJournalTables();
  const b = req.body || {};
  const name = String(b.name || "").trim().slice(0, 300);
  if (!name) throw bad(400, "Choose a journal.");
  let j;
  if (b.id && UUID.test(String(b.id))) j = (await pool.query("SELECT * FROM journals WHERE id = $1", [b.id])).rows[0]; // "read again" on a saved journal
  if (!j && b.openalexId) j = (await pool.query("SELECT * FROM journals WHERE openalex_id = $1", [String(b.openalexId).slice(0, 40)])).rows[0];
  if (!j && b.issn) j = (await pool.query("SELECT * FROM journals WHERE issn = $1", [String(b.issn).slice(0, 12)])).rows[0];
  if (!j)
    j = (
      await pool.query("INSERT INTO journals (name, issn, publisher, homepage, openalex_id) VALUES ($1,$2,$3,$4,$5) RETURNING *", [
        name,
        b.issn ? String(b.issn).slice(0, 12) : null,
        b.publisher ? String(b.publisher).slice(0, 200) : null,
        b.homepage ? String(b.homepage).slice(0, 300) : null,
        b.openalexId ? String(b.openalexId).slice(0, 40) : null,
      ])
    ).rows[0];
  // "Read the guidelines again" (2026-11-23): allowed once a day per journal, so a poor reading can be redone.
  // Also allowed straight away when the saved reading is thin (one article type, or no limits at all).
  const arts = j.requirements?.articleTypes || [];
  const thin = arts.length < 2 || arts.every((a) => ["abstractMaxWords", "mainTextMaxWords", "maxTables", "maxFigures", "maxReferences", "keywordsMax"].every((k) => a[k] == null));
  const again = b.again === true && (thin || !j.read_at || Date.now() - new Date(j.read_at) > 24 * 3600000);
  if (b.again === true && !again && j.read_status === "ready") return res.json({ ...journalOut(j), error: "These guidelines were read in the last 24 hours. If something is wrong, correct it below and suggest it for everyone." });
  const fresh = !again && j.read_status === "ready" && j.read_at && Date.now() - new Date(j.read_at) < REFRESH_DAYS * 86400000;
  if (fresh || (j.read_status === "reading" && Date.now() - new Date(j.read_at || 0) < 3 * 60000)) return res.json(journalOut(j));
  await pool.query("UPDATE journals SET read_status = 'reading', read_at = coalesce(read_at, now()) WHERE id = $1", [j.id]);
  try {
    const reqs = await readGuidelinesOnline(j);
    if (!reqs.found && j.requirements) throw new AiUnavailableError("The journal's guidelines page couldn't be found this time; the saved requirements are kept.");
    const r = await pool.query("UPDATE journals SET requirements = $1, source_url = $2, read_at = now(), read_status = 'ready', read_error = NULL WHERE id = $3 RETURNING *", [reqs, reqs.sourceUrl || null, j.id]);
    res.json(journalOut(r.rows[0]));
  } catch (err) {
    const msg = err instanceof CapReachedError || err instanceof AiUnavailableError ? err.message : "The guidelines couldn't be read. Try again, or paste the guidelines text.";
    const r = await pool.query("UPDATE journals SET read_status = $1, read_error = $2 WHERE id = $3 RETURNING *", [j.requirements ? "ready" : "failed", msg, j.id]);
    res.json({ ...journalOut(r.rows[0]), error: msg });
  }
});

both("post", "/journals/:id/paste", async (req, res) => {
  const j = await journalRow(req.params.id);
  const text = String(req.body?.text || "");
  if (text.trim().length < 300) throw bad(400, "Paste the whole guidelines page (it's usually several pages long).");
  try {
    const reqs = await readGuidelinesText(j, text);
    const r = await pool.query("UPDATE journals SET requirements = $1, read_at = now(), read_status = 'ready', read_error = NULL WHERE id = $2 RETURNING *", [reqs, j.id]);
    res.json(journalOut(r.rows[0]));
  } catch (err) {
    throw bad(400, err.message);
  }
});

both("get", "/journals/:id", async (req, res) => res.json(journalOut(await journalRow(req.params.id))));

both("get", "/journals/:id/guide", async (req, res) => {
  const j = await journalRow(req.params.id);
  if (!j.requirements) throw bad(400, "This journal's requirements haven't been read yet.");
  sendFile(res, await guidePdf({ ...j, requirements: normalizeRequirements(j.requirements) }), `${j.name} - author guide summary.pdf`);
});

both("post", "/journals/:id/suggest", async (req, res, kind) => {
  const me = await ownerOf(req, kind);
  const j = await journalRow(req.params.id);
  await pool.query("INSERT INTO journal_suggestions (journal_id, owner_kind, owner_id, owner_name, requirements, note) VALUES ($1,$2,$3,$4,$5,$6)", [
    j.id,
    kind,
    me.id,
    me.name,
    normalizeRequirements(req.body?.requirements),
    String(req.body?.note || "").slice(0, 1000),
  ]);
  res.json({ ok: true });
});

// ---------------- checking
async function runCheck({ req, me, journal, requirements, articleType, buffer, name }) {
  const model = buffer ? await readDocx(buffer) : await readUpload(req);
  const report = checkManuscript(model, requirements, articleType);
  const hash = crypto.createHash("sha256").update(buffer || req.file.buffer).digest("hex");
  const fileName = String(name || req.file.originalname || "manuscript.docx").slice(0, 200);
  const ins = await pool.query(
    `INSERT INTO manuscript_checks (institution_id, owner_kind, owner_id, journal_id, article_type, requirements, file_name, file_hash, score, must_count, format_count, advice_count, report)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
    [me.institutionId, me.kind, me.id, journal.id, report.articleType, requirements, fileName, hash, report.score, report.counts.must, report.counts.format, report.counts.advice, report]
  );
  await pool.query("UPDATE journals SET checks_count = checks_count + 1 WHERE id = $1", [journal.id]);
  return { ...ins.rows[0], journal_name: journal.name };
}

both("post", "/check", upload.single("file"), async (req, res, kind) => {
  const me = await ownerOf(req, kind);
  const j = await journalRow(req.body?.journalId);
  if (!j.requirements) throw bad(400, "Read the journal's requirements first.");
  let reqs = normalizeRequirements(j.requirements);
  if (req.body?.requirements) {
    try {
      reqs = normalizeRequirements(JSON.parse(req.body.requirements)); // the person's own corrections, for this check
    } catch {
      /* keep the saved ones */
    }
  }
  const prev = await pool.query("SELECT score FROM manuscript_checks WHERE owner_kind = $1 AND owner_id = $2 AND journal_id = $3 ORDER BY created_at DESC LIMIT 1", [kind, me.id, j.id]);
  const c = await runCheck({ req, me, journal: j, requirements: reqs, articleType: req.body?.articleType });
  res.json({ ...checkOut(c), previousScore: prev.rows[0]?.score ?? null });
});

both("get", "/checks", async (req, res, kind) => {
  const me = await ownerOf(req, kind);
  const r = await pool.query(
    `SELECT c.id, c.journal_id, c.article_type, c.file_name, c.created_at, c.score, c.must_count, c.certificate_code, j.name AS journal_name
     FROM manuscript_checks c JOIN journals j ON j.id = c.journal_id WHERE c.owner_kind = $1 AND c.owner_id = $2 ORDER BY c.created_at DESC LIMIT 30`,
    [kind, me.id]
  );
  res.json({ checks: r.rows.map((c) => ({ ...checkOut({ ...c, report: null }) })) });
});
both("get", "/checks/:id", async (req, res, kind) => res.json(checkOut(await checkRow(req.params.id, await ownerOf(req, kind)))));
both("get", "/checks/:id/pdf", async (req, res, kind) => {
  const me = await ownerOf(req, kind);
  const c = await checkRow(req.params.id, me);
  sendFile(res, await manuscriptReportPdf({ report: c.report, journal: { name: c.journal_name }, owner: me.name, fileName: c.file_name }), `Manuscript check - ${c.file_name.replace(/\.docx$/i, "")}.pdf`);
});

// Fix: same file again (fingerprint must match), corrected copy back, checked straight away.
both("post", "/checks/:id/fix", upload.single("file"), async (req, res, kind) => {
  const me = await ownerOf(req, kind);
  const c = await checkRow(req.params.id, me);
  if (!req.file) throw bad(400, "Choose the Word file you checked.");
  const hash = crypto.createHash("sha256").update(req.file.buffer).digest("hex");
  if (c.file_hash && hash !== c.file_hash) throw bad(400, `This isn't the file you checked ("${c.file_name}"). Choose that file, or check this one first.`);
  let groups = ["body", "linenums", "pagenum", "highlight", "refs"];
  try {
    if (req.body?.groups) groups = JSON.parse(req.body.groups).filter((g) => groups.includes(g));
  } catch {
    /* all */
  }
  const tracked = req.body?.tracked === "1";
  const reqs = normalizeRequirements(c.requirements);
  const L = reqs.layout;
  const rules = normalizeRules({});
  rules.text.body = { font: L.font || null, size: L.fontSize || null, spacing: L.lineSpacing || null, align: null };
  rules.text.references = { spacing: L.lineSpacing || 1, hanging: false };
  rules.references.style = "Vancouver"; // no hanging indent is forced on a manuscript
  rules.page.pageNumbers.position = "bottom-right";
  const model = await readUpload(req);
  const { buffer, done, notes } = await fixDocx(model, rules, { groups, tracked, manuscript: true, label: (m) => checkManuscript(m, reqs, c.article_type) });
  const name = c.file_name.replace(/(_formatted)?\.docx$/i, "") + "_formatted.docx";
  const journal = await journalRow(c.journal_id);
  const saved = await runCheck({ req, me, journal, requirements: reqs, articleType: c.article_type, buffer, name });
  res.setHeader("X-Manuscript-Check", saved.id);
  res.setHeader("X-Manuscript-Fixed", encodeURIComponent(JSON.stringify({ done, notes })));
  sendFile(res, buffer, name, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
});

const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = () => {
  const s = [...crypto.randomBytes(8)].map((x) => CODE_CHARS[x % CODE_CHARS.length]).join("");
  return `MC-${s.slice(0, 4)}-${s.slice(4)}`;
};
both("get", "/checks/:id/certificate", async (req, res, kind) => {
  const me = await ownerOf(req, kind);
  const c = await checkRow(req.params.id, me);
  if (c.must_count > 0) throw bad(400, "The certificate is ready once nothing is left to must-fix.");
  let code = c.certificate_code, issued = c.certificate_issued_at;
  for (let k = 0; k < 5 && !code; k++) {
    const r = await pool.query("UPDATE manuscript_checks SET certificate_code = $1, certificate_issued_at = now() WHERE id = $2 AND certificate_code IS NULL RETURNING certificate_code, certificate_issued_at", [newCode(), c.id]).catch(() => ({ rows: [] }));
    if (r.rows[0]) (code = r.rows[0].certificate_code), (issued = r.rows[0].certificate_issued_at);
  }
  if (!code) throw bad(500, "The certificate couldn't be made. Try again.");
  const o = String(req.query.origin || "");
  const base = /^https?:\/\/[\w.\-:]+$/i.test(o) ? o : ((process.env.CLIENT_URL || process.env.CORS_ORIGIN || "").split(",")[0] || "https://varsitor.com").trim();
  const j = await journalRow(c.journal_id);
  sendFile(
    res,
    await manuscriptCertificatePdf({ journal: j, title: c.report?.stats?.title, owner: me.name, articleType: c.article_type, score: c.score, hash: c.file_hash || "", code, verifyUrl: `${base.replace(/\/$/, "")}/verify/${code}`, issuedAt: issued, readAt: j.read_at || c.created_at }),
    `Pre-submission certificate ${code}.pdf`
  );
});

// Public: check a pre-submission certificate (codes start MC-).
manuscriptsRouter.get(
  "/manuscripts/verify/:code",
  ah(async (req, res) => {
    await ensureJournalTables();
    const code = String(req.params.code || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 20);
    const r = await pool.query(
      `SELECT c.certificate_issued_at, c.must_count, c.article_type, c.report->'stats'->>'title' AS title, c.owner_kind, c.owner_id, j.name AS journal
       FROM manuscript_checks c JOIN journals j ON j.id = c.journal_id WHERE c.certificate_code = $1`,
      [code]
    );
    const c = r.rows[0];
    if (!c) return res.status(404).json({ found: false });
    const who = (await pool.query(c.owner_kind === "staff" ? "SELECT full_name FROM staff WHERE id = $1" : "SELECT full_name FROM students WHERE id = $1", [c.owner_id])).rows[0];
    res.json({ found: true, kind: "manuscript", valid: c.must_count === 0, code, student: who?.full_name || "", title: c.title, work: "manuscript", rules: `${c.journal} author guidelines (${c.article_type})`, department: c.journal, institution: "", issuedAt: c.certificate_issued_at });
  })
);

// ---------------- platform admin: budget, spend, corrections waiting for approval
manuscriptsRouter.get(
  "/platform-admin/journals",
  requireStaff,
  requirePlatformAdmin,
  ah(async (req, res) => {
    await ensureJournalTables();
    const [spend, cap, sugg, recent, lists] = await Promise.all([
      monthSpend(),
      spendCap(),
      pool.query("SELECT s.id, s.note, s.owner_name, s.owner_kind, s.created_at, s.requirements, j.id AS journal_id, j.name, j.requirements AS current FROM journal_suggestions s JOIN journals j ON j.id = s.journal_id WHERE s.status = 'pending' ORDER BY s.created_at LIMIT 50"),
      pool.query("SELECT id, name, issn, read_status, read_at, checks_count FROM journals ORDER BY coalesce(read_at, created_at) DESC LIMIT 30"),
      pool.query("SELECT list, file_name, rows, uploaded_at FROM journal_index_uploads"),
    ]);
    const up = new Map(lists.rows.map((l) => [l.list, l]));
    res.json({ spend, cap, suggestions: sugg.rows, journals: recent.rows, lists: Object.entries(LISTS).map(([key, label]) => ({ key, label, ...(up.get(key) || {}) })) });
  })
);
// Upload an index list (Excel or CSV with ISSN columns); it replaces that list.
manuscriptsRouter.post(
  "/platform-admin/journals/lists/:list",
  requireStaff,
  requirePlatformAdmin,
  multer({ storage: multer.memoryStorage(), limits: { fileSize: 40 * 1024 * 1024 } }).single("file"),
  ah(async (req, res) => {
    if (!LISTS[req.params.list]) throw bad(404, "Unknown list.");
    if (!req.file) throw bad(400, "Choose the Excel or CSV file.");
    let rows = [];
    try {
      const wb = XLSX.read(req.file.buffer, { type: "buffer", dense: true });
      for (const name of wb.SheetNames) rows = rows.concat(XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false, defval: "" }));
    } catch {
      throw bad(400, "This file couldn't be read. Upload an Excel (.xlsx) or CSV file.");
    }
    res.json({ rows: await replaceList(req.params.list, rows, req.file.originalname) });
  })
);
manuscriptsRouter.put(
  "/platform-admin/journals/cap",
  requireStaff,
  requirePlatformAdmin,
  ah(async (req, res) => {
    const usd = Number(req.body?.usd);
    if (!Number.isFinite(usd) || usd < 0 || usd > 10000) throw bad(400, "Enter an amount in US dollars.");
    await setSpendCap(usd);
    res.json({ cap: usd });
  })
);
manuscriptsRouter.post(
  "/platform-admin/journals/suggestions/:id",
  requireStaff,
  requirePlatformAdmin,
  ah(async (req, res) => {
    await ensureJournalTables();
    const approve = req.body?.decision === "approve";
    const s = (await pool.query("UPDATE journal_suggestions SET status = $1, decided_at = now() WHERE id = $2 AND status = 'pending' RETURNING *", [approve ? "approved" : "rejected", req.params.id])).rows[0];
    if (!s) throw bad(404, "This suggestion wasn't found.");
    if (approve) await pool.query("UPDATE journals SET requirements = $1, read_status = 'ready', read_at = now() WHERE id = $2", [s.requirements, s.journal_id]);
    res.json({ ok: true });
  })
);
