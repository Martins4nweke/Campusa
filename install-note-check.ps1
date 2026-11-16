# Ossevia note tapping, part 2: "Check this note" (Claude flags underlines that look wrong), "Not useful" button, and the platform-admin report list.
# Run from the repo root:  powershell -ExecutionPolicy Bypass -File .\install-note-check.ps1
$ErrorActionPreference = 'Stop'
$root = (Get-Location).Path
if (-not (Test-Path (Join-Path $root 'server/src/routes/medvrPilot.js'))) { throw 'Run this from the repo root (the folder that holds DECISIONS.md and server).' }
$utf8 = New-Object System.Text.UTF8Encoding($false)
$plan = @()
function Plan([string]$rel, [string]$mark, [string[]]$olds, [string[]]$news) {
  $path = Join-Path $root $rel
  $t = [System.IO.File]::ReadAllText($path)
  if ($t.Contains($mark)) { Write-Host "already patched: $rel"; return }
  $nl = if ($t.Contains("`r`n")) { "`r`n" } else { "`n" }
  for ($i = 0; $i -lt $olds.Count; $i++) {
    $o = $olds[$i] -replace "`r?`n", $nl
    $n = ([regex]::Matches($t, [regex]::Escape($o))).Count
    if ($n -ne 1) { throw "${rel}: expected this text once but found $n times: $($olds[$i].Substring(0, [Math]::Min(70, $olds[$i].Length))) . Nothing was written." }
  }
  for ($i = 0; $i -lt $olds.Count; $i++) { $t = $t.Replace(($olds[$i] -replace "`r?`n", $nl), ($news[$i] -replace "`r?`n", $nl)) }
  $script:plan += ,@($path, $t, $rel)
}




$newFiles = @()

