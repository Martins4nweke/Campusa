# Ossevia logo in the staff and student side menus, drawn in the page. 17 Nov 2026.
# Adds 1 file (OsseviaMark.jsx), changes 3 (StaffNav.jsx, StudentNav.jsx: one import and one line each; DECISIONS.md: one entry).
# Checks everything before it writes, backs up what it changes, then checks every file again afterwards.
# It does not commit or push.
param([string]$Root = "")
$ErrorActionPreference = "Stop"
if (-not $Root) { $Root = if (Test-Path ".\client\src\components") { (Get-Location).Path } else { "C:\Users\USER\Projects\invigil-app" } }
if (-not (Test-Path (Join-Path $Root "client\src\components"))) { Write-Host "STOPPED: no client\src\components in $Root. Run this from your Varsitor folder." -ForegroundColor Red; exit 1 }
Set-Location $Root
function Stop-Om($m) { Write-Host ("STOPPED (nothing was changed): " + $m) -ForegroundColor Red; exit 1 }
function Get-OmPath($rel) { Join-Path $Root ($rel -replace '/', [IO.Path]::DirectorySeparatorChar) }
function Read-OmText($rel) { [IO.File]::ReadAllText((Get-OmPath $rel)) }
function Write-OmText($rel, $t) { [IO.File]::WriteAllText((Get-OmPath $rel), $t, (New-Object System.Text.UTF8Encoding($false))) }
function Get-OmHash([string]$t) { $b = [Text.Encoding]::UTF8.GetBytes($t.Replace("`r`n", "`n")); (([Security.Cryptography.SHA256]::Create().ComputeHash($b)) | ForEach-Object { $_.ToString("x2") }) -join "" }
function ConvertFrom-OmBase64($s) { [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String(($s -replace '\s', ''))) }
function Get-OmCount($t, $a) { ([regex]::Matches($t, [regex]::Escape($a))).Count }
function ConvertTo-OmEol($t, $s) { if ($t.Contains("`r`n")) { $s.Replace("`r`n", "`n").Replace("`n", "`r`n") } else { $s.Replace("`r`n", "`n") } }
function Test-OmPatch($t, $pairs) {
  $allNew = $true; $allOld = $true
  foreach ($p in $pairs) { $o = ConvertTo-OmEol $t $p[0]; $n = ConvertTo-OmEol $t $p[1]
    if ((Get-OmCount $t $n) -lt 1) { $allNew = $false }
    if ((Get-OmCount $t $o) -ne 1) { $allOld = $false } }
  if ($allNew) { return "done" }; if ($allOld) { return "ready" }; return "bad"
}
function Invoke-OmPatch($t, $pairs) { foreach ($p in $pairs) { $t = $t.Replace((ConvertTo-OmEol $t $p[0]), (ConvertTo-OmEol $t $p[1])) }; return $t }

