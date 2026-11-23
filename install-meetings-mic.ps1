# Meetings: Unmute that never answers gets a time limit and a help box; microphone lines in the field-test log. 17 Nov 2026.
# Changes client/src/pages/MeetingRoom.jsx and adds one entry to DECISIONS.md. Checks first, backs up, checks again. It does not commit or push.
param([string]$Root = "")
$ErrorActionPreference = "Stop"
if (-not $Root) { $Root = if (Test-Path ".\client\src") { (Get-Location).Path } else { "C:\Users\USER\Projects\invigil-app" } }
if (-not (Test-Path (Join-Path $Root "client\src\pages"))) { Write-Host "STOPPED: no client\src\pages in $Root. Run this from your Varsitor folder." -ForegroundColor Red; exit 1 }
Set-Location $Root
function Stop-Mt($m) { Write-Host ("STOPPED (nothing was changed): " + $m) -ForegroundColor Red; exit 1 }
function Get-MtPath($rel) { Join-Path $Root ($rel -replace '/', [IO.Path]::DirectorySeparatorChar) }
function Read-MtText($rel) { [IO.File]::ReadAllText((Get-MtPath $rel)) }
function Write-MtText($rel, $t) { [IO.File]::WriteAllText((Get-MtPath $rel), $t, (New-Object System.Text.UTF8Encoding($false))) }
function ConvertFrom-MtBase64($s) { [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String(($s -replace '\s', ''))) }
function Get-MtCount($t, $a) { ([regex]::Matches($t, [regex]::Escape($a))).Count }
function ConvertTo-MtEol($t, $s) { if ($t.Contains("`r`n")) { $s.Replace("`r`n", "`n").Replace("`n", "`r`n") } else { $s.Replace("`r`n", "`n") } }
function Test-MtPatch($t, $pairs) {
  $allNew = $true; $allOld = $true
  foreach ($p in $pairs) { $o = ConvertTo-MtEol $t $p[0]; $n = ConvertTo-MtEol $t $p[1]
    if ((Get-MtCount $t $n) -lt 1) { $allNew = $false }
    if ((Get-MtCount $t $o) -ne 1) { $allOld = $false } }
  if ($allNew) { return "done" }; if ($allOld) { return "ready" }; return "bad"
}
function Invoke-MtPatch($t, $pairs) { foreach ($p in $pairs) { $t = $t.Replace((ConvertTo-MtEol $t $p[0]), (ConvertTo-MtEol $t $p[1])) }; return $t }