$p = Join-Path $root 'server/src/routes/medvrNoteCheck.js'
if (Test-Path $p) { Write-Host 'already exists (kept): server/src/routes/medvrNoteCheck.js' }
else {
  $c = @'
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
    )`).then(() => pool.query("CREATE INDEX IF NOT EXISTS medvr_tap_reports_at ON medvr_tap_reports (created_at DESC)")).catch((e) => { ready = null; throw e; });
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
  await ensureReports();
  const flags = cleanFlags(await askClaude(items), items);
  if (!flags) return res.status(502).json({ error: "The AI answer could not be read. Please try again." });
  for (const f of flags) {
    await pool.query("INSERT INTO medvr_tap_reports (institution_id, staff_id, source, sentence, tapped, opened, problem) VALUES ($1,$2,'ai',$3,$4,$5,$6)",
      [req.staff.institutionId || null, req.staff.staffId, f.sentence, f.part, f.opens, f.problem]).catch(() => {});
  }
  res.json({ checked: items.length, flags });
}));

medvrNoteCheckRouter.post("/staff/medvr/tap-report", requireStaff, rateLimit({ name: "medvr-tap-report", max: 60, minutes: 60, who: (r) => r.staff?.staffId }));
medvrNoteCheckRouter.post("/staff/medvr/tap-report", requireStaff, ah(async (req, res) => {
  const sentence = clip(req.body?.sentence, 400);
  if (!sentence) return res.status(400).json({ error: "Nothing to report." });
  await ensureReports();
  await pool.query("INSERT INTO medvr_tap_reports (institution_id, staff_id, source, sentence, tapped, opened, problem) VALUES ($1,$2,'lecturer',$3,$4,$5,$6)",
    [req.staff.institutionId || null, req.staff.staffId, sentence, clip(req.body?.tapped, 80) || null, clip(req.body?.opened, 140) || null, clip(req.body?.note, 200) || "Not useful"]);
  res.json({ ok: true });
}));

// Platform admin: the list the matching rules are fixed from.
const admin = [requireStaff, requirePlatformAdmin];
medvrNoteCheckRouter.get("/platform-admin/medvr/tap-reports", ...admin, ah(async (_req, res) => {
  await ensureReports();
  const rows = (await pool.query(
    `SELECT r.id, r.source, r.sentence, r.tapped, r.opened, r.problem, r.created_at, i.short_name AS institution
       FROM medvr_tap_reports r LEFT JOIN institutions i ON i.id = r.institution_id ORDER BY r.created_at DESC LIMIT 200`)).rows;
  res.json({ reports: rows });
}));
medvrNoteCheckRouter.post("/platform-admin/medvr/tap-reports/:id/done", ...admin, ah(async (req, res) => {
  if (!uuid.test(req.params.id || "")) return res.status(404).json({ error: "Not found." });
  await ensureReports();
  await pool.query("DELETE FROM medvr_tap_reports WHERE id = $1", [req.params.id]);
  res.json({ ok: true });
}));
'@
  $newFiles += ,@($p, $c, 'server/src/routes/medvrNoteCheck.js')
}

$p = Join-Path $root 'client/src/lib/noteCheckApi.js'
if (Test-Path $p) { Write-Host 'already exists (kept): client/src/lib/noteCheckApi.js' }
else {
  $c = @'
// Lecturer note tools (2026-11-12): "Check this note" (Claude flags underlines that look wrong) and "Not useful" (report a wrong tap).
import { getToken } from "./staffApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";
async function post(path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}
export const checkNote = (items) => post("/staff/medvr/note-check", { items });
export const reportTap = (r) => post("/staff/medvr/tap-report", r);
'@
  $newFiles += ,@($p, $c, 'client/src/lib/noteCheckApi.js')
}

$p = Join-Path $root 'client/src/components/TapReportsPanel.jsx'
if (Test-Path $p) { Write-Host 'already exists (kept): client/src/components/TapReportsPanel.jsx' }
else {
  $c = @'
import { useState } from "react";
import { getToken } from "../lib/staffApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";
async function call(path, method = "GET") {
  const res = await fetch(`${BASE}${path}`, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// Platform admin: wrong taps reported by lecturers ("Not useful") and underlines Claude flagged in "Check this note".
// Each one is a sentence the matching rules should handle; mark it done once fixed.
export default function TapReportsPanel() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    setBusy(true); setError(null);
    try { setRows((await call("/platform-admin/medvr/tap-reports")).reports); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const done = async (id) => {
    try { await call(`/platform-admin/medvr/tap-reports/${id}/done`, "POST"); setRows((r) => r.filter((x) => x.id !== id)); } catch (e) { setError(e.message); }
  };
  const btn = { fontSize: 12, padding: "3px 10px", borderRadius: 6, border: "1px solid var(--border)", background: "var(--surface, #fff)", color: "var(--ink, #101720)", cursor: "pointer" };
  return (
    <section className="card" style={{ padding: 16, marginTop: 14, fontSize: 12.5 }}>
      <h3 style={{ margin: "0 0 4px" }}>Note tapping reports</h3>
      <p className="dash-sub" style={{ margin: "0 0 8px" }}>Taps lecturers marked "Not useful", and underlines Claude flagged when a lecturer pressed "Check this note". Fix the matching rules from this list, then press Done.</p>
      <button type="button" style={btn} disabled={busy} onClick={load}>{rows ? "Refresh" : "Show the reports"}</button>
      {error && <p style={{ color: "var(--danger, #b00020)" }}>{error}</p>}
      {rows && !rows.length && <p>No reports waiting.</p>}
      {rows && rows.length > 0 && (
        <div style={{ overflowX: "auto", marginTop: 8, border: "1px solid var(--border)", borderRadius: 8 }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr>{["From", "Sentence", "Word", "What it opened", "Problem", ""].map((h) => <th key={h} style={{ textAlign: "left", fontSize: 11, padding: "6px 8px", borderBottom: "1px solid var(--border)" }}>{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td style={{ padding: "6px 8px", verticalAlign: "top" }}>{r.source === "ai" ? "Claude" : "Lecturer"}{r.institution ? ` · ${r.institution}` : ""}</td>
                  <td style={{ padding: "6px 8px", verticalAlign: "top", minWidth: 220 }}>{r.sentence}</td>
                  <td style={{ padding: "6px 8px", verticalAlign: "top" }}>{r.tapped || "-"}</td>
                  <td style={{ padding: "6px 8px", verticalAlign: "top" }}>{r.opened || "-"}</td>
                  <td style={{ padding: "6px 8px", verticalAlign: "top" }}>{r.problem || "-"}</td>
                  <td style={{ padding: "6px 8px", verticalAlign: "top" }}><button type="button" style={btn} onClick={() => done(r.id)}>Done</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
'@
  $newFiles += ,@($p, $c, 'client/src/components/TapReportsPanel.jsx')
}

Plan 'server/src/index.js' 'medvrNoteCheckRouter' @(
@'
import { medvrPilotRouter } from "./routes/medvrPilot.js";
'@,
@'
app.use("/api", medvrPilotRouter);
'@
) @(
@'
import { medvrPilotRouter } from "./routes/medvrPilot.js";
import { medvrNoteCheckRouter } from "./routes/medvrNoteCheck.js";
'@,
@'
app.use("/api", medvrNoteCheckRouter); // note tapping: "Check this note" (Claude) and "Not useful" reports; staff routes path-scoped, admin list
app.use("/api", medvrPilotRouter);
'@
)

Plan 'client/src/components/MedvrAccessPanel.jsx' 'TapReportsPanel' @(
@'
import MedvrPilotPanel from "./MedvrPilotPanel.jsx";
'@,
@'
    <MedvrPilotPanel institutions={data?.institutions || []} />
'@
) @(
@'
import MedvrPilotPanel from "./MedvrPilotPanel.jsx";
import TapReportsPanel from "./TapReportsPanel.jsx";
'@,
@'
    <MedvrPilotPanel institutions={data?.institutions || []} />
    <TapReportsPanel />
'@
)

Plan 'client/src/components/MedVRLab.jsx' 'noteTools' @(
@'
import { STATUS_LABELS,
'@,
@'
function SharePane({ style, isLecturer, boardOn, share, docState, onDoc, lectureId, attendanceId, onPageText, noteViews, onNoteView, noteMessage, onNoteTap, knownSentences, docCtlRef }) {
'@,
@'
{isLecturer && <NoteViews views={noteViews} onRun={onNoteView} message={noteMessage} />}
'@,
@'
function NoteViews({ views: given, onRun, message }) {
'@,
@'
      {message && <span style={{ fontSize: 12, fontWeight: 600, color: "var(--ink)", width: "100%" }}>{message}</span>}
'@,
@'
  useEffect(() => {
    if (!isLecturer || !pageText?.text) {
      setNoteViews({ key: null, label: "", items: [], busy: false });
'@,
@'
  async function tapSentence(sentence, at) {
    const linkedView = explicitFor(sentence);
'@,
@'
          noteMessage={noteMessage}
          onNoteTap={tapSentence}
'@
) @(
@'
import { checkNote, reportTap } from "../lib/noteCheckApi.js";
import { STATUS_LABELS,
'@,
@'
function SharePane({ style, isLecturer, boardOn, share, docState, onDoc, lectureId, attendanceId, onPageText, noteViews, onNoteView, noteMessage, onNoteTap, knownSentences, docCtlRef, noteTools }) {
'@,
@'
{isLecturer && <NoteViews views={noteViews} onRun={onNoteView} message={noteMessage} tools={noteTools} />}
'@,
@'
function NoteViews({ views: given, onRun, message, tools }) {
'@,
@'
      {message && <span style={{ fontSize: 12, fontWeight: 600, color: "var(--ink)", width: "100%" }}>{message}</span>}
      {tools && (
        <span style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", width: "100%" }}>
          {tools.lastTap && <button type="button" style={chip} title="This tap opened the wrong thing: tell the platform team" onClick={tools.onNotUseful}>Not useful</button>}
          <button type="button" style={chip} disabled={tools.check.busy} title="Claude looks for underlines that open something unrelated. It only reports; nothing is changed." onClick={tools.onCheck}>{tools.check.busy ? "Checking..." : "Check this note"}</button>
          {tools.check.error && <span style={{ fontSize: 12, color: "var(--danger, #b00020)" }}>{tools.check.error}</span>}
          {tools.check.flags && !tools.check.flags.length && <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>Checked {tools.check.checked} sentences: nothing looks wrong.</span>}
          {tools.check.flags?.length > 0 && <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>{tools.check.flags.length} to look at (sent to the platform team):</span>}
          {(tools.check.flags || []).map((f) => (
            <span key={`${f.i}|${f.part}`} style={{ fontSize: 12, width: "100%", color: "var(--ink)" }} title={f.sentence}>
              <strong>"{f.part}"</strong> opens {f.opens}: {f.problem}
            </span>
          ))}
        </span>
      )}
'@,
@'
  // "Not useful" (the last tap opened the wrong thing) and "Check this note" (Claude flags underlines that look wrong).
  const [lastTap, setLastTap] = useState(null);
  const [noteCheck, setNoteCheck] = useState({ busy: false, flags: null, checked: 0, error: "" });
  const noteTools = isLecturer
    ? {
        lastTap,
        check: noteCheck,
        onNotUseful: () => {
          const st = stateRef.current;
          const c = st ? byId.get(st.conceptId) : null;
          const opened = [c?.title, ...(st?.atlas?.focus || []).slice(0, 3)].filter(Boolean).join(": ");
          reportTap({ sentence: lastTap.sentence, tapped: lastTap.word, opened }).then(() => say("Thank you: reported to the platform team.", 4000)).catch((e) => say(e.message, 4000));
          setLastTap(null);
        },
        onCheck: async () => {
          setNoteCheck({ busy: true, flags: null, checked: 0, error: "" });
          try {
            const items = [];
            for (const [sentence, underline] of [...knownSentences.entries()].slice(0, 50)) {
              const concept = new Map(noteParts(PACK, sentence).parts.map((p) => [p.text.toLowerCase(), p.concept.title]));
              const parts = [];
              for (const u of [...new Set(underline)].slice(0, 8)) {
                let opens = concept.get(u.toLowerCase());
                if (!opens) {
                  const a = await askAtlas(u, { any: true });
                  opens = a ? a.text.replace(/^Show /, "").replace(/\?$/, "") : "a 3D anatomy view";
                }
                parts.push({ text: u, opens });
              }
              if (parts.length) items.push({ i: items.length + 1, sentence, parts });
            }
            if (!items.length) throw new Error("There is nothing underlined on this page to check.");
            const r = await checkNote(items);
            setNoteCheck({ busy: false, flags: r.flags, checked: r.checked, error: "" });
          } catch (e) {
            setNoteCheck({ busy: false, flags: null, checked: 0, error: e.message });
          }
        },
      }
    : null;
  useEffect(() => {
    if (!isLecturer || !pageText?.text) {
      setNoteViews({ key: null, label: "", items: [], busy: false });
'@,
@'
  async function tapSentence(sentence, at) {
    setLastTap({ sentence, word: at?.word || "" });
    const linkedView = explicitFor(sentence);
'@,
@'
          noteMessage={noteMessage}
          noteTools={noteTools}
          onNoteTap={tapSentence}
'@
)

foreach ($f in $newFiles) { [System.IO.File]::WriteAllText($f[0], ($f[1] -replace "`r?`n", "`n"), $utf8); Write-Host "created  $($f[2])" }
foreach ($p in $plan) { [System.IO.File]::WriteAllText($p[0], $p[1], $utf8); Write-Host "updated  $($p[2])" }

