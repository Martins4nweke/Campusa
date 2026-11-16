# Ossevia: platform-admin page listing every Ossevia account (country, trial/plan, last sign-in), an optional Country field at sign-up, a CSV download, and a repair of garbled characters (e.g. the stray A-circumflex dot). Account facts only: no notes, nothing studied.
# Run from the repo root:  powershell -ExecutionPolicy Bypass -File .\fix-ossevia-accounts.ps1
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

function NewFile([string]$rel, [string]$mark, [string]$text) {
  $path = Join-Path $root $rel
  if (Test-Path $path) { if ([System.IO.File]::ReadAllText($path).Contains($mark)) { Write-Host "already there: $rel"; return } }
  $script:plan += ,@($path, ($text -replace "`r?`n", "`n"), $rel)
}

NewFile 'server/src/routes/medvrOssevia.js' 'describeAccount' @'
// Platform admin: every Ossevia Study account, its trial or plan, and when it was last used (13 Nov 2026).
// Shows account facts only (name, email, role, country, status, last sign-in, device and lecture counts).
// It never shows notes or anything a person studied. Platform admin only; the CSV uses the same checks.
import { Router } from "express";
import { pool } from "../db/pool.js";
import { ah } from "../lib/asyncRoute.js";
import { requireStaff, requirePlatformAdmin } from "../lib/auth.js";
import { ensureStudyTables } from "../lib/studyAuth.js";
import { ensureEntitlementTables } from "../lib/entitlements.js";
import { ensureDeviceTables } from "../lib/osseviaDevices.js";
import { settleEntitlement } from "../lib/entitlementLogic.js";
import { csvCell } from "./medvrNoteCheck.js";

export const medvrOsseviaRouter = Router();
const admin = [requireStaff, requirePlatformAdmin];
const DAY = 86_400_000;

export function describeAccount(r, now = Date.now()) {
  if (!r.email_verified) return { status: "Not confirmed", daysLeft: null };
  if (!r.source) return { status: "No trial started", daysLeft: null };
  const left = settleEntitlement({ remainingSec: r.remaining_sec, clockStartedAt: r.clock_started_at }, false, now).remainingSec / 86400;
  const live = left > 0;
  const daysLeft = Math.round(left * 10) / 10;
  if (r.source === "trial") return { status: live ? "Trial" : "Trial ended", daysLeft };
  if (r.source === "granted") return { status: live ? "Granted" : "Granted, ended", daysLeft };
  return { status: live ? "Subscribed" : "Subscription ended", daysLeft };
}

async function loadAccounts() {
  await ensureStudyTables();
  await ensureEntitlementTables();
  await ensureDeviceTables();
  const rows = (await pool.query(
    `SELECT u.id, u.email, u.full_name, u.role, u.institution, u.country, u.email_verified, u.created_at, u.last_login_at,
            e.source, e.plan_key, e.remaining_sec, e.clock_started_at,
            (SELECT count(*)::int FROM ossevia_devices d WHERE d.holder_id = u.id::text) AS devices
       FROM study_users u
       LEFT JOIN LATERAL (
         SELECT source, plan_key, remaining_sec, clock_started_at FROM entitlements
          WHERE scope = 'person' AND holder_id = u.id
          ORDER BY (source = 'paid') DESC, (source = 'granted') DESC, updated_at DESC LIMIT 1) e ON true
      ORDER BY u.created_at DESC LIMIT 5000`)).rows;
  const lectures = new Map();
  try {
    for (const l of (await pool.query("SELECT host_id::text AS id, count(*)::int AS n FROM study_lectures GROUP BY host_id")).rows) lectures.set(l.id, l.n);
  } catch { /* the lectures table may not exist yet */ }
  const now = Date.now();
  return rows.map((r) => ({
    id: r.id, email: r.email, name: r.full_name, role: r.role, country: r.country || "", institution: r.institution || "",
    plan: r.plan_key || "", devices: r.devices || 0, lectures: lectures.get(String(r.id)) || 0,
    signedUp: r.created_at, lastSignIn: r.last_login_at, ...describeAccount(r, now),
  }));
}

medvrOsseviaRouter.get("/platform-admin/ossevia/accounts", ...admin, ah(async (_req, res) => {
  const all = await loadAccounts();
  const now = Date.now();
  const byStatus = {};
  const byCountry = {};
  let active7 = 0;
  let new7 = 0;
  for (const a of all) {
    byStatus[a.status] = (byStatus[a.status] || 0) + 1;
    const c = a.country || "Not given";
    byCountry[c] = (byCountry[c] || 0) + 1;
    if (a.lastSignIn && now - new Date(a.lastSignIn).getTime() < 7 * DAY) active7++;
    if (now - new Date(a.signedUp).getTime() < 7 * DAY) new7++;
  }
  const countries = Object.entries(byCountry).sort((x, y) => y[1] - x[1]).slice(0, 12).map(([country, n]) => ({ country, n }));
  res.json({ total: all.length, byStatus, countries, active7, new7, accounts: all.slice(0, 1000) });
}));