$NEWF = @(,@("client/src/components/OsseviaMark.jsx", "88d2d332b5a8666582880cefbff6763c7091faf659284ba3edf2ceb0ecdb382b"))
$F_ST = "client/src/components/StaffNav.jsx"; $F_SU = "client/src/components/StudentNav.jsx"; $F_DEC = "DECISIONS.md"
$body = @{}
$body["client/src/components/OsseviaMark.jsx"] = ConvertFrom-OmBase64 @'
Ly8gVGhlIE9zc2V2aWEgbG9nbywgZHJhd24gaW4gdGhlIHBhZ2UgKHNhbWUgZHJhd2luZyBhcyBwdWJsaWMvbWVkdnItbWFyay5zdmcpIHNvIGl0IHNob3dzIGV2ZW4gd2l0aCBubyBuZXR3b3JrOgovLyBpdCBpcyBjb2RlLCBub3QgYSBzZXBhcmF0ZSBwaWN0dXJlIGZpbGUgdG8gZmV0Y2guIFVzZWQgYnkgdGhlIHN0YWZmIGFuZCBzdHVkZW50IHNpZGUgbWVudXMuCmV4cG9ydCBkZWZhdWx0IGZ1bmN0aW9uIE9zc2V2aWFNYXJrKHsgc2l6ZSA9IDIwLCBjbGFzc05hbWUgPSAiIiwgc3R5bGUgfSkgewogIHJldHVybiAoCiAgICA8c3ZnIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgdmlld0JveD0iMCAwIDI1NiAyNTYiIHdpZHRoPXtzaXplfSBoZWlnaHQ9e3NpemV9IGNsYXNzTmFtZT17Y2xhc3NOYW1lfSBzdHlsZT17c3R5bGV9IGFyaWEtaGlkZGVuPSJ0cnVlIiBmb2N1c2FibGU9ImZhbHNlIj4KICAgICAgPHJlY3Qgd2lkdGg9IjI1NiIgaGVpZ2h0PSIyNTYiIHJ4PSI1NiIgZmlsbD0iIzE2MzAzYSIgLz4KICAgICAgPHBhdGggZD0iTTEyOCAzOCBBOTAgOTAgMCAxIDAgMjE4IDEyOCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjM2ZiOTlhIiBzdHJva2VXaWR0aD0iMjIiIHN0cm9rZUxpbmVjYXA9InJvdW5kIiAvPgogICAgICA8cGF0aCBkPSJNMjE4IDEyOCBBOTAgOTAgMCAwIDAgMTI4IDM4IiBmaWxsPSJub25lIiBzdHJva2U9IiNkOWE0NDEiIHN0cm9rZVdpZHRoPSIyMiIgc3Ryb2tlTGluZWNhcD0icm91bmQiIC8+CiAgICAgIDxyZWN0IHg9IjExNyIgeT0iODMiIHdpZHRoPSIyMiIgaGVpZ2h0PSI5MCIgcng9IjYiIGZpbGw9IiNmNGY3ZjUiIC8+CiAgICAgIDxyZWN0IHg9IjgzIiB5PSIxMTciIHdpZHRoPSI5MCIgaGVpZ2h0PSIyMiIgcng9IjYiIGZpbGw9IiNmNGY3ZjUiIC8+CiAgICA8L3N2Zz4KICApOwp9Cg==
'@
$dec = ConvertFrom-OmBase64 @'
CgojIyBPc3NldmlhIGxvZ28gaW4gdGhlIHNpZGUgbWVudXMgZHJhd24gaW4gdGhlIHBhZ2UgKDIwMjYtMTEtMTcpCi0gV2h5OiB3aGVuIHRoZSBuZXR3b3JrIGRyb3BwZWQsIG9ubHkgdGhlIE9zc2V2aWEgZW50cnkgaW4gdGhlIHN0YWZmIGFuZCBzdHVkZW50IHNpZGUgbWVudXMgbG9zdCBpdHMgaWNvbi4gRXZlcnkgb3RoZXIgaWNvbiBpcyBkcmF3biBieSB0aGUgcGFnZSBpdHNlbGY7IHRoZSBPc3NldmlhIG9uZSB3YXMgYSBzZXBhcmF0ZSBwaWN0dXJlIGZpbGUgKGAvbWVkdnItbWFyay5zdmdgKSBmZXRjaGVkIGZyb20gdGhlIHNlcnZlciwgc28gaXQgZmFpbGVkIHdoZW5ldmVyIHRoYXQgZmlsZSB3YXMgbm90IGFscmVhZHkgc2F2ZWQgb24gdGhlIGRldmljZS4KLSBDaGFuZ2U6IG5ldyBgY29tcG9uZW50cy9Pc3NldmlhTWFyay5qc3hgIGRyYXdzIHRoZSBzYW1lIGxvZ28gYXMgaW5saW5lIFNWRyAodGhlIHNhbWUgc2hhcGVzIGFuZCBjb2xvdXJzIGFzIGBwdWJsaWMvbWVkdnItbWFyay5zdmdgLCA1MTkgYnl0ZXMgb2YgZHJhd2luZyBpbnN0cnVjdGlvbnMpOyBgU3RhZmZOYXYuanN4YCBhbmQgYFN0dWRlbnROYXYuanN4YCB1c2UgaXQgaW5zdGVhZCBvZiB0aGUgYDxpbWc+YC4gVGhlIHBpY3R1cmUgZmlsZSBzdGF5czogdGhlIHNpZ24taW4sIGRhc2hib2FyZCBhbmQgb2ZmbGluZSBwYWdlcyBzdGlsbCB1c2UgaXQuCi0gVGVzdGVkOiB0aGUgY29tcG9uZW50IHJlbmRlcnMgdGhlIHNhbWUgZHJhd2luZyBhcyB0aGUgZmlsZSAoc2VydmVyLXNpZGUgcmVuZGVyIGNvbXBhcmVkIGJ5IGV5ZSBpbiBtYXJrdXApOyBpbnN0YWxsZXIgZmlsZXMgY2hlY2tlZCBieSBoYXNoLiBOb3QgcnVuIGhlcmU6IHNjcmVlbnNob3RzLCBsaW50LCB0aGUgcHJvZHVjdGlvbiBidWlsZCwgYW5kIGEgcmVhbCBuZXR3b3JrLW9mZiB0ZXN0IGluIHRoZSBicm93c2VyLgo=
'@
$P_1 = @((ConvertFrom-OmBase64 'aW1wb3J0IE5hdkljb24gZnJvbSAiLi9OYXZJY29ucy5qc3giOwo='), (ConvertFrom-OmBase64 'aW1wb3J0IE5hdkljb24gZnJvbSAiLi9OYXZJY29ucy5qc3giOwppbXBvcnQgT3NzZXZpYU1hcmsgZnJvbSAiLi9Pc3NldmlhTWFyay5qc3giOwo='))
$P_2 = @((ConvertFrom-OmBase64 'ICAgICAgPGltZyBzcmM9Ii9tZWR2ci1tYXJrLnN2ZyIgYWx0PSIiIHdpZHRoPSIyMCIgaGVpZ2h0PSIyMCIgY2xhc3NOYW1lPSJzdGFmZi1zaWRlLWxvZ28iIHN0eWxlPXt7IGZsZXg6ICJub25lIiwgYm9yZGVyUmFkaXVzOiA1IH19IC8+Cg=='), (ConvertFrom-OmBase64 'ICAgICAgPE9zc2V2aWFNYXJrIHNpemU9ezIwfSBjbGFzc05hbWU9InN0YWZmLXNpZGUtbG9nbyIgc3R5bGU9e3sgZmxleDogIm5vbmUiLCBib3JkZXJSYWRpdXM6IDUgfX0gLz4K'))
$P_3 = @((ConvertFrom-OmBase64 'aW1wb3J0IE5hdkljb24gZnJvbSAiLi9OYXZJY29ucy5qc3giOwo='), (ConvertFrom-OmBase64 'aW1wb3J0IE5hdkljb24gZnJvbSAiLi9OYXZJY29ucy5qc3giOwppbXBvcnQgT3NzZXZpYU1hcmsgZnJvbSAiLi9Pc3NldmlhTWFyay5qc3giOwo='))
$P_4 = @((ConvertFrom-OmBase64 'ICAgICAgICAgIDxpbWcgc3JjPSIvbWVkdnItbWFyay5zdmciIGFsdD0iIiB3aWR0aD0iMjAiIGhlaWdodD0iMjAiIGNsYXNzTmFtZT0ic3RhZmYtc2lkZS1sb2dvIiBzdHlsZT17eyBmbGV4OiAibm9uZSIsIGJvcmRlclJhZGl1czogNSB9fSAvPgo='), (ConvertFrom-OmBase64 'ICAgICAgICAgIDxPc3NldmlhTWFyayBzaXplPXsyMH0gY2xhc3NOYW1lPSJzdGFmZi1zaWRlLWxvZ28iIHN0eWxlPXt7IGZsZXg6ICJub25lIiwgYm9yZGVyUmFkaXVzOiA1IH19IC8+Cg=='))
$ST_H = @(,$P_1) + @(,$P_2); $SU_H = @(,$P_3) + @(,$P_4)
foreach ($x in $NEWF) { if ((Get-OmHash $body[$x[0]]) -ne $x[1]) { Stop-Om "this installer is damaged (a file inside it does not match its hash). Download it again." } }

