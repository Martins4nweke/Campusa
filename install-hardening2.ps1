# Varsitor - security hardening part 2 (2026-10-06)
# Staff chat messages older than 14 days are deleted daily; database error details are hidden from the browser;
# live-connection (WebSocket) origin check.
$ErrorActionPreference = "Stop"
$root = "C:\Users\USER\Projects\invigil-app"
Set-Location $root
function Fail($m) { Write-Host ("STOPPED: " + $m) -ForegroundColor Red; exit 1 }
function ReadProjFile($p) { [System.IO.File]::ReadAllText((Join-Path $root $p)) }
function WriteProjFile($p, $t) { [System.IO.File]::WriteAllText((Join-Path $root $p), $t, (New-Object System.Text.UTF8Encoding($false))) }
function DecodeText($s) { [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String(($s -replace '\s',''))) }
$specText = DecodeText @'
W3siZmlsZSI6ICJzZXJ2ZXJcXHNyY1xcam9ic1xccnVuRGFpbHkuanMiLCAiaGFzIjogInB1cmdlU3RhZmZDaGF0IiwgImVkaXRz
IjogW3sicGF0dGVybiI6ICJpbXBvcnQgXFx7IHJ1biBhcyBydW5SZWdpc3RyYXRpb25SZW1pbmRlcnMgXFx9IGZyb20gXCJcXC4v
cmVnaXN0cmF0aW9uUmVtaW5kZXJzXFwuanNcIjsiLCAidGV4dCI6ICJcbmltcG9ydCB7IHJ1biBhcyBydW5QdXJnZVN0YWZmQ2hh
dCB9IGZyb20gXCIuL3B1cmdlU3RhZmZDaGF0LmpzXCI7In0sIHsicGF0dGVybiI6ICJcXHsgbmFtZTogXCJyZW1pbmQtcmVnaXN0
cmF0aW9uXCIsIHJ1bjogcnVuUmVnaXN0cmF0aW9uUmVtaW5kZXJzIFxcfSwiLCAidGV4dCI6ICJcbiAgeyBuYW1lOiBcInB1cmdl
LXN0YWZmLWNoYXRcIiwgcnVuOiBydW5QdXJnZVN0YWZmQ2hhdCB9LCAvLyBzdGFmZiBjaGF0IG9sZGVyIHRoYW4gMTQgZGF5cyBp
cyBkZWxldGVkIn1dfSwgeyJmaWxlIjogInNlcnZlclxcc3JjXFxpbmRleC5qcyIsICJoYXMiOiAiaXNEYkVycm9yIiwgImVkaXRz
IjogW3sicmVwbGFjZSI6IHRydWUsICJwYXR0ZXJuIjogInJlc1xcLnN0YXR1c1xcKHN0YXR1c1xcKVxcLmpzb25cXChcXHsgZXJy
b3I6IHN0YXR1cyA8IDUwMCBcXD8gZXJyXFwubWVzc2FnZSA6IFwiSW50ZXJuYWwgZXJyb3JcIiwgZGV0YWlsOiBTdHJpbmdcXChl
cnJcXC5tZXNzYWdlIFxcfFxcfCBlcnJcXCkgXFx9XFwpOyIsICJ0ZXh0IjogIi8vIERhdGFiYXNlIGVycm9ycyBjYW4gbmFtZSB0
YWJsZXMgYW5kIGNvbHVtbnMgLSBuZXZlciBzaG93IHRob3NlIHRvIHRoZSBicm93c2VyIChrZXB0IGluIHRoZSBzZXJ2ZXIgbG9n
IG9ubHkpLlxuICBjb25zdCBpc0RiRXJyb3IgPSAhIShlcnIgJiYgKGVyci5zZXZlcml0eSB8fCAodHlwZW9mIGVyci5jb2RlID09
PSBcInN0cmluZ1wiICYmIC9eWzAtOUEtWl17NX0kLy50ZXN0KGVyci5jb2RlKSkpKTtcbiAgcmVzLnN0YXR1cyhzdGF0dXMpLmpz
b24oeyBlcnJvcjogc3RhdHVzIDwgNTAwID8gZXJyLm1lc3NhZ2UgOiBcIkludGVybmFsIGVycm9yXCIsIGRldGFpbDogaXNEYkVy
cm9yID8gdW5kZWZpbmVkIDogU3RyaW5nKGVyci5tZXNzYWdlIHx8IGVycikgfSk7In1dfSwgeyJmaWxlIjogInNlcnZlclxcc3Jj
XFx3c1xcc2lnbmFsaW5nLmpzIiwgImhhcyI6ICJhbGxvd2VkT3JpZ2lucyIsICJlZGl0cyI6IFt7InBhdHRlcm4iOiAiaHR0cFNl
cnZlclxcLm9uXFwoXCJ1cGdyYWRlXCIsIFxcKHJlcSwgc29ja2V0LCBoZWFkXFwpID0+IFxceyIsICJ0ZXh0IjogIlxuICAgIC8v
IE9ubHkgYWNjZXB0IGJyb3dzZXIgY29ubmVjdGlvbnMgZnJvbSBvdXIgb3duIHdlYnNpdGUgKENPUlNfT1JJR0lOLCBjb21tYS1z
ZXBhcmF0ZWQpLiBVbnNldCA9IG5vIHJlc3RyaWN0aW9uIChsb2NhbCBkZXYpLlxuICAgIGNvbnN0IGFsbG93ZWRPcmlnaW5zID0g
KHByb2Nlc3MuZW52LkNPUlNfT1JJR0lOIHx8IFwiXCIpLnNwbGl0KFwiLFwiKS5tYXAoKG8pID0+IG8udHJpbSgpKS5maWx0ZXIo
Qm9vbGVhbik7XG4gICAgaWYgKGFsbG93ZWRPcmlnaW5zLmxlbmd0aCAmJiByZXEuaGVhZGVycy5vcmlnaW4gJiYgIWFsbG93ZWRP
cmlnaW5zLmluY2x1ZGVzKHJlcS5oZWFkZXJzLm9yaWdpbikpIHtcbiAgICAgIHNvY2tldC5kZXN0cm95KCk7XG4gICAgICByZXR1
cm47XG4gICAgfSJ9XX1d
'@
$filesText = DecodeText @'
W3sicGF0aCI6ICJzZXJ2ZXJcXHNyY1xcam9ic1xccHVyZ2VTdGFmZkNoYXQuanMiLCAiYjY0IjogIkx5OGdVM1JoWm1ZZ1kyaGhk
Q0JqYkdWaGJpMTFjRG9nWkdseVpXTjBJRzFsYzNOaFoyVnpJR0psZEhkbFpXNGdjM1JoWm1ZZ1lYSmxJR1JsYkdWMFpXUWdiMjVq
WlNCMGFHVjVJR0Z5WlFvdkx5QnZiR1JsY2lCMGFHRnVJREUwSUdSaGVYTWdLREl3TWpZdE1UQXRNRFlnYzJWamRYSnBkSGtnY0dG
emN5QXRJR05vWVhRZ2FYTWdabTl5SUdSaGVTMTBieTFrWVhrZ2RHRnNheXdnYm05MENpOHZJR0VnY0dWeWJXRnVaVzUwSUhKbFky
OXlaRHNnYjJabWFXTnBZV3dnWkdWamFYTnBiMjV6SUdKbGJHOXVaeUJwYmlCaGJtNXZkVzVqWlcxbGJuUnpJQzhnWkc5amRXMWxi
blJ6S1M0S0x5OEtMeThnVW5WdWN5QmhjeUJ2Ym1VZ2RHRnpheUJwYm5OcFpHVWdhbTlpY3k5eWRXNUVZV2xzZVM1cWN5QW9ZRzV3
YlNCeWRXNGdaR0ZwYkhsZ0tTNGdTV1JsYlhCdmRHVnVkQ0F0SUhOaFptVUtMeThnZEc4Z2NuVnVJR0Z6SUc5bWRHVnVJR0Z6SUhs
dmRTQnNhV3RsTGlCT1pYWmxjaUIwYjNWamFHVnpJSFJvWlNCd2IyOXNKM01nYkdsbVpXTjVZMnhsTGdvS2FXMXdiM0owSUhzZ2NH
OXZiQ0I5SUdaeWIyMGdJaTR1TDJSaUwzQnZiMnd1YW5NaU93b0taWGh3YjNKMElHTnZibk4wSUZOVVFVWkdYME5JUVZSZlVrVlVS
VTVVU1U5T1gwUkJXVk1nUFNBeE5Ec0tDbVY0Y0c5eWRDQmhjM2x1WXlCbWRXNWpkR2x2YmlCeWRXNG9leUJrY25sU2RXNGdQU0Jt
WVd4elpTQjlJRDBnZTMwcElIc0tJQ0JqYjI1emRDQmtZWGx6SUQwZ1UxUkJSa1pmUTBoQlZGOVNSVlJGVGxSSlQwNWZSRUZaVXpz
S0lDQnBaaUFvWkhKNVVuVnVLU0I3Q2lBZ0lDQmpiMjV6ZENCeUlEMGdZWGRoYVhRZ2NHOXZiQzV4ZFdWeWVTZ0tJQ0FnSUNBZ0ls
TkZURVZEVkNCRFQxVk9WQ2dxS1RvNmFXNTBJRUZUSUc0Z1JsSlBUU0J6ZEdGbVpsOWtiVjl0WlhOellXZGxjeUJYU0VWU1JTQmpj
bVZoZEdWa1gyRjBJRHdnYm05M0tDa2dMU0FvSkRFZ2ZId2dKeUJrWVhsekp5azZPbWx1ZEdWeWRtRnNJaXdLSUNBZ0lDQWdXMU4w
Y21sdVp5aGtZWGx6S1YwS0lDQWdJQ2s3Q2lBZ0lDQnlaWFIxY200Z1lIZHZkV3hrSUdSbGJHVjBaU0FrZTNJdWNtOTNjMXN3WFM1
dWZTQnpkR0ZtWmlCamFHRjBJRzFsYzNOaFoyVW9jeWtnYjJ4a1pYSWdkR2hoYmlBa2UyUmhlWE45SUdSaGVYTmdPd29nSUgwS0lD
QmpiMjV6ZENCeUlEMGdZWGRoYVhRZ2NHOXZiQzV4ZFdWeWVTZ0tJQ0FnSUNKRVJVeEZWRVVnUmxKUFRTQnpkR0ZtWmw5a2JWOXRa
WE56WVdkbGN5QlhTRVZTUlNCamNtVmhkR1ZrWDJGMElEd2dibTkzS0NrZ0xTQW9KREVnZkh3Z0p5QmtZWGx6SnlrNk9tbHVkR1Z5
ZG1Gc0lpd0tJQ0FnSUZ0VGRISnBibWNvWkdGNWN5bGRDaUFnS1RzS0lDQnlaWFIxY200Z1lHUmxiR1YwWldRZ0pIdHlMbkp2ZDBO
dmRXNTBmU0J6ZEdGbVppQmphR0YwSUcxbGMzTmhaMlVvY3lrZ2IyeGtaWElnZEdoaGJpQWtlMlJoZVhOOUlHUmhlWE5nT3dwOUNn
b3ZMeUJnYm05a1pTQnpjbU12YW05aWN5OXdkWEpuWlZOMFlXWm1RMmhoZEM1cWMyQWdabTl5SUdFZ2IyNWxMVzltWmlCdFlXNTFZ
V3dnY25WdUxncHBaaUFvY0hKdlkyVnpjeTVoY21kMld6RmRJQ1ltSUhCeWIyTmxjM011WVhKbmRsc3hYUzVsYm1SelYybDBhQ2dp
Y0hWeVoyVlRkR0ZtWmtOb1lYUXVhbk1pS1NrZ2V3b2dJSEoxYmloN0lHUnllVkoxYmpvZ2NISnZZMlZ6Y3k1aGNtZDJMbWx1WTJ4
MVpHVnpLQ0l0TFdSeWVTMXlkVzRpS1NCOUtRb2dJQ0FnTG5Sb1pXNG9LSE1wSUQwK0lHTnZibk52YkdVdWJHOW5LSE1wS1FvZ0lD
QWdMbU5oZEdOb0tDaGxLU0E5UGlCN0lHTnZibk52YkdVdVpYSnliM0lvWlNrN0lIQnliMk5sYzNNdVpYaHBkRU52WkdVZ1BTQXhP
eUI5S1FvZ0lDQWdMbVpwYm1Gc2JIa29LQ2tnUFQ0Z2NHOXZiQzVsYm1Rb0tTazdDbjBLIn1d
'@
$spec = @($specText | ConvertFrom-Json | ForEach-Object { $_ })
$newFiles = @($filesText | ConvertFrom-Json | ForEach-Object { $_ })
foreach ($s in $spec) { if (-not (Test-Path (Join-Path $root $s.file))) { Fail ($s.file + " not found - are you in the right project folder?") } }
foreach ($f in $newFiles) { $dir = Split-Path (Join-Path $root $f.path) -Parent; if (-not (Test-Path $dir)) { Fail ("Folder not found: " + $dir) } }
$bak = Join-Path $root ("bak-hardening2-" + (Get-Date -Format "yyyyMMdd-HHmmss"))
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
Write-Host "  3) git add -A ; git commit -m 'Security: 14-day staff chat cleanup, hide db errors, websocket origin check' ; git push" -ForegroundColor Green