$F_ROOM = "client/src/pages/MeetingRoom.jsx"; $F_DEC = "DECISIONS.md"
$dec = ConvertFrom-MtBase64 @'
CgojIyBNZWV0aW5nczogVW5tdXRlIHRoYXQgbmV2ZXIgYW5zd2VycyAoMjAyNi0xMS0xNykKLSBSZXBvcnQ6IGEgbGlzdGVuZXIgY291bGQgaGVhciBidXQgdGhlIFVubXV0ZSBidXR0b24gZGlkIG5vdGhpbmcuIElmIHRoZSBwaG9uZSBuZWl0aGVyIGFsbG93cyBub3IgcmVmdXNlcyB0aGUgbWljcm9waG9uZSAoc29tZXRoaW5nIGRyYXduIG92ZXIgdGhlIHNjcmVlbiwgb3IgYSBsaW5rIG9wZW5lZCBpbnNpZGUgYW5vdGhlciBhcHApLCB0aGUgYXBwIHdhaXRlZCBmb3IgZXZlciBhbmQgc2hvd2VkIG5vdGhpbmc7IHRoZSBtaWNyb3Bob25lIGhlbHAgYm94IG9ubHkgYXBwZWFyZWQgd2hlbiB0aGUgcGhvbmUgcmVmdXNlZC4KLSBOb3c6IGFmdGVyIDggc2Vjb25kcyB3aXRob3V0IGFuIGFuc3dlciB0aGUgbWljcm9waG9uZSBoZWxwIGJveCBzaG93cywgd2l0aCBUcnkgYWdhaW4uIE11dGluZyBpcyBub3QgZ2l2ZW4gYSB0aW1lIGxpbWl0LgotIEZpZWxkLXRlc3QgbG9nOiBuZXcgbGluZXMgYG1pY190cnlgLCBgbWljX29uYCAod2l0aCB0aGUgbWlsbGlzZWNvbmRzIGl0IHRvb2spLCBgbWljX2ZhaWxgICh3aXRoIHRoZSBicm93c2VyJ3MgcmVhc29uKSBhbmQgYG1pY19tdXRlX3RyeWAsIGBtaWNfb2ZmYCwgc28gb25lLXdheSBzb3VuZCBjYW4gYmUgdHJhY2VkIG5leHQgdGltZS4gTm8gc291bmQgaXMgcmVjb3JkZWQuCi0gTm90IGtub3duOiB3aHkgdGhlIGJ1dHRvbiBkaWQgbm90aGluZyBpbiB0aGF0IG1lZXRpbmcgKGl0IG1heSBhbHNvIGhhdmUgYmVlbiBzd2l0Y2hlZCBvZmYgYnkgdGhlIGhvc3QncyAiTGV0IG9ubHkgY2hvc2VuIHBlb3BsZSBzcGVhayIpLgotIFRlc3RlZDogdGhlIGZpbGUgcGFyc2VzOyBpbnN0YWxsZXIgY2hlY2tlZCBieSBoYXNoLiBOb3QgcnVuOiBhIHJlYWwgbWVldGluZywgbGludCwgdGhlIHByb2R1Y3Rpb24gYnVpbGQuCg==
'@
$P_1 = @((ConvertFrom-MtBase64 'ICBhc3luYyBmdW5jdGlvbiBtaWMoKSB7CiAgICBzZXRFcnIoIiIpOwogICAgdHJ5IHsKICAgICAgYXdhaXQgbG9jYWxQYXJ0aWNpcGFudC5zZXRNaWNyb3Bob25lRW5hYmxlZCghaXNNaWNyb3Bob25lRW5hYmxlZCwgdW5kZWZpbmVkLCBwdWJsaXNoRm9yKCEhaW5mby5tdXNpYywgbG93RGF0YSkpOwogICAgICBzZXRNaWNIZWxwKCIiKTsKICAgIH0gY2F0Y2ggKGUpIHsKICAgICAgc2V0TWljSGVscChhd2FpdCBtaWNQcm9ibGVtKGUpKTsKICAgIH0KICB9Cg=='), (ConvertFrom-MtBase64 'ICBhc3luYyBmdW5jdGlvbiBtaWMoKSB7CiAgICBzZXRFcnIoIiIpOwogICAgY29uc3QgdHVybmluZ09uID0gIWlzTWljcm9waG9uZUVuYWJsZWQ7CiAgICBjb25zdCB0MCA9IERhdGUubm93KCk7CiAgICAvLyBGaWVsZCB0ZXN0OiBob3cgbG9uZyB0aGUgbWljcm9waG9uZSB0b29rLCBhbmQgd2h5IGl0IGZhaWxlZCAocmVhZCBieSB0aGUgdGVzdCBsb2csIG5vIHNvdW5kIGlzIHJlY29yZGVkKS4KICAgIGNvbnN0IG5vdGUgPSAoa2luZCwgZXh0cmEpID0+IHsKICAgICAgdHJ5IHsKICAgICAgICB3aW5kb3cuZGlzcGF0Y2hFdmVudChuZXcgQ3VzdG9tRXZlbnQoIm10Zy1taWMiLCB7IGRldGFpbDogeyBraW5kLCBtczogRGF0ZS5ub3coKSAtIHQwLCAuLi5leHRyYSB9IH0pKTsKICAgICAgfSBjYXRjaCB7CiAgICAgICAgLyogdGhlIGxvZyBpcyBiZXN0IGVmZm9ydCAqLwogICAgICB9CiAgICB9OwogICAgbm90ZSh0dXJuaW5nT24gPyAibWljX3RyeSIgOiAibWljX211dGVfdHJ5Iik7CiAgICBsZXQgdGltZXI7CiAgICB0cnkgewogICAgICBjb25zdCB3b3JrID0gbG9jYWxQYXJ0aWNpcGFudC5zZXRNaWNyb3Bob25lRW5hYmxlZCh0dXJuaW5nT24sIHVuZGVmaW5lZCwgcHVibGlzaEZvcighIWluZm8ubXVzaWMsIGxvd0RhdGEpKTsKICAgICAgLy8gQSBwaG9uZSB0aGF0IG5laXRoZXIgYWxsb3dzIG5vciByZWZ1c2VzIHRoZSBtaWNyb3Bob25lIHVzZWQgdG8gbGVhdmUgdGhlIGJ1dHRvbiBsb29raW5nIGRlYWQ6IGFmdGVyIDggc2Vjb25kcyB0aGUgaGVscCBib3ggc2hvd3MuCiAgICAgIGNvbnN0IHNsb3cgPSBuZXcgUHJvbWlzZSgoXywgbm8pID0+IHsKICAgICAgICB0aW1lciA9IHNldFRpbWVvdXQoKCkgPT4gbm8oT2JqZWN0LmFzc2lnbihuZXcgRXJyb3IoIlRoZSBwaG9uZSBkaWQgbm90IGFuc3dlciB0aGUgbWljcm9waG9uZSByZXF1ZXN0LiIpLCB7IG5hbWU6ICJNaWNUaW1lb3V0IiB9KSksIDgwMDApOwogICAgICB9KTsKICAgICAgYXdhaXQgKHR1cm5pbmdPbiA/IFByb21pc2UucmFjZShbd29yaywgc2xvd10pIDogd29yayk7CiAgICAgIHNldE1pY0hlbHAoIiIpOwogICAgICBub3RlKHR1cm5pbmdPbiA/ICJtaWNfb24iIDogIm1pY19vZmYiKTsKICAgIH0gY2F0Y2ggKGUpIHsKICAgICAgbm90ZSgibWljX2ZhaWwiLCB7IHJlYXNvbjogU3RyaW5nKGU/Lm5hbWUgfHwgImVycm9yIikuc2xpY2UoMCwgNDApIH0pOwogICAgICBzZXRNaWNIZWxwKGF3YWl0IG1pY1Byb2JsZW0oZSkpOwogICAgfSBmaW5hbGx5IHsKICAgICAgY2xlYXJUaW1lb3V0KHRpbWVyKTsKICAgIH0KICB9Cg=='))
$P_2 = @((ConvertFrom-MtBase64 'ICAgIGNvbnN0IG9uTmV0TW9kZSA9IChlKSA9PiBwdXNoKCJuZXRfbW9kZSIsIGUuZGV0YWlsIHx8IG51bGwpOyAvLyBzdGFnZSBDOiBhbiBhdXRvbWF0aWMgc3dpdGNoLCBhbmQgdGhlIHJlYWRpbmdzIGJlaGluZCBpdAo='), (ConvertFrom-MtBase64 'ICAgIGNvbnN0IG9uTmV0TW9kZSA9IChlKSA9PiBwdXNoKCJuZXRfbW9kZSIsIGUuZGV0YWlsIHx8IG51bGwpOyAvLyBzdGFnZSBDOiBhbiBhdXRvbWF0aWMgc3dpdGNoLCBhbmQgdGhlIHJlYWRpbmdzIGJlaGluZCBpdAogICAgY29uc3Qgb25NaWMgPSAoZSkgPT4gcHVzaChlLmRldGFpbD8ua2luZCB8fCAibWljIiwgeyBtczogZS5kZXRhaWw/Lm1zID8/IG51bGwsIHJlYXNvbjogZS5kZXRhaWw/LnJlYXNvbiB8fCBudWxsIH0pOwogICAgd2luZG93LmFkZEV2ZW50TGlzdGVuZXIoIm10Zy1taWMiLCBvbk1pYyk7Cg=='))
$P_3 = @((ConvertFrom-MtBase64 'ICAgICAgd2luZG93LnJlbW92ZUV2ZW50TGlzdGVuZXIoIm10Zy1uZXRtb2RlIiwgb25OZXRNb2RlKTsK'), (ConvertFrom-MtBase64 'ICAgICAgd2luZG93LnJlbW92ZUV2ZW50TGlzdGVuZXIoIm10Zy1uZXRtb2RlIiwgb25OZXRNb2RlKTsKICAgICAgd2luZG93LnJlbW92ZUV2ZW50TGlzdGVuZXIoIm10Zy1taWMiLCBvbk1pYyk7Cg=='))
$H = @(,$P_1) + @(,$P_2) + @(,$P_3)

