// Note tapping quality (2026-11-12). Two things for lecturers working with a note in Ossevia:
//  - "Check this note": Claude reads each sentence with the 3D view every underline opens and flags the ones that look wrong.
//    Claude only reports; nothing in the note or the views is changed. One call per check, capped per lecturer.
//  - "Not useful": the lecturer reports a tap that opened the wrong thing.
// Both end up in one list for the platform admin (medvr_tap_reports), which is where the matching rules get fixed from.
import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStaff, requirePlatformAdmin } from "../lib/auth.js";
import { medvrAllowedForStaff } from "../lib/medvrAccess.js";
import { recordUsage } from "../lib/usage.js";
import { ah } from "../lib/asyncRoute.js";
import { rateLimit } from "../lib/security.js";

export const medvrNoteCheckRouter = Router();

const MODEL = process.env.MEDVR_AI_MODEL || "claude-haiku-5-5";
const MAX_ITEMS = 50;
const clip = (s, n) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);
const uuid = /^[0-9a-f-]{36}$/i;

let ready = null;
function ensureReports() {
  if (!ready) {
    ready = pool.query(`CREATE TABLE IF NOT EXISTS medvr_tap_reports (
      id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      institution_id UUID,
      staff_id       UUID,
      source         TEXT NOT NULL CHECK (source IN ('lecturer','ai')),
      sentence       TEXT NOT NULL,
      tapped         TEXT,
      opened         TEXT,
      problem        TEXT,
      created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
    )`).then(() => pool.query("ALTER TABLE medvr_tap_reports ADD COLUMN IF NOT EXISTS done_at TIMESTAMPTZ"))
      .then(() => pool.query("DELETE FROM medvr_tap_reports WHERE created_at < now() - interval '90 days'")) // reports are kept 90 days, then removed
      .then(() => pool.query("CREATE INDEX IF NOT EXISTS medvr_tap_reports_at ON medvr_tap_reports (created_at DESC)")).catch((e) => { ready = null; throw e; });
  }
  return ready;
}

const SYSTEM = `You check a physiotherapy lecture note against a 3D teaching tool.
For each numbered sentence you get its underlined parts, and the 3D view each part opens.
Flag a part ONLY when the view it opens is clearly unrelated to, or would mislead about, what the sentence says
(for example a general word opening the wrong joint, or a view of a different body part or condition than the one discussed),
or when the underlined words are ordinary words with no teaching content.
Do not flag a view just because it is not perfect. If unsure, do not flag.
Answer with JSON only, no other text: {"flags":[{"i":<sentence number>,"part":"<the underlined part, copied exactly>","problem":"<plain reason, at most 20 words>"}]}
At most 30 flags.`;

async function askClaude(items) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw Object.assign(new Error("The AI service is not set up yet."), { status: 503 });
  const body = items.map((it) => `${it.i}. ${it.sentence}\n${it.parts.map((p) => `   - "${p.text}" opens: ${p.opens}`).join("\n")}`).join("\n\n");
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 60000);
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: ctl.signal,
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: MODEL, max_tokens: 2000, system: SYSTEM, messages: [{ role: "user", content: body }] }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      console.error("[note-check] Claude error", r.status, data?.error?.message || "");
      throw Object.assign(new Error("The AI service could not do this just now. Please try again."), { status: 502 });
    }
    recordUsage({ kind: "note_check", model: MODEL, input: data.usage?.input_tokens, output: data.usage?.output_tokens });
    return (data.content || []).map((b) => b.text || "").join("");
  } finally {
    clearTimeout(timer);
  }
}

// Pure and exported so it can be tested: keep only flags about a sentence and an underlined part that really were sent.
export function cleanFlags(raw, items) {
  let j;
  try {
    const m = String(raw).match(/\{[\s\S]*\}/);
    j = JSON.parse(m ? m[0] : raw);
  } catch {
    return null;
  }
  const byI = new Map(items.map((it) => [it.i, it]));
  const seen = new Set();
  const out = [];
  for (const f of Array.isArray(j?.flags) ? j.flags : []) {
    const it = byI.get(Number(f?.i));
    const part = clip(f?.part, 80);
    const p = it?.parts.find((x) => x.text.toLowerCase() === part.toLowerCase());
    const problem = clip(f?.problem, 200);
    if (!it || !p || !problem || seen.has(`${it.i}|${p.text}`)) continue;
    seen.add(`${it.i}|${p.text}`);
    out.push({ i: it.i, sentence: it.sentence, part: p.text, opens: p.opens, problem });
    if (out.length >= 30) break;
  }
  return out;
}

function cleanItems(raw) {
  return (Array.isArray(raw) ? raw : []).slice(0, MAX_ITEMS).map((it, n) => ({
    i: Number.isFinite(Number(it?.i)) ? Number(it.i) : n + 1,
    sentence: clip(it?.sentence, 400),
    parts: (Array.isArray(it?.parts) ? it.parts : []).slice(0, 8).map((p) => ({ text: clip(p?.text, 80), opens: clip(p?.opens, 140) })).filter((p) => p.text),
  })).filter((it) => it.sentence && it.parts.length);
}