# ---- check first, change nothing yet
foreach ($f in $F_ST, $F_SU, $F_DEC) { if (-not (Test-Path (Get-OmPath $f))) { Stop-Om "$f not found." } }
$st = Read-OmText $F_ST; $sST = Test-OmPatch $st $ST_H
if ($sST -eq "bad") { Stop-Om "$F_ST does not have the lines this installer looks for (changed by hand?). Send the file to Claude." }
$su = Read-OmText $F_SU; $sSU = Test-OmPatch $su $SU_H
if ($sSU -eq "bad") { Stop-Om "$F_SU does not have the lines this installer looks for (changed by hand?). Send the file to Claude." }
$d = Read-OmText $F_DEC
$decDone = $d.Contains("## Ossevia logo in the side menus drawn in the page")

# ---- back up and write
$bak = Join-Path $Root ("bak-ossevia-logo-" + (Get-Date -Format "yyyyMMdd-HHmmss-fff"))
New-Item -ItemType Directory -Path $bak | Out-Null
foreach ($f in @($NEWF | ForEach-Object { $_[0] }) + @($F_ST, $F_SU, $F_DEC)) { if (Test-Path (Get-OmPath $f)) { Copy-Item (Get-OmPath $f) (Join-Path $bak ($f -replace '/', '_')) } }
$done = @()
foreach ($x in $NEWF) {
  $f = $x[0]
  if ((Test-Path (Get-OmPath $f)) -and ((Get-OmHash (Read-OmText $f)) -eq $x[1])) { $done += "$f  (already up to date)"; continue }
  Write-OmText $f $body[$f]; $done += "$f  (new)"
}
foreach ($x in @(@($F_ST, $st, $ST_H, $sST), @($F_SU, $su, $SU_H, $sSU))) {
  if ($x[3] -eq "done") { $done += "$($x[0])  (already up to date)" } else { Write-OmText $x[0] (Invoke-OmPatch $x[1] $x[2]); $done += "$($x[0])  (1 import and 1 line changed)" } }
if ($decDone) { $done += "$F_DEC  (already up to date)" } else { Write-OmText $F_DEC ($d + (ConvertTo-OmEol $d $dec)); $done += "$F_DEC  (entry added)" }

# ---- check afterwards
$bad = @()
foreach ($x in $NEWF) { if ((Get-OmHash (Read-OmText $x[0])) -ne $x[1]) { $bad += $x[0] } }
if ((Test-OmPatch (Read-OmText $F_ST) $ST_H) -ne "done") { $bad += $F_ST }
if ((Test-OmPatch (Read-OmText $F_SU) $SU_H) -ne "done") { $bad += $F_SU }
if (-not (Read-OmText $F_DEC).Contains("## Ossevia logo in the side menus drawn in the page")) { $bad += $F_DEC }
if ($bad.Count) { Write-Host ("CHECK FAILED for: " + ($bad -join ", ") + ". Your old files are in " + $bak) -ForegroundColor Red; exit 1 }
Write-Host "Ossevia logo change installed and checked:" -ForegroundColor Green
$done | ForEach-Object { Write-Host ("  " + $_) }
Write-Host ("Backup: " + $bak)
Write-Host "Next: npm run dev in client, check the Ossevia icon in both side menus, then commit and push yourself." -ForegroundColor Green
