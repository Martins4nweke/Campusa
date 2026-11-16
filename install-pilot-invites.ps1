# Ossevia pilot invitations: portal notice + email (tick boxes) and one automatic reminder after 3 days.
# Run from the repo root:  powershell -ExecutionPolicy Bypass -File .\install-pilot-invites.ps1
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


$invPath = Join-Path $root 'server/src/lib/medvrPilotInvite.js'
if (Test-Path $invPath) { Write-Host 'already exists: server/src/lib/medvrPilotInvite.js (kept)' }
else {
  $inv = @'
// Pilot invitations: an optional notice in the student portal, an optional email, and one automatic reminder for students who
// have not agreed. Taking part stays voluntary: the wording says so, and nothing here starts the camera or the pilot.
import { pool } from "../db/pool.js";
import { sendMail, isMailerConfigured } from "./mailer.js";
import { ensurePilotSchema } from "./medvrPilot.js";

export const REMINDER_AFTER_DAYS = 3;
export const NOTICE_TITLE = "You are invited to the Ossevia pilot";
export const NOTICE_BODY = "You've been invited to the Ossevia pilot. Open Ossevia and read the consent screen. Taking part is your choice.";
export const REMINDER_BODY = "A reminder: you've been invited to the Ossevia pilot. Open Ossevia and read the consent screen if you would like to take part. It is your choice, and you can ignore this if you would rather not.";
export const EMAIL_SUBJECT = "Invitation to try Ossevia (optional)";
export const REMINDER_SUBJECT = "Reminder: your invitation to try Ossevia (optional)";

let ready = null;
export function ensureInviteSchema() {
  if (!ready) {
    ready = (async () => {
      await ensurePilotSchema();
      await pool.query("ALTER TABLE medvr_pilot_students ADD COLUMN IF NOT EXISTS invite_portal BOOLEAN NOT NULL DEFAULT false");
      await pool.query("ALTER TABLE medvr_pilot_students ADD COLUMN IF NOT EXISTS invite_email BOOLEAN NOT NULL DEFAULT false");
      await pool.query("ALTER TABLE medvr_pilot_students ADD COLUMN IF NOT EXISTS invited_at TIMESTAMPTZ");
      await pool.query("ALTER TABLE medvr_pilot_students ADD COLUMN IF NOT EXISTS reminded_at TIMESTAMPTZ");
      await pool.query(`CREATE TABLE IF NOT EXISTS medvr_pilot_notices (
        institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
        student_id     UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        title          TEXT NOT NULL,
        body           TEXT NOT NULL,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (institution_id, student_id)
      )`);
    })().catch((err) => { ready = null; throw err; });
  }
  return ready;
}

function clientBase() {
  const configured = process.env.CLIENT_URL || process.env.CORS_ORIGIN || "";
  return (configured.split(",")[0] || "").trim().replace(/\/$/, "");
}
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || "").trim());

function emailParts(name, reminder) {
  const base = clientBase();
  const link = base ? `${base}/student/lab` : "";
  const intro = reminder
    ? "This is a reminder of your invitation to try Ossevia, the 3D learning lab for rehabilitation sciences. It is optional."
    : "You have been invited to take part in a short pilot of Ossevia, the 3D learning lab for rehabilitation sciences. Taking part is your choice, and you can leave at any time.";
  const points = [
    "While you use Ossevia in the pilot, your device's camera checks that someone is at the screen and whether anyone else is in view.",
    "The check runs in your own browser. It does not identify you, and no video or photo is recorded or sent anywhere.",
    "If your camera is off or no face is seen, the lab pauses until you are back.",
    "You may later be invited to a short anonymous survey, which you can decline.",
    "You can leave the pilot at any time, and your pilot data is then deleted.",
  ];
  const how = "To take part, sign in to your student portal, open Ossevia and read the consent screen. You join only if you choose to agree. If you would rather not take part, you do not need to do anything.";
  const text = [`Hello ${name},`, intro, "What to know before you decide:\n- " + points.join("\n- "), how, link ? `Open Ossevia: ${link}` : ""].filter(Boolean).join("\n\n");
  const html = `<p>Hello ${esc(name)},</p><p>${esc(intro)}</p><p><strong>What to know before you decide:</strong></p><ul>${points.map((p) => `<li>${esc(p)}</li>`).join("")}</ul><p>${esc(how)}</p>` +
    (link ? `<p><a href="${esc(link)}">Open Ossevia</a></p>` : "");
  return { text, html };
}

async function sendInviteEmail(row, reminder) {
  const { text, html } = emailParts(row.full_name || "there", reminder);
  return sendMail({ to: row.email.trim(), subject: reminder ? REMINDER_SUBJECT : EMAIL_SUBJECT, text, html, institutionId: row.institution_id });
}