medvrNoteCheckRouter.post("/staff/medvr/note-check", requireStaff, rateLimit({ name: "medvr-note-check", max: 12, minutes: 60, who: (r) => r.staff?.staffId }));
medvrNoteCheckRouter.post("/staff/medvr/note-check", requireStaff, ah(async (req, res) => {
  if (!(await medvrAllowedForStaff(req.staff))) return res.status(402).json({ error: "Ossevia needs a plan. Open Subscription to start or renew one." });
  const items = cleanItems(req.body?.items);
  if (!items.length) return res.status(400).json({ error: "There is nothing underlined on this page to check." });
  // noteCheckFailed: say what went wrong (the server's generic handler would show only "Internal error" for a missing key or an AI error)
  try {
    await ensureReports();
    const flags = cleanFlags(await askClaude(items), items);
    if (!flags) return res.status(502).json({ error: "The AI answer could not be read. Please try again." });
    for (const f of flags) {
      await pool.query("INSERT INTO medvr_tap_reports (institution_id, staff_id, source, sentence, tapped, opened, problem) VALUES ($1,$2,'ai',$3,$4,$5,$6)",
        [req.staff.institutionId || null, req.staff.staffId, f.sentence, f.part, f.opens, f.problem]).catch(() => {});
    }
    res.json({ checked: items.length, flags });
  } catch (err) {
    console.error("[note-check] failed:", err.message);
    res.status(err.status || 500).json({ error: err.status ? err.message : "Something went wrong while checking this note.", detail: req.staff.isPlatformAdmin ? String(err.message || err).slice(0, 200) : undefined });
  }
}));

medvrNoteCheckRouter.post("/staff/medvr/tap-report", requireStaff, rateLimit({ name: "medvr-tap-report", max: 60, minutes: 60, who: (r) => r.staff?.staffId }));
medvrNoteCheckRouter.post("/staff/medvr/tap-report", requireStaff, ah(async (req, res) => {
  const sentence = clip(req.body?.sentence, 400);
  if (!sentence) return res.status(400).json({ error: "Nothing to report." });
  try { await ensureReports(); } catch (err) { console.error("[tap-report] table:", err.message); return res.status(500).json({ error: "The report could not be saved.", detail: req.staff.isPlatformAdmin ? String(err.message).slice(0, 200) : undefined }); }
  await pool.query("INSERT INTO medvr_tap_reports (institution_id, staff_id, source, sentence, tapped, opened, problem) VALUES ($1,$2,'lecturer',$3,$4,$5,$6)",
    [req.staff.institutionId || null, req.staff.staffId, sentence, clip(req.body?.tapped, 80) || null, clip(req.body?.opened, 140) || null, clip(req.body?.note, 200) || "Not useful"]);
  res.json({ ok: true });
}));

// Platform admin: the list the matching rules are fixed from.
const admin = [requireStaff, requirePlatformAdmin];
// One cell of a CSV file. Text that starts like a spreadsheet formula (= + - @) gets a leading apostrophe so Excel never runs it.
export function csvCell(v) {
  let s = v == null ? "" : v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
async function reportRows(all) {
  await ensureReports();
  return (await pool.query(
    `SELECT r.id, r.source, r.sentence, r.tapped, r.opened, r.problem, r.created_at, r.done_at, i.short_name AS institution
       FROM medvr_tap_reports r LEFT JOIN institutions i ON i.id = r.institution_id
      WHERE ($1::boolean OR r.done_at IS NULL) ORDER BY r.created_at DESC LIMIT 5000`, [all])).rows;
}
// Only the platform admin can see or download this list (both routes use the same two checks).
medvrNoteCheckRouter.get("/platform-admin/medvr/tap-reports", ...admin, ah(async (req, res) => {
  const rows = await reportRows(req.query.all === "1");
  res.json({ reports: rows.slice(0, 500) });
}));
medvrNoteCheckRouter.get("/platform-admin/medvr/tap-reports.csv", ...admin, ah(async (req, res) => {
  const rows = await reportRows(req.query.all === "1");
  const head = ["Date", "From", "Institution", "Sentence", "Word tapped", "What it opened", "Problem", "Finished"];
  const lines = [head.map(csvCell).join(",")].concat(rows.map((r) => [r.created_at, r.source === "ai" ? "Claude" : "Lecturer", r.institution, r.sentence, r.tapped, r.opened, r.problem, r.done_at ? "yes" : ""].map(csvCell).join(",")));
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="note-tapping-reports.csv"');
  res.send("\ufeff" + lines.join("\r\n") + "\r\n");
}));
// "Done" keeps the row (marked finished) so there is a history; it is no longer shown unless "Include finished" is ticked.
medvrNoteCheckRouter.post("/platform-admin/medvr/tap-reports/:id/done", ...admin, ah(async (req, res) => {
  if (!uuid.test(req.params.id || "")) return res.status(404).json({ error: "Not found." });
  await ensureReports();
  await pool.query("UPDATE medvr_tap_reports SET done_at = now() WHERE id = $1", [req.params.id]);
  res.json({ ok: true });
}));