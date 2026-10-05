# Varsitor - 'Update now' button never gets stuck 2026-10-05
# File: client\src\components\UpdateWatcher.jsx
$ErrorActionPreference = "Stop"
$root = "C:\Users\USER\Projects\invigil-app"
Set-Location $root
$sha = [System.Security.Cryptography.SHA256]::Create()
function Fail($msg) { Write-Host ("STOPPED: " + $msg) -ForegroundColor Red; exit 1 }
function HashOf($bytes) {
  $text = [System.Text.Encoding]::UTF8.GetString($bytes) -replace "`r`n", "`n"
  $b = [System.Text.Encoding]::UTF8.GetBytes($text)
  return ([System.BitConverter]::ToString($sha.ComputeHash($b)) -replace "-", "").ToLower()
}
$files = @(
@{ Path = "client\src\components\UpdateWatcher.jsx"; Before = "a3b2d0bf3735369065bf117a12f4dc5055ccc97ee08686d11a11d15a95f9019d"; After = "0aeebff54503e62aa76c784a4f7395c2e309971d9c1948af8faa0be64b0e7ed4"; Binary = $false; B64 = @'
aW1wb3J0IHsgdXNlRWZmZWN0LCB1c2VSZWYsIHVzZVN0YXRlIH0gZnJvbSAicmVhY3QiOw0KaW1wb3J0IHsgdXNlTG9jYXRpb24g
fSBmcm9tICJyZWFjdC1yb3V0ZXItZG9tIjsNCmltcG9ydCB7IHJlZ2lzdGVyU1cgfSBmcm9tICJ2aXJ0dWFsOnB3YS1yZWdpc3Rl
ciI7DQoNCi8vIEtlZXBzIHRoZSBhcHAgdXAgdG8gZGF0ZSB3aXRob3V0IGFueW9uZSBvcGVuaW5nIERldlRvb2xzICgyMDI2LTEw
LTA0KS4NCi8vDQovLyBBIG5ldyB2ZXJzaW9uIGlzIGRvd25sb2FkZWQgaW4gdGhlIGJhY2tncm91bmQgYW5kIHdhaXRzLiBJdCBp
cyBzd2l0Y2hlZA0KLy8gb24gb25seSB3aGVuIGl0IGlzIHNhZmU6DQovLyAgLSBuZXZlciBvbiBhbiBleGFtLCBhIGxpdmUgbGVj
dHVyZSBvciBhIGxlY3R1cmUgcmVjb3JkaW5nIHBhZ2UgKHRoZQ0KLy8gICAgcGFnZSBpcyBsZWZ0IGFsb25lLCBubyBiYW5uZXIg
ZWl0aGVyLCB1bnRpbCB0aGUgcGVyc29uIGxlYXZlcyBpdCk7DQovLyAgLSB3aGVuIHRoZSBwZXJzb24gbW92ZXMgdG8gYW5vdGhl
ciBwYWdlICh0aGUgcGFnZSBsb2FkcyBhbnl3YXkpOw0KLy8gIC0gd2hlbiB0aGV5IHN3aXRjaCB0byBhbm90aGVyIHRhYiBvciBt
aW5pbWlzZSB0aGUgYnJvd3NlcjsNCi8vICAtIG9yIHdoZW4gdGhleSBwcmVzcyAiVXBkYXRlIG5vdyIgb24gdGhlIHNtYWxsIGJh
ciBhdCB0aGUgYm90dG9tLg0KLy8gSXQgbmV2ZXIgcmVsb2FkcyB3aGlsZSBzb21lb25lIGlzIHR5cGluZyBvbiBhIG5vcm1hbCBw
YWdlLg0KDQpjb25zdCBQUk9URUNURUQgPSBbDQogIC9eXC9zZXNzaW9uXC8vLCAvLyBleGFtOiBkZXZpY2UgY2hlY2ssIGNvbnNl
bnQsIGV4YW0gcm9vbQ0KICAvXlwvbGVjdHVyZS8sIC8vIHN0dWRlbnQgbGVjdHVyZSBwYWdlcw0KICAvXlwvbFwvLywgLy8gbGVj
dHVyZSBqb2luIGxpbmsNCiAgL15cL3N0YWZmXC9jbGFzc3Jvb21cLyhsaXZlfGNsYXNzaWN8bWVldClcLy8sIC8vIHN0YWZmIHRl
YWNoaW5nDQpdOw0KY29uc3QgaXNQcm90ZWN0ZWQgPSAocGF0aCkgPT4gUFJPVEVDVEVELnNvbWUoKHJ4KSA9PiByeC50ZXN0KHBh
dGgpKTsNCg0KY29uc3QgQ0hFQ0tfRVZFUllfTVMgPSAxMCAqIDYwICogMTAwMDsNCg0KZXhwb3J0IGRlZmF1bHQgZnVuY3Rpb24g
VXBkYXRlV2F0Y2hlcigpIHsNCiAgY29uc3QgeyBwYXRobmFtZSB9ID0gdXNlTG9jYXRpb24oKTsNCiAgY29uc3QgW3dhaXRpbmcs
IHNldFdhaXRpbmddID0gdXNlU3RhdGUoZmFsc2UpOw0KICBjb25zdCBhcHBseSA9IHVzZVJlZihudWxsKTsNCiAgY29uc3QgcmVn
UmVmID0gdXNlUmVmKG51bGwpOw0KICBjb25zdCBwYXRoUmVmID0gdXNlUmVmKHBhdGhuYW1lKTsNCiAgY29uc3Qgd2FpdGluZ1Jl
ZiA9IHVzZVJlZihmYWxzZSk7DQoNCiAgdXNlRWZmZWN0KCgpID0+IHsNCiAgICBsZXQgdGltZXIgPSBudWxsOw0KICAgIHRyeSB7
DQogICAgICBhcHBseS5jdXJyZW50ID0gcmVnaXN0ZXJTVyh7DQogICAgICAgIGltbWVkaWF0ZTogdHJ1ZSwNCiAgICAgICAgb25O
ZWVkUmVmcmVzaCgpIHsNCiAgICAgICAgICB3YWl0aW5nUmVmLmN1cnJlbnQgPSB0cnVlOw0KICAgICAgICAgIHNldFdhaXRpbmco
dHJ1ZSk7DQogICAgICAgIH0sDQogICAgICAgIG9uUmVnaXN0ZXJlZFNXKF91cmwsIHJlZykgew0KICAgICAgICAgIHJlZ1JlZi5j
dXJyZW50ID0gcmVnIHx8IG51bGw7DQogICAgICAgICAgaWYgKHJlZykgdGltZXIgPSBzZXRJbnRlcnZhbCgoKSA9PiByZWcudXBk
YXRlKCkuY2F0Y2goKCkgPT4ge30pLCBDSEVDS19FVkVSWV9NUyk7DQogICAgICAgIH0sDQogICAgICAgIG9uUmVnaXN0ZXJFcnJv
cigpIHsNCiAgICAgICAgICAvKiBvZmZsaW5lIG9yIHVuc3VwcG9ydGVkIC0gbm90aGluZyB0byBkbyAqLw0KICAgICAgICB9LA0K
ICAgICAgfSk7DQogICAgfSBjYXRjaCB7DQogICAgICAvKiBzZXJ2aWNlIHdvcmtlcnMgdW5hdmFpbGFibGUgKi8NCiAgICB9DQoN
CiAgICBjb25zdCBjaGVja05vdyA9ICgpID0+IHsNCiAgICAgIGlmIChkb2N1bWVudC52aXNpYmlsaXR5U3RhdGUgPT09ICJ2aXNp
YmxlIiAmJiByZWdSZWYuY3VycmVudCkgcmVnUmVmLmN1cnJlbnQudXBkYXRlKCkuY2F0Y2goKCkgPT4ge30pOw0KICAgIH07DQog
ICAgY29uc3Qgb25WaXNpYmlsaXR5ID0gKCkgPT4gew0KICAgICAgaWYgKGRvY3VtZW50LnZpc2liaWxpdHlTdGF0ZSA9PT0gImhp
ZGRlbiIpIHsNCiAgICAgICAgLy8gVGFiIGxlZnQ6IGEgZ29vZCBtb21lbnQgdG8gc3dpdGNoLCB1bmxlc3MgaXQgaXMgYW4gZXhh
bS9sZWN0dXJlLg0KICAgICAgICBpZiAod2FpdGluZ1JlZi5jdXJyZW50ICYmICFpc1Byb3RlY3RlZChwYXRoUmVmLmN1cnJlbnQp
ICYmIGFwcGx5LmN1cnJlbnQpIGFwcGx5LmN1cnJlbnQodHJ1ZSk7DQogICAgICB9IGVsc2Ugew0KICAgICAgICBjaGVja05vdygp
Ow0KICAgICAgfQ0KICAgIH07DQogICAgZG9jdW1lbnQuYWRkRXZlbnRMaXN0ZW5lcigidmlzaWJpbGl0eWNoYW5nZSIsIG9uVmlz
aWJpbGl0eSk7DQogICAgcmV0dXJuICgpID0+IHsNCiAgICAgIGlmICh0aW1lcikgY2xlYXJJbnRlcnZhbCh0aW1lcik7DQogICAg
ICBkb2N1bWVudC5yZW1vdmVFdmVudExpc3RlbmVyKCJ2aXNpYmlsaXR5Y2hhbmdlIiwgb25WaXNpYmlsaXR5KTsNCiAgICB9Ow0K
ICB9LCBbXSk7DQoNCiAgLy8gTW92aW5nIHRvIGFub3RoZXIgcGFnZSB3aGlsZSBhbiB1cGRhdGUgaXMgd2FpdGluZzogc3dpdGNo
IG5vdy4NCiAgdXNlRWZmZWN0KCgpID0+IHsNCiAgICBjb25zdCBjaGFuZ2VkID0gcGF0aFJlZi5jdXJyZW50ICE9PSBwYXRobmFt
ZTsNCiAgICBwYXRoUmVmLmN1cnJlbnQgPSBwYXRobmFtZTsNCiAgICBpZiAoY2hhbmdlZCAmJiB3YWl0aW5nUmVmLmN1cnJlbnQg
JiYgIWlzUHJvdGVjdGVkKHBhdGhuYW1lKSAmJiBhcHBseS5jdXJyZW50KSBhcHBseS5jdXJyZW50KHRydWUpOw0KICB9LCBbcGF0
aG5hbWVdKTsNCg0KICAvLyAiVXBkYXRlIG5vdyI6IGFzayB0aGUgd2FpdGluZyB2ZXJzaW9uIHRvIHRha2Ugb3ZlciAoaXQgcmVs
b2FkcyB0aGUgcGFnZQ0KICAvLyBpdHNlbGYpLiBJZiBub3RoaW5nIGhhcyBoYXBwZW5lZCBhZnRlciAxLjUgc2Vjb25kcyAtIGZv
ciBleGFtcGxlIGFub3RoZXINCiAgLy8gb3BlbiB3aW5kb3cgYWxyZWFkeSBzd2l0Y2hlZCwgb3IgdGhlIHdhaXRpbmcgdmVyc2lv
biBpcyBzdHVjayAtIGNsZWFyDQogIC8vIHRoZSBzYXZlZCBjb3B5IG9mIHRoZSBzaXRlIGFuZCByZWxvYWQgc28gdGhlIG5ld2Vz
dCB2ZXJzaW9uIGxvYWRzLiBUaGlzDQogIC8vIGRvZXMgbm90IHRvdWNoIHNhdmVkIGV4YW0gYW5zd2VycyBvciBzaWduLWlucy4N
CiAgZnVuY3Rpb24gdXBkYXRlTm93KCkgew0KICAgIHRyeSB7DQogICAgICBpZiAoYXBwbHkuY3VycmVudCkgYXBwbHkuY3VycmVu
dCh0cnVlKTsNCiAgICB9IGNhdGNoIHsNCiAgICAgIC8qIGZhbGwgdGhyb3VnaCB0byB0aGUgcmVsb2FkIGJlbG93ICovDQogICAg
fQ0KICAgIHNldFRpbWVvdXQoYXN5bmMgKCkgPT4gew0KICAgICAgdHJ5IHsNCiAgICAgICAgaWYgKCJzZXJ2aWNlV29ya2VyIiBp
biBuYXZpZ2F0b3IpIHsNCiAgICAgICAgICBjb25zdCByZWdzID0gYXdhaXQgbmF2aWdhdG9yLnNlcnZpY2VXb3JrZXIuZ2V0UmVn
aXN0cmF0aW9ucygpOw0KICAgICAgICAgIGF3YWl0IFByb21pc2UuYWxsKHJlZ3MubWFwKChyKSA9PiByLnVucmVnaXN0ZXIoKSkp
Ow0KICAgICAgICB9DQogICAgICAgIGlmICh3aW5kb3cuY2FjaGVzKSB7DQogICAgICAgICAgY29uc3Qga2V5cyA9IGF3YWl0IGNh
Y2hlcy5rZXlzKCk7DQogICAgICAgICAgYXdhaXQgUHJvbWlzZS5hbGwoa2V5cy5tYXAoKGspID0+IGNhY2hlcy5kZWxldGUoaykp
KTsNCiAgICAgICAgfQ0KICAgICAgfSBjYXRjaCB7DQogICAgICAgIC8qIHJlbG9hZCBhbnl3YXkgKi8NCiAgICAgIH0NCiAgICAg
IHdpbmRvdy5sb2NhdGlvbi5yZWxvYWQoKTsNCiAgICB9LCAxNTAwKTsNCiAgfQ0KDQogIGlmICghd2FpdGluZyB8fCBpc1Byb3Rl
Y3RlZChwYXRobmFtZSkpIHJldHVybiBudWxsOw0KICByZXR1cm4gKA0KICAgIDxkaXYgY2xhc3NOYW1lPSJ1cGRhdGUtYmFyIiBy
b2xlPSJzdGF0dXMiPg0KICAgICAgPHNwYW4+QSBuZXcgdmVyc2lvbiBvZiBWYXJzaXRvciBpcyByZWFkeS48L3NwYW4+DQogICAg
ICA8YnV0dG9uIHR5cGU9ImJ1dHRvbiIgb25DbGljaz17dXBkYXRlTm93fT4NCiAgICAgICAgVXBkYXRlIG5vdw0KICAgICAgPC9i
dXR0b24+DQogICAgPC9kaXY+DQogICk7DQp9DQo=
'@ },
)
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
foreach ($f in $files) {
  $full = Join-Path $root $f.Path
  if ($f.Binary) { $f.Now = "ANY"; continue }
  if (Test-Path $full) { $f.Now = HashOf ([System.IO.File]::ReadAllBytes($full)) } else { Fail "$($f.Path) is missing." }
  if ($f.Now -ne $f.Before -and $f.Now -ne $f.After) { Fail ("$($f.Path) has been changed since the version Claude has. Nothing was changed. Send it to Claude.") }
}
$written = @()
try {
  foreach ($f in $files) {
    $full = Join-Path $root $f.Path
    if (-not $f.Binary -and $f.Now -eq $f.After) { Write-Host "Already up to date  $($f.Path)"; continue }
    $dir = Split-Path $full -Parent
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }
    $bak = $null
    if (Test-Path $full) { $bak = "$full.bak-update-$stamp"; Copy-Item $full $bak }
    [System.IO.File]::WriteAllBytes($full, [System.Convert]::FromBase64String(($f.B64 -replace "\s", "")))
    $written += @{ Full = $full; Bak = $bak }
    Write-Host "Updated  $($f.Path)"
  }
  Push-Location (Join-Path $root "client")
  & npm run build
  $ok = ($LASTEXITCODE -eq 0)
  Pop-Location
  if (-not $ok) { throw "client build failed" }
} catch {
  Write-Host ("FAILED: " + $_) -ForegroundColor Red
  foreach ($w in $written) {
    if ($w.Bak) { Copy-Item $w.Bak $w.Full -Force } else { Remove-Item $w.Full -Force -ErrorAction SilentlyContinue }
  }
  Write-Host "Everything was put back as it was." -ForegroundColor Yellow
  exit 1
}
Write-Host ""
Write-Host "SUCCESS. Now run the check, commit and push:" -ForegroundColor Green
Write-Host "  powershell -ExecutionPolicy Bypass -File .\pre-commit-check.ps1" -ForegroundColor Green