$dec = Join-Path $root 'DECISIONS.md'
if ((Get-Content -LiteralPath $dec -Raw) -match 'Note tapping: Check this note and Not useful') { Write-Host 'already in DECISIONS.md' }
else {
  $entry = @'

## Note tapping: Check this note and Not useful (owner, 12 Nov)
- **Why**: matching rules cannot foresee every sentence a lecturer writes. We needed a way to find wrong taps and underlines without asking lecturers to rewrite notes, and without letting an AI decide what opens at tap time.
- **Change**: in the lab's note strip (lecturers only): "Check this note" sends each sentence of the page with its underlined parts and what each opens to Claude, which only reports the ones that look clearly wrong or unrelated (nothing in the note or the views is changed). "Not useful" appears after a tap: it reports that tap. Both go into one list in Platform admin > "Note tapping reports", where the matching rules are fixed from, then the row is marked Done.
- **Cost and limits**: one Claude call per check (the existing AI key and model, `MEDVR_AI_MODEL`), up to 50 sentences each, 12 checks per lecturer per hour, usage recorded as `note_check`. It does not use the Make 3D-ready conversion credits. Claude's answer is cleaned: only sentences and underlined parts that were really sent can be flagged.
- **Tap time is unchanged**: the fixed rules still decide what opens, so taps stay instant, offline-capable and the same every day.
- **Not covered**: Ossevia Study lecturers (a different sign-in); only Varsitor staff in the lab. Sentences with no underline are not checked (no "missed" detection yet).
- **Files**: `server/src/routes/medvrNoteCheck.js` (new), `server/src/index.js`, `client/src/lib/noteCheckApi.js` (new), `client/src/components/TapReportsPanel.jsx` (new), `client/src/components/MedvrAccessPanel.jsx`, `client/src/components/MedVRLab.jsx`, `DECISIONS.md`. The table `medvr_tap_reports` is created automatically.
- **Not checked here**: a live run with the Claude key and a real note.
'@
  [System.IO.File]::AppendAllText($dec, ($entry -replace "`r?`n", "`n"), $utf8)
  Write-Host 'added    DECISIONS.md entry'
}
Write-Host ''
Write-Host 'Next:'
Write-Host '  cd client; npm run build; cd ..'
Write-Host '  git add server client DECISIONS.md'
Write-Host '  git commit -m "Note tapping: Check this note, Not useful, and the report list"; then push and merge to main'
