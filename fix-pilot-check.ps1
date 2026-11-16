# Ossevia: "Why can't this student see Ossevia?" check in the platform-admin pilot panel.
# Run from the repo root:  powershell -ExecutionPolicy Bypass -File .\fix-pilot-check.ps1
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

Plan 'server/src/routes/medvrPilot.js' '/check"' @(
@'
import { ensurePilotSchema, pilotSettings, logPilotEvent, purgeOldPilotEvents, CONSENT_VERSION, DEFAULT_CONSENT } from "../lib/medvrPilot.js";
'@,
@'
import { ensureMedvrSwitch } from "../lib/medvrSwitch.js";
'@,
@'
// ---------- student ----------
'@
) @(
@'
import { ensurePilotSchema, pilotSettings, logPilotEvent, purgeOldPilotEvents, pilotAccessFor, CONSENT_VERSION, DEFAULT_CONSENT } from "../lib/medvrPilot.js";
'@,
@'
import { ensureMedvrSwitch, medvrOpenFor } from "../lib/medvrSwitch.js";
'@,
@'
// Why can't this student see Ossevia? Every condition, in plain words, so the platform admin can see what is missing.
medvrPilotRouter.get("/platform-admin/medvr-pilot/:iid/check", ...admin, ah(async (req, res) => {
  const i = await inst(req, res);
  if (!i) return;
  const matric = String(req.query.matric || "").replace(/\s+/g, "").toUpperCase();
  if (!matric) return res.status(400).json({ error: "Type the student's matric number." });
  const s = (await pool.query("SELECT id, full_name, matric_number, status FROM students WHERE institution_id = $1 AND matric_number = $2", [i.id, matric])).rows[0];
  if (!s) {
    const other = (await pool.query("SELECT 1 FROM students WHERE matric_number = $1 LIMIT 1", [matric])).rowCount;
    return res.json({ found: false, matric, verdict: other
      ? "This matric number belongs to a student of a different institution, so it cannot be added here. Choose that institution in the list above."
      : "No student with this matric number was found. Check the number (spaces and letter case do not matter)." });
  }
  const settings = pilotSettings(i.medvr_pilot_settings);
  const row = (await pool.query("SELECT status, consent_at, consent_version FROM medvr_pilot_students WHERE institution_id = $1 AND student_id = $2", [i.id, s.id])).rows[0];
  const open = await medvrOpenFor(i.id, "student");
  const access = await pilotAccessFor(i.id, s.id);
  const inactive = ["graduated", "suspended", "withdrawn", "applicant"].includes(s.status);
  const checks = [
    { label: "The pilot is switched on", ok: !!i.medvr_pilot_on, fix: "Press \"Start the pilot\"." },
    { label: "The impact assessment box is ticked and saved", ok: settings.dpiaDone, fix: "Tick it under Privacy settings and press \"Save privacy settings\". Without it the pilot is ignored." },
    { label: "The student is in the pilot list", ok: !!row && row.status !== "withdrawn", fix: row ? "They were removed or left the pilot. Add their matric number again." : "Paste their matric number and press \"Add to the pilot\"." },
    { label: "The student's account is active", ok: !inactive, fix: "Their account status is \"" + s.status + "\", so they were skipped when added." },
    { label: "Access is not paused", ok: !row || row.status !== "locked", fix: "Their access was paused by the camera check. Tick them and press \"Unblock ticked\"." },
  ];
  const problems = checks.filter((c) => !c.ok);
  res.json({
    found: true, name: s.full_name, matric: s.matric_number, accountStatus: s.status,
    pilotStatus: row?.status || null, agreed: !!row?.consent_at && row?.consent_version === CONSENT_VERSION,
    labOpenForEveryone: open, seesOssevia: !!access, checks: checks.map((c) => ({ label: c.label, ok: c.ok, fix: c.ok ? "" : c.fix })),
    verdict: problems.length
      ? "Not yet: fix the items marked Problem."
      : "All set on the server: this student should see the Ossevia button and open it through the pilot, with the consent screen first. If they still do not, ask them to sign out and in again and refresh the page (Ctrl+Shift+R), or reopen the app, because the app keeps an old copy of itself.",
  });
}));

// ---------- student ----------
'@
)