// Tell these students (who are in the pilot and have not agreed yet). Portal notices are written now; emails go out in the background.
export async function inviteStudents(institutionId, studentIds, { portal = false, email = false } = {}) {
  await ensureInviteSchema();
  const out = { portal: 0, emailQueued: 0, noEmail: [], mailerOff: false };
  if (!studentIds.length || (!portal && !email)) return out;
  const rows = (await pool.query(
    `SELECT ps.student_id, ps.institution_id, s.full_name, s.email, s.matric_number
       FROM medvr_pilot_students ps JOIN students s ON s.id = ps.student_id
      WHERE ps.institution_id = $1 AND ps.student_id = ANY($2::uuid[]) AND ps.status = 'invited' AND ps.consent_at IS NULL`,
    [institutionId, studentIds])).rows;
  const toMail = [];
  for (const r of rows) {
    if (portal) {
      await pool.query(
        `INSERT INTO medvr_pilot_notices (institution_id, student_id, title, body) VALUES ($1,$2,$3,$4)
         ON CONFLICT (institution_id, student_id) DO UPDATE SET title = EXCLUDED.title, body = EXCLUDED.body, created_at = now()`,
        [institutionId, r.student_id, NOTICE_TITLE, NOTICE_BODY]);
      out.portal++;
    }
    if (email) { if (validEmail(r.email)) toMail.push(r); else out.noEmail.push(r.matric_number); }
    await pool.query(
      `UPDATE medvr_pilot_students SET invite_portal = invite_portal OR $3, invite_email = invite_email OR $4, invited_at = now(), reminded_at = NULL
        WHERE institution_id = $1 AND student_id = $2`,
      [institutionId, r.student_id, !!portal, !!email]);
  }
  if (email) {
    out.mailerOff = !isMailerConfigured();
    if (!out.mailerOff && toMail.length) {
      out.emailQueued = toMail.length;
      (async () => { for (const r of toMail) { try { await sendInviteEmail(r, false); } catch (err) { console.warn("[pilot invite] email failed:", err.message); } } })();
    }
  }
  return out;
}

// Once, a few days after the invitation: students who have not agreed, through the same ways they were first told.
let sweeping = false;
export async function sweepPilotReminders() {
  if (sweeping) return;
  sweeping = true;
  try {
    await ensureInviteSchema();
    const rows = (await pool.query(
      `SELECT ps.institution_id, ps.student_id, ps.invite_portal, ps.invite_email, s.full_name, s.email
         FROM medvr_pilot_students ps
         JOIN students s ON s.id = ps.student_id
         JOIN institutions i ON i.id = ps.institution_id
        WHERE i.medvr_pilot_on AND ps.status = 'invited' AND ps.consent_at IS NULL AND ps.reminded_at IS NULL
          AND (ps.invite_portal OR ps.invite_email) AND ps.invited_at IS NOT NULL
          AND ps.invited_at <= now() - make_interval(days => $1) LIMIT 200`, [REMINDER_AFTER_DAYS])).rows;
    for (const r of rows) {
      try {
        if (r.invite_portal) {
          await pool.query(
            `INSERT INTO medvr_pilot_notices (institution_id, student_id, title, body) VALUES ($1,$2,$3,$4)
             ON CONFLICT (institution_id, student_id) DO UPDATE SET title = EXCLUDED.title, body = EXCLUDED.body, created_at = now()`,
            [r.institution_id, r.student_id, "Reminder: Ossevia pilot invitation", REMINDER_BODY]);
        }
        if (r.invite_email && validEmail(r.email) && isMailerConfigured()) await sendInviteEmail(r, true);
        await pool.query("UPDATE medvr_pilot_students SET reminded_at = now() WHERE institution_id = $1 AND student_id = $2", [r.institution_id, r.student_id]);
      } catch (err) { console.warn("[pilot reminder] failed:", err.message); }
    }
  } catch (err) { console.warn("[pilot reminder] sweep failed:", err.message); }
  finally { sweeping = false; }
}
'@
  $script:newFile = @($invPath, $inv)
}

