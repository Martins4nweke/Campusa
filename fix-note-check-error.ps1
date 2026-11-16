# Ossevia: "Check this note" showed only "Internal error". It now says what went wrong (for example the AI key is missing on the server).
# Run from the repo root:  powershell -ExecutionPolicy Bypass -File .\fix-note-check-error.ps1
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





Plan 'server/src/routes/medvrNoteCheck.js' 'noteCheckFailed' @(
@'
  await ensureReports();
  const flags = cleanFlags(await askClaude(items), items);
  if (!flags) return res.status(502).json({ error: "The AI answer could not be read. Please try again." });
  for (const f of flags) {
    await pool.query("INSERT INTO medvr_tap_reports (institution_id, staff_id, source, sentence, tapped, opened, problem) VALUES ($1,$2,'ai',$3,$4,$5,$6)",
      [req.staff.institutionId || null, req.staff.staffId, f.sentence, f.part, f.opens, f.problem]).catch(() => {});
  }
  res.json({ checked: items.length, flags });
}));
'@,
@'
  const sentence = clip(req.body?.sentence, 400);
  if (!sentence) return res.status(400).json({ error: "Nothing to report." });
  await ensureReports();
  await pool.query(
'@
) @(
@'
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
'@,
@'
  const sentence = clip(req.body?.sentence, 400);
  if (!sentence) return res.status(400).json({ error: "Nothing to report." });
  try { await ensureReports(); } catch (err) { console.error("[tap-report] table:", err.message); return res.status(500).json({ error: "The report could not be saved.", detail: req.staff.isPlatformAdmin ? String(err.message).slice(0, 200) : undefined }); }
  await pool.query(
'@
)

Plan 'client/src/lib/noteCheckApi.js' 'data.detail' @(
@'
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
'@
) @(
@'
  if (!res.ok) throw new Error((data.error || `Request failed (${res.status})`) + (data.detail ? ` (${data.detail})` : ""));
'@
)

foreach ($p in $plan) { [System.IO.File]::WriteAllText($p[0], $p[1], $utf8); Write-Host "updated  $($p[2])" }

$dec = Join-Path $root 'DECISIONS.md'
if ((Get-Content -LiteralPath $dec -Raw) -match 'Check this note: say what went wrong') { Write-Host 'already in DECISIONS.md' }
else {
  $entry = @'

## Check this note: say what went wrong (owner, 12 Nov)
- **Why**: pressing "Check this note" showed only "Internal error". The server's generic error handler hides the message of any 5xx error, so a missing AI key (503) or an AI service error (502) looked like a crash.
- **Change**: the note-check route now answers with its own message (for example "The AI service is not set up yet."), and for a platform admin adds a short technical detail. The client shows both. A failure to create the report table on "Not useful" is answered the same way.
- **Files**: `server/src/routes/medvrNoteCheck.js`, `client/src/lib/noteCheckApi.js`, `DECISIONS.md`.
- **Likely cause to confirm**: `ANTHROPIC_API_KEY` (and optionally `MEDVR_AI_MODEL`) is set on the Ossevia Study server for Make 3D-ready but may not be set on the main Varsitor server, which now runs "Check this note".
'@
  [System.IO.File]::AppendAllText($dec, ($entry -replace "`r?`n", "`n"), $utf8)
  Write-Host 'added    DECISIONS.md entry'
}
Write-Host ''
Write-Host 'Next:'
Write-Host '  cd client; npm run build; cd ..'
Write-Host '  git add server client DECISIONS.md'
Write-Host '  git commit -m "Check this note: say what went wrong instead of Internal error"; then push and merge to main'