Plan 'client/src/components/MedvrPilotPanel.jsx' 'checkStudent' @(
@'
  const [notice, setNotice] = useState(null);

'@,
@'
  const students = data?.students || [];
'@,
@'
          <details open={!data.settings.dpiaDone} style=
'@
) @(
@'
  const [notice, setNotice] = useState(null);
  const [chk, setChk] = useState("");
  const [chkOut, setChkOut] = useState(null);

'@,
@'
  const checkStudent = async () => {
    setBusy(true); setError(null);
    try { setChkOut(await call(`/platform-admin/medvr-pilot/${iid}/check?matric=${encodeURIComponent(chk)}`)); } catch (e) { setError(e.message); setChkOut(null); } finally { setBusy(false); }
  };
  const students = data?.students || [];
'@,
@'
          <div style={{ border: "1px solid var(--border)", borderRadius: 8, padding: "8px 10px", marginBottom: 12 }}>
            <strong>Why can't a student see Ossevia?</strong>
            <div style={{ display: "flex", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
              <input style={{ ...input, minWidth: 240 }} value={chk} onChange={(e) => setChk(e.target.value)} placeholder="Matric number" aria-label="Matric number" />
              <button type="button" style={btn} disabled={busy || !chk.trim()} onClick={checkStudent}>Check</button>
            </div>
            {chkOut && (
              <div style={{ marginTop: 8 }}>
                {chkOut.found && <div style={{ fontWeight: 600 }}>{chkOut.name} <span className="dash-sub" style={{ fontSize: 11 }}>· {chkOut.matric}</span></div>}
                {chkOut.checks && (
                  <ul style={{ margin: "6px 0", paddingLeft: 18 }}>
                    {chkOut.checks.map((c) => <li key={c.label}><strong>{c.ok ? "OK" : "Problem"}</strong>: {c.label}{c.ok ? "" : ` - ${c.fix}`}</li>)}
                  </ul>
                )}
                {chkOut.found && <p className="dash-sub" style={{ ...sm, margin: "4px 0" }}>Lab for all students of this institution: {chkOut.labOpenForEveryone ? "open" : "closed"} (the pilot works either way). {chkOut.agreed ? "The student has agreed to take part." : "The student has not agreed yet."}</p>}
                <p style={{ ...sm, margin: "4px 0", fontWeight: 600 }}>{chkOut.verdict}</p>
              </div>
            )}
          </div>

          <details open={!data.settings.dpiaDone} style=
'@
)

foreach ($p in $plan) { [System.IO.File]::WriteAllText($p[0], $p[1], $utf8); Write-Host "updated  $($p[2])" }

$dec = Join-Path $root 'DECISIONS.md'
if ((Get-Content -LiteralPath $dec -Raw) -match 'Pilot check: why a student cannot see Ossevia') { Write-Host 'already in DECISIONS.md' }
else {
  $entry = @'

## Pilot check: why a student cannot see Ossevia (owner, 12 Nov)
- **Why**: an invited pilot student did not see Ossevia although the institution's student switch was closed. The pilot is meant to work with the switch closed, so the cause is one of the pilot's own conditions, and it was invisible.
- **Change**: the platform-admin pilot panel has a "Why can't a student see Ossevia?" box. Type a matric number and it lists each condition (pilot on, impact assessment saved, student in the list and not removed, account active, not paused) as OK or Problem with the fix, and says whether the lab is open for everyone.
- **Files**: `server/src/routes/medvrPilot.js` (`GET /platform-admin/medvr-pilot/:iid/check`), `client/src/components/MedvrPilotPanel.jsx`, `DECISIONS.md`.
- **Not checked here**: a live run; it reads the same functions the student's access uses, so its verdict matches what the student gets.
'@
  [System.IO.File]::AppendAllText($dec, ($entry -replace "`r?`n", "`n"), $utf8)
  Write-Host 'added    DECISIONS.md entry'
}
Write-Host ''
Write-Host 'Next:'
Write-Host '  cd client; npm run build; cd ..'
Write-Host '  git add server client DECISIONS.md'
Write-Host '  git commit -m "Pilot: add a check for why a student cannot see Ossevia"; then push and merge to main'