Plan 'server/src/lib/platformNotices.js' 'medvr_pilot_notices' @(
@'
  return q.rows.map((r) => ({
    id: `platform:${r.id}`,
'@,
@'
    target: "Varsitor platform",
    posted_by: null,
  }));
}
'@
) @(
@'
  // Ossevia pilot invitation: only for this student, only while they are invited and have not agreed.
  let pilotRows = [];
  if (studentId) {
    try {
      pilotRows = (await pool.query(
        `SELECT n.title, n.body, n.created_at, n.institution_id FROM medvr_pilot_notices n
           JOIN medvr_pilot_students ps ON ps.institution_id = n.institution_id AND ps.student_id = n.student_id
           JOIN institutions i ON i.id = n.institution_id
          WHERE n.student_id = $1 AND ps.status = 'invited' AND ps.consent_at IS NULL AND i.medvr_pilot_on`, [studentId])).rows;
    } catch { /* the table appears with the first invitation */ }
  }
  const pilotNotices = pilotRows.map((r) => ({
    id: `pilot:${r.institution_id}`, title: r.title, body: r.body, created_at: r.created_at, scope: "platform", audience: "both",
    sender_role: "platform_admin", staff_id: null, signature: "The Ossevia team", target: "Ossevia pilot", posted_by: null,
  }));
  return [...pilotNotices, ...q.rows.map((r) => ({
    id: `platform:${r.id}`,
'@,
@'
    target: "Varsitor platform",
    posted_by: null,
  }))].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}
'@
)

