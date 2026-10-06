# Varsitor - faster bulk roster delete (2026-10-06)
# Deleting many students from a roster no longer makes hundreds of database calls (fixes 'Connection terminated unexpectedly').
# 
$ErrorActionPreference = "Stop"
$root = "C:\Users\USER\Projects\invigil-app"
Set-Location $root
function Fail($m) { Write-Host ("STOPPED: " + $m) -ForegroundColor Red; exit 1 }
function ReadProjFile($p) { [System.IO.File]::ReadAllText((Join-Path $root $p)) }
function WriteProjFile($p, $t) { [System.IO.File]::WriteAllText((Join-Path $root $p), $t, (New-Object System.Text.UTF8Encoding($false))) }
function DecodeText($s) { [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String(($s -replace '\s',''))) }
$specText = DecodeText @'
W3siZmlsZSI6ICJzZXJ2ZXJcXHNyY1xccm91dGVzXFxjb3Vyc2VzLmpzIiwgImhhcyI6ICJoYXNIaXN0b3J5IiwgImVkaXRzIjog
W3sicmVwbGFjZSI6IHRydWUsICJwYXR0ZXJuIjogImNvbnN0IGRlbGV0ZWRJZHMgPSBcXFtcXF07XFxyP1xcbiAgY29uc3Qgc2tp
cHBlZCA9IFxcW1xcXTtcXHI/XFxuICBmb3IgXFwoY29uc3QgZW50cnkgb2Ygcm9zdGVyUmVzXFwucm93c1xcKSBcXHtbXFxzXFxT
XSo/XFxyP1xcbiAgXFx9XFxyP1xcbiAgaWYgXFwoZGVsZXRlZElkc1xcLmxlbmd0aFxcKSBcXHsiLCAidGV4dCI6ICIvLyBPbmUg
bG9va3VwIGZvciBldmVyeW9uZSB3aXRoIGV4YW0gaGlzdG9yeSBhbmQgT05FIGRlbGV0ZSBmb3IgdGhlIHJlc3QgLVxuICAvLyBu
b3QgdHdvIGRhdGFiYXNlIHJvdW5kLXRyaXBzIHBlciBzdHVkZW50LCB3aGljaCBtYWRlIGJpZyByb3N0ZXIgZGVsZXRlcyBzbG93
XG4gIC8vIGVub3VnaCBmb3IgdGhlIGRhdGFiYXNlIGNvbm5lY3Rpb24gdG8gZHJvcCAoXCJDb25uZWN0aW9uIHRlcm1pbmF0ZWQg
dW5leHBlY3RlZGx5XCIpLlxuICBjb25zdCBlbnRyaWVzID0gcm9zdGVyUmVzLnJvd3M7XG4gIGNvbnN0IGhpc3RSZXMgPSBhd2Fp
dCBwb29sLnF1ZXJ5KFxuICAgIGBTRUxFQ1QgRElTVElOQ1Qgc3QubWF0cmljX251bWJlclxuICAgICBGUk9NIGV4YW1fc2Vzc2lv
bnMgc1xuICAgICBKT0lOIGV4YW1zIGUgT04gZS5pZCA9IHMuZXhhbV9pZFxuICAgICBKT0lOIHN0dWRlbnRzIHN0IE9OIHN0Lmlk
ID0gcy5zdHVkZW50X2lkXG4gICAgIFdIRVJFIGUuY291cnNlX2lkID0gJDEgQU5EIHN0Lmluc3RpdHV0aW9uX2lkID0gJDIgQU5E
IHN0Lm1hdHJpY19udW1iZXIgPSBBTlkoJDM6OnRleHRbXSlgLFxuICAgIFtjb3Vyc2UuaWQsIGNvdXJzZS5pbnN0aXR1dGlvbl9p
ZCwgZW50cmllcy5tYXAoKGUpID0+IGUubWF0cmljX251bWJlcildXG4gICk7XG4gIGNvbnN0IGhhc0hpc3RvcnkgPSBuZXcgU2V0
KGhpc3RSZXMucm93cy5tYXAoKHIpID0+IHIubWF0cmljX251bWJlcikpO1xuICBjb25zdCBkZWxldGVkSWRzID0gW107XG4gIGNv
bnN0IHNraXBwZWQgPSBbXTtcbiAgZm9yIChjb25zdCBlbnRyeSBvZiBlbnRyaWVzKSB7XG4gICAgaWYgKGhhc0hpc3RvcnkuaGFz
KGVudHJ5Lm1hdHJpY19udW1iZXIpKSBza2lwcGVkLnB1c2goeyBpZDogZW50cnkuaWQsIGZ1bGxOYW1lOiBlbnRyeS5mdWxsX25h
bWUgfSk7XG4gICAgZWxzZSBkZWxldGVkSWRzLnB1c2goZW50cnkuaWQpO1xuICB9XG4gIGlmIChkZWxldGVkSWRzLmxlbmd0aCkg
e1xuICAgIGF3YWl0IHBvb2wucXVlcnkoXCJERUxFVEUgRlJPTSBjb3Vyc2Vfcm9zdGVyIFdIRVJFIGlkID0gQU5ZKCQxOjp1dWlk
W10pXCIsIFtkZWxldGVkSWRzXSk7XG4gIH1cbiAgaWYgKGRlbGV0ZWRJZHMubGVuZ3RoKSB7In1dfV0=
'@
$filesText = DecodeText @'
W10=
'@
$spec = @($specText | ConvertFrom-Json | ForEach-Object { $_ })
$newFiles = @($filesText | ConvertFrom-Json | ForEach-Object { $_ })
foreach ($s in $spec) { if (-not (Test-Path (Join-Path $root $s.file))) { Fail ($s.file + " not found - are you in the right project folder?") } }
foreach ($f in $newFiles) { $dir = Split-Path (Join-Path $root $f.path) -Parent; if (-not (Test-Path $dir)) { Fail ("Folder not found: " + $dir) } }
$bak = Join-Path $root ("bak-rosterfix-" + (Get-Date -Format "yyyyMMdd-HHmmss"))
New-Item -ItemType Directory -Path $bak | Out-Null
foreach ($s in $spec) { Copy-Item (Join-Path $root $s.file) (Join-Path $bak ($s.file -replace '\\','_')) }
foreach ($f in $newFiles) { $full = Join-Path $root $f.path; if (Test-Path $full) { Copy-Item $full (Join-Path $bak ($f.path -replace '\\','_')) } }
$created = @()
try {
  foreach ($s in $spec) {
    $t = ReadProjFile $s.file
    if ($t.Contains($s.has)) { Write-Host ("already done: " + $s.file); continue }
    $crlf = $t.Contains("`r`n")
    foreach ($e in @($s.edits)) {
      $ms = [regex]::Matches($t, $e.pattern)
      if ($ms.Count -ne 1) { throw ($s.file + ": could not find the place to change (found " + $ms.Count + " matches). This file differs from what was expected.") }
      $m = $ms[0]
      $ins = $e.text
      if ($crlf) { $ins = $ins -replace "`r?`n", "`r`n" }
      if ($e.replace) { $t = $t.Substring(0, $m.Index) + $ins + $t.Substring($m.Index + $m.Length) }
      else { $t = $t.Substring(0, $m.Index + $m.Length) + $ins + $t.Substring($m.Index + $m.Length) }
    }
    WriteProjFile $s.file $t
    Write-Host ("updated: " + $s.file)
  }
  foreach ($f in $newFiles) {
    $full = Join-Path $root $f.path
    $existed = Test-Path $full
    WriteProjFile $f.path (DecodeText $f.b64)
    if (-not $existed) { $created += $full }
    Write-Host ("written: " + $f.path)
  }
} catch {
  Write-Host ("ERROR: " + $_) -ForegroundColor Red
  foreach ($s in $spec) { Copy-Item (Join-Path $bak ($s.file -replace '\\','_')) (Join-Path $root $s.file) -Force }
  foreach ($f in $newFiles) { $b = Join-Path $bak ($f.path -replace '\\','_'); if (Test-Path $b) { Copy-Item $b (Join-Path $root $f.path) -Force } }
  foreach ($c in $created) { Remove-Item $c -Force }
  Write-Host "Rolled back. Nothing changed. Send this message to Claude." -ForegroundColor Yellow
  exit 1
}
Write-Host ""
Write-Host "SUCCESS. Next steps:" -ForegroundColor Green
Write-Host "  1) Remove-Item .\bak-*  -Recurse -Force" -ForegroundColor Green
Write-Host "  2) powershell -ExecutionPolicy Bypass -File .\pre-commit-check.ps1" -ForegroundColor Green
Write-Host "  3) git add -A ; git commit -m 'Fix: bulk roster delete in one database call' ; git push" -ForegroundColor Green