medvrOsseviaRouter.get("/platform-admin/ossevia/accounts.csv", ...admin, ah(async (_req, res) => {
  const all = await loadAccounts();
  const head = ["Name", "Email", "Role", "Country", "Institution", "Status", "Plan", "Days left", "Signed up", "Last sign-in", "Devices", "Lectures hosted"];
  const lines = [head.map(csvCell).join(",")].concat(
    all.map((a) => [a.name, a.email, a.role, a.country, a.institution, a.status, a.plan, a.daysLeft, a.signedUp, a.lastSignIn, a.devices, a.lectures].map(csvCell).join(","))
  );
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="ossevia-accounts.csv"');
  res.send("\ufeff" + lines.join("\r\n") + "\r\n");
}));
'@

NewFile 'client/src/components/OsseviaAccountsPanel.jsx' 'Ossevia accounts' @'
import { useState } from "react";
import { getToken } from "../lib/staffApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";
async function call(path) {
  const res = await fetch(`${BASE}${path}`, { headers: { Authorization: `Bearer ${getToken()}` } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : "-");

// Platform admin: every Ossevia Study account with its trial or plan and last sign-in. Account facts only: no notes, nothing studied.
export default function OsseviaAccountsPanel() {
  const [d, setD] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("All");
  const [q, setQ] = useState("");
  const load = async () => {
    setBusy(true); setError(null);
    try { setD(await call("/platform-admin/ossevia/accounts")); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  // The file comes through fetch (the sign-in is a header, not a cookie), then is handed to the browser as a download.
  const download = async () => {
    setError(null);
    try {
      const res = await fetch(`${BASE}/platform-admin/ossevia/accounts.csv`, { headers: { Authorization: `Bearer ${getToken()}` } });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Download failed (${res.status})`);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url; a.download = "ossevia-accounts.csv";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { setError(e.message); }
  };
  const btn = { fontSize: 12, padding: "3px 10px", borderRadius: 6, border: "1px solid var(--border)", background: "var(--surface, #fff)", color: "var(--ink, #101720)", cursor: "pointer" };
  const th = { textAlign: "left", fontSize: 11, padding: "6px 8px", borderBottom: "1px solid var(--border)", whiteSpace: "nowrap" };
  const td = { padding: "6px 8px", verticalAlign: "top" };
  const statuses = d ? ["All", ...Object.keys(d.byStatus)] : ["All"];
  const needle = q.trim().toLowerCase();
  const rows = d ? d.accounts.filter((a) => (filter === "All" || a.status === filter) && (!needle || `${a.name} ${a.email} ${a.country} ${a.institution}`.toLowerCase().includes(needle))) : [];
  return (
    <section className="card" style={{ padding: 16, marginTop: 14, fontSize: 12.5 }}>
      <h3 style={{ margin: "0 0 4px" }}>Ossevia accounts</h3>
      <p className="dash-sub" style={{ margin: "0 0 8px" }}>
        Everyone who signed up on the Ossevia site: country, free trial or plan, and when they last signed in. Account facts only. This page never shows notes or what anyone studied. Only you can see it or download it.
      </p>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" style={btn} disabled={busy} onClick={load}>{d ? "Refresh" : "Show the accounts"}</button>
        <button type="button" style={btn} onClick={download}>Download CSV</button>
      </div>
      {error && <p style={{ color: "var(--danger, #b00020)" }}>{error}</p>}
      {d && (
        <>
          <p style={{ margin: "10px 0 4px" }}>
            <b>{d.total}</b> accounts. <b>{d.new7}</b> new and <b>{d.active7}</b> signed in during the last 7 days.
          </p>
          <p className="dash-sub" style={{ margin: "0 0 8px" }}>
            {Object.entries(d.byStatus).map(([k, v]) => `${k}: ${v}`).join("  |  ") || "No accounts yet."}
            {d.countries.length > 0 && <><br />Countries: {d.countries.map((c) => `${c.country} ${c.n}`).join(", ")}</>}
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
            <select value={filter} onChange={(e) => setFilter(e.target.value)} style={{ fontSize: 12 }}>
              {statuses.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, country" style={{ fontSize: 12, minWidth: 220 }} />
          </div>
          {rows.length === 0 ? <p>No accounts match.</p> : (
            <div style={{ overflowX: "auto", border: "1px solid var(--border)", borderRadius: 8 }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr>{["Name / email", "Role", "Country", "Status", "Days left", "Last sign-in", "Signed up", "Devices", "Lectures"].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
                <tbody>
                  {rows.map((a) => (
                    <tr key={a.id}>
                      <td style={td}>{a.name}<br /><span className="dash-sub">{a.email}</span></td>
                      <td style={td}>{a.role}</td>
                      <td style={td}>{a.country || "-"}</td>
                      <td style={td}>{a.status}{a.plan && a.status !== "Trial" ? ` (${a.plan})` : ""}</td>
                      <td style={td}>{a.daysLeft === null ? "-" : a.daysLeft}</td>
                      <td style={td}>{day(a.lastSignIn)}</td>
                      <td style={td}>{day(a.signedUp)}</td>
                      <td style={td}>{a.devices}</td>
                      <td style={td}>{a.lectures}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {d.accounts.length < d.total && <p className="dash-sub">Showing the newest {d.accounts.length}. The CSV has everyone.</p>}
        </>
      )}
    </section>
  );
}
'@

Plan 'server/src/lib/studyAuth.js' 'ADD COLUMN IF NOT EXISTS country' @(
@'
      .then(() => pool.query("ALTER TABLE study_users ADD COLUMN IF NOT EXISTS institution TEXT"))
'@
) @(
@'
      .then(() => pool.query("ALTER TABLE study_users ADD COLUMN IF NOT EXISTS institution TEXT"))
      .then(() => pool.query("ALTER TABLE study_users ADD COLUMN IF NOT EXISTS country TEXT"))
'@
)

Plan 'server/src/routes/studyAuth.js' 'const country = ' @(
@'
    const role = req.body?.role === "lecturer" ? "lecturer" : req.body?.role === "student" ? "student" : null;
'@,
@'
      `INSERT INTO study_users (email, password_hash, full_name, role, email_verified) VALUES ($1,$2,$3,$4,false)
       ON CONFLICT (email) DO UPDATE SET password_hash = $2, full_name = $3, role = $4
       WHERE study_users.email_verified = false RETURNING id`,
      [email, hashed, fullName, role]
'@
) @(
@'
    const role = req.body?.role === "lecturer" ? "lecturer" : req.body?.role === "student" ? "student" : null;
    const country = String(req.body?.country || "").replace(/\s+/g, " ").trim().slice(0, 60) || null; // optional
'@,
@'
      `INSERT INTO study_users (email, password_hash, full_name, role, email_verified, country) VALUES ($1,$2,$3,$4,false,$5)
       ON CONFLICT (email) DO UPDATE SET password_hash = $2, full_name = $3, role = $4, country = $5
       WHERE study_users.email_verified = false RETURNING id`,
      [email, hashed, fullName, role, country]
'@
)

Plan 'client/src/pages/StudyAuth.jsx' 'setCountry' @(
@'
  const [fullName, setFullName] = useState("");
'@,
@'
        await studyApi.signup({ fullName, email, password, role });
'@,
@'
              <input id="sn" value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" required />
            </div>
'@
) @(
@'
  const [fullName, setFullName] = useState("");
  const [country, setCountry] = useState("");
'@,
@'
        await studyApi.signup({ fullName, email, password, role, country: country.trim() });
'@,
@'
              <input id="sn" value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" required />
            </div>
            <div className="field">
              <label htmlFor="sc">Country (optional)</label>
              <input id="sc" value={country} onChange={(e) => setCountry(e.target.value)} autoComplete="country-name" maxLength={60} />
              <small className="dash-sub">Helps the Ossevia team see where it is being used. You can leave it blank. The team can see your name, email, country and when you last signed in. Your notes and what you study stay private.</small>
            </div>
'@
)

Plan 'server/src/index.js' 'medvrOsseviaRouter' @(
@'
import { medvrNoteCheckRouter } from "./routes/medvrNoteCheck.js";
'@,
@'
app.use("/api", medvrNoteCheckRouter); // note tapping: "Check this note" (Claude) and "Not useful" reports; staff routes path-scoped, admin list
'@
) @(
@'
import { medvrNoteCheckRouter } from "./routes/medvrNoteCheck.js";
import { medvrOsseviaRouter } from "./routes/medvrOssevia.js";
'@,
@'
app.use("/api", medvrOsseviaRouter); // platform admin only: Ossevia accounts list and CSV (account facts, never notes)
app.use("/api", medvrNoteCheckRouter); // note tapping: "Check this note" (Claude) and "Not useful" reports; staff routes path-scoped, admin list
'@
)

Plan 'client/src/components/MedvrAccessPanel.jsx' 'OsseviaAccountsPanel' @(
@'
import TrialsCard from "./TrialsCard.jsx";
'@,
@'
    <MedvrPilotPanel institutions={data?.institutions || []} />
'@
) @(
@'
import TrialsCard from "./TrialsCard.jsx";
import OsseviaAccountsPanel from "./OsseviaAccountsPanel.jsx";
'@,
@'
    <OsseviaAccountsPanel />
    <MedvrPilotPanel institutions={data?.institutions || []} />
'@
)

# Repair garbled characters (UTF-8 text that was once read as Windows-1252). Only runs that round-trip cleanly are changed.
$fixFiles = @('DECISIONS.md','client/src/components/DepartmentPlanCard.jsx','client/src/components/MedvrPilotPanel.jsx','client/src/components/TapReportsPanel.jsx','server/src/db/pool.js')
$pat = '[\u00C2-\u00F4][\u00A0-\u00BF\u0152\u0153\u0160\u0161\u0178\u017D\u017E\u0192\u02C6\u02DC\u2013-\u203A\u20AC\u2122\u0080-\u009F]{1,3}'
$cp = [System.Text.Encoding]::GetEncoding(1252)
$strict = New-Object System.Text.UTF8Encoding($false, $true)
$ev = [System.Text.RegularExpressions.MatchEvaluator]{
  param($m)
  try { $r = $strict.GetString($cp.GetBytes($m.Value)); if ($r.Length -eq 1) { return $r } else { return $m.Value } } catch { return $m.Value }
}
$repairs = @()
foreach ($rel in $fixFiles) {
  $path = Join-Path $root $rel
  if (-not (Test-Path $path)) { continue }
  $t = [System.IO.File]::ReadAllText($path)
  $new = [regex]::Replace($t, $pat, $ev)
  if ($new -ne $t) {
    $queued = $plan | Where-Object { $_[0] -eq $path }
    if ($queued) { $queued[1] = [regex]::Replace($queued[1], $pat, $ev) } else { $script:plan += ,@($path, $new, $rel) }
    $repairs += $rel
  }
}

foreach ($p in $plan) { [System.IO.File]::WriteAllText($p[0], $p[1], $utf8); Write-Host "updated  $($p[2])" }
foreach ($r in $repairs) { Write-Host "repaired garbled characters in $r" }

$dec = Join-Path $root 'DECISIONS.md'
if ((Get-Content -LiteralPath $dec -Raw) -match 'Ossevia accounts page for the platform admin') { Write-Host 'already in DECISIONS.md' }
else {
  $entry = @'

## Ossevia accounts page for the platform admin (owner, 13 Nov)
- **Why**: the owner needs to see who is using Ossevia, from where, and whether they are on trial or subscribed, without querying the database.
- **What the page shows**: name, email, role, optional country, institution, status (Not confirmed, Trial, Trial ended, Subscribed, Granted), days left, last sign-in, sign-up date, device count and lectures hosted. Totals by status and country, new and active in the last 7 days. Search and status filter, plus a CSV download. It is in the Varsitor platform-admin area (Ossevia access panel) and both routes are platform-admin only.
- **What it never shows**: notes, concept packs, lecture content or anything a person studied. Account facts only.
- **Country**: an optional field on the Ossevia sign-up form with a plain notice of what the team can see. Accounts made before this change show no country. It is not detected from the IP address on purpose.
- **Privacy**: personal data of Nigerian and other users (NDPA 2023). The sign-up notice states what is visible. Do not share the CSV outside the team.
- **Also**: repaired garbled characters (UTF-8 read as Windows-1252, e.g. the stray "A-circumflex" before a dot) in DECISIONS.md, DepartmentPlanCard.jsx, MedvrPilotPanel.jsx, TapReportsPanel.jsx and server/src/db/pool.js. Installers must stay pure ASCII.
- **Files**: `server/src/routes/medvrOssevia.js` (new), `client/src/components/OsseviaAccountsPanel.jsx` (new), `server/src/routes/studyAuth.js`, `server/src/lib/studyAuth.js`, `server/src/index.js`, `client/src/pages/StudyAuth.jsx`, `client/src/components/MedvrAccessPanel.jsx`, plus the repaired files.
'@
  [System.IO.File]::AppendAllText($dec, ($entry -replace "`r?`n", "`n"), $utf8)
  Write-Host 'added    DECISIONS.md entry'
}
Write-Host ''
Write-Host 'Next:'
Write-Host '  cd client; npm run build; cd ..'
Write-Host '  git add server/src/routes/medvrOssevia.js client/src/components/OsseviaAccountsPanel.jsx server/src/routes/studyAuth.js server/src/lib/studyAuth.js server/src/index.js client/src/pages/StudyAuth.jsx client/src/components/MedvrAccessPanel.jsx client/src/components/DepartmentPlanCard.jsx client/src/components/MedvrPilotPanel.jsx client/src/components/TapReportsPanel.jsx server/src/db/pool.js DECISIONS.md'
Write-Host '  git commit -m "Ossevia accounts page for the platform admin, optional country at sign-up, repair garbled characters"; then push and merge to main'