# ---- check first, change nothing yet
foreach ($f in $F_ROOM, $F_DEC) { if (-not (Test-Path (Get-MtPath $f))) { Stop-Mt "$f not found." } }
$t = Read-MtText $F_ROOM; $s = Test-MtPatch $t $H
if ($s -eq "bad") { Stop-Mt "$F_ROOM does not have the lines this installer looks for (changed since, or by hand). Send the file to Claude." }
$d = Read-MtText $F_DEC
$decDone = $d.Contains("## Meetings: Unmute that never answers")

# ---- back up and write
$bak = Join-Path $Root ("bak-meetings-mic-" + (Get-Date -Format "yyyyMMdd-HHmmss-fff"))
New-Item -ItemType Directory -Path $bak | Out-Null
foreach ($f in $F_ROOM, $F_DEC) { Copy-Item (Get-MtPath $f) (Join-Path $bak ($f -replace '/', '_')) }
$done = @()
if ($s -eq "done") { $done += "$F_ROOM  (already up to date)" } else { Write-MtText $F_ROOM (Invoke-MtPatch $t $H); $done += "$F_ROOM  (changed)" }
if ($decDone) { $done += "$F_DEC  (already up to date)" } else { Write-MtText $F_DEC ($d + (ConvertTo-MtEol $d $dec)); $done += "$F_DEC  (entry added)" }

# ---- check afterwards
$bad = @()
if ((Test-MtPatch (Read-MtText $F_ROOM) $H) -ne "done") { $bad += $F_ROOM }
if (-not (Read-MtText $F_DEC).Contains("## Meetings: Unmute that never answers")) { $bad += $F_DEC }
if ($bad.Count) { Write-Host ("CHECK FAILED for: " + ($bad -join ", ") + ". Your old files are in " + $bak) -ForegroundColor Red; exit 1 }
Write-Host "Meetings microphone fix installed and checked:" -ForegroundColor Green
$done | ForEach-Object { Write-Host ("  " + $_) }
Write-Host ("Backup: " + $bak)
Write-Host "Next: npm run dev in client, try Unmute, then build, commit and push yourself." -ForegroundColor Green