Plan 'server/src/routes/medvrPilot.js' 'medvrPilotInvite.js' @(
@'
export const medvrPilotRouter = Router();
'@,
@'
  let added = 0;
  for (const s of usable) {
'@,
@'
    if (r.rowCount) { added++; await logPilotEvent(i.id, s.id, "added"); }
'@,
@'
  res.json({ ...(await pilotView(i)), added, notFound:
'@,
@'
// Remove students (their pilot data goes;
'@
) @(
@'
import { inviteStudents } from "../lib/medvrPilotInvite.js";
export const medvrPilotRouter = Router();
'@,
@'
  let added = 0;
  const addedIds = [];
  for (const s of usable) {
'@,
@'
    if (r.rowCount) { added++; addedIds.push(s.id); await logPilotEvent(i.id, s.id, "added"); }
'@,
@'
  let invite = null;
  try { invite = await inviteStudents(i.id, addedIds, { portal: !!req.body?.notifyPortal, email: !!req.body?.notifyEmail }); } catch (err) { console.error("Pilot invite failed:", err.message); }
  res.json({ ...(await pilotView(i)), invite, added, notFound:
'@,
@'
// Send (or send again) the invitation to ticked students who are still invited and have not agreed.
medvrPilotRouter.post("/platform-admin/medvr-pilot/:iid/students/notify", ...admin, ah(async (req, res) => {
  const i = await inst(req, res);
  if (!i) return;
  const ids = (Array.isArray(req.body?.studentIds) ? req.body.studentIds : []).filter((x) => uuid.test(String(x)));
  if (!ids.length) return res.status(400).json({ error: "Tick at least one student." });
  if (!req.body?.notifyPortal && !req.body?.notifyEmail) return res.status(400).json({ error: "Tick the portal notice, the email, or both." });
  const invite = await inviteStudents(i.id, ids, { portal: !!req.body.notifyPortal, email: !!req.body.notifyEmail });
  await log(req, i, "medvr_pilot.invited", { portal: invite.portal, email: invite.emailQueued });
  res.json({ ...(await pilotView(i)), invite });
}));

// Remove students (their pilot data goes;
'@
)

Plan 'server/src/index.js' 'sweepPilotReminders' @(
@'
import { ensureReminderSchema, sweepDueReminders } from "./lib/reminders.js";
'@,
@'
}, 5_000); // fires within ~5 s of the exact minute
'@
) @(
@'
import { ensureReminderSchema, sweepDueReminders } from "./lib/reminders.js";
import { ensureInviteSchema, sweepPilotReminders } from "./lib/medvrPilotInvite.js";
'@,
@'
}, 5_000); // fires within ~5 s of the exact minute

// Ossevia pilot: one reminder, a few days after the invitation, to students who have not agreed.
ensureInviteSchema().catch((err) => console.error("Pilot invite schema check failed:", err.message));
setInterval(sweepPilotReminders, 60 * 60 * 1000);
setTimeout(sweepPilotReminders, 60 * 1000);
'@
)

Plan 'client/src/components/MedvrPilotPanel.jsx' 'tellPortal' @(
@'
  const [matrics, setMatrics] = useState("");
'@,
@'
  const add = () => run(() => call(`/platform-admin/medvr-pilot/${iid}/students`, "POST", { matrics }), (d) => {
    setMatrics("");
    return `${d.added} added.${
'@,
@'
            <button type="button" style={btn} disabled={busy || !matrics.trim()} onClick={add}>Add to the pilot</button>
          </div>
'@,
@'
            <button type="button" style={btn} disabled={busy || !ticked.length} onClick={() => act("unblock")}>Unblock ticked</button>
'@
) @(
@'
  const [matrics, setMatrics] = useState("");
  const [tellPortal, setTellPortal] = useState(true);
  const [tellEmail, setTellEmail] = useState(false);
'@,
@'
  const inviteNote = (v) => !v ? "" : [
    v.portal ? ` Portal notice sent to ${v.portal}.` : "",
    v.emailQueued ? ` Email is being sent to ${v.emailQueued}.` : "",
    v.mailerOff ? " Email is not set up on the server, so no email was sent." : "",
    v.noEmail?.length ? ` No email address on file: ${v.noEmail.join(", ")}.` : "",
  ].join("");
  const notifyTicked = () => run(() => call(`/platform-admin/medvr-pilot/${iid}/students/notify`, "POST", { studentIds: ticked, notifyPortal: tellPortal, notifyEmail: tellEmail }), (d) => `Invitation sent.${inviteNote(d.invite)}${d.invite && !d.invite.portal && !d.invite.emailQueued && !d.invite.mailerOff ? " Nobody ticked was waiting to agree." : ""}`);
  const add = () => run(() => call(`/platform-admin/medvr-pilot/${iid}/students`, "POST", { matrics, notifyPortal: tellPortal, notifyEmail: tellEmail }), (d) => {
    setMatrics("");
    return `${d.added} added.${inviteNote(d.invite)}${
'@,
@'
            <button type="button" style={btn} disabled={busy || !matrics.trim()} onClick={add}>Add to the pilot</button>
          </div>
          <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap", margin: "0 0 8px" }}>
            <span>Tell them:</span>
            <label><input type="checkbox" checked={tellPortal} onChange={(e) => setTellPortal(e.target.checked)} /> Notice in their student portal</label>
            <label><input type="checkbox" checked={tellEmail} onChange={(e) => setTellEmail(e.target.checked)} /> Email</label>
            <span className="dash-sub" style={{ fontSize: 11 }}>A reminder goes automatically after 3 days to anyone who has not agreed.</span>
          </div>
'@,
@'
            <button type="button" style={btn} disabled={busy || !ticked.length || (!tellPortal && !tellEmail)} onClick={notifyTicked}>Send invitation to ticked</button>
            <button type="button" style={btn} disabled={busy || !ticked.length} onClick={() => act("unblock")}>Unblock ticked</button>
'@
)

if ($newFile) { $d = Split-Path $newFile[0]; [System.IO.File]::WriteAllText($newFile[0], ($newFile[1] -replace "`r?`n", "`n"), $utf8); Write-Host 'created  server/src/lib/medvrPilotInvite.js' }
foreach ($p in $plan) { [System.IO.File]::WriteAllText($p[0], $p[1], $utf8); Write-Host "updated  $($p[2])" }

$dec = Join-Path $root 'DECISIONS.md'
if ((Get-Content -LiteralPath $dec -Raw) -match 'Pilot invitations: portal notice, email, one reminder') { Write-Host 'already in DECISIONS.md' }
else {
  $entry = @'

## Pilot invitations: portal notice, email, one reminder (owner, 12 Nov)
- **Why**: students added to the Ossevia pilot were not told. They had to find the button themselves.
- **Change**: next to "Add to the pilot" there are two tick boxes: a notice in the student's portal (in the announcements list, shown only while they are invited and have not agreed, and it goes away once they agree or leave) and an email. "Send invitation to ticked" sends it again to students already added. One reminder goes automatically 3 days after the invitation to anyone who has not agreed, by the same ways they were first told; it stops once they agree or leave.
- **Wording**: voluntary and plain. It says taking part is their choice, what the camera check does and does not do (runs in their browser, nothing recorded or sent, no identification), that the lab pauses if the camera is off, that a survey is anonymous and optional, that they can leave and their pilot data is deleted, and that ignoring the message is fine. The wording is in `server/src/lib/medvrPilotInvite.js`.
- **Email**: uses the platform's existing SMTP mailer; if it is not configured nothing is sent and the panel says so. Students with no email address on file are listed. No new consent is implied: agreeing still happens only on the consent screen inside Ossevia.
- **Files**: `server/src/lib/medvrPilotInvite.js` (new), `server/src/lib/platformNotices.js`, `server/src/routes/medvrPilot.js`, `server/src/index.js`, `client/src/components/MedvrPilotPanel.jsx`, `DECISIONS.md`. New columns on `medvr_pilot_students` (`invite_portal`, `invite_email`, `invited_at`, `reminded_at`) and table `medvr_pilot_notices` are created automatically.
- **Not checked here**: a live run, a real email, and the reminder after 3 days (no database or mail server here).
'@
  [System.IO.File]::AppendAllText($dec, ($entry -replace "`r?`n", "`n"), $utf8)
  Write-Host 'added    DECISIONS.md entry'
}
Write-Host ''
Write-Host 'Next:'
Write-Host '  cd client; npm run build; cd ..'
Write-Host '  git add server client DECISIONS.md'
Write-Host '  git commit -m "Pilot: invitations by portal notice and email, with one automatic reminder"; then push and merge to main'
