# Meetings: faster End, time limit on slow requests, safer noise filter, join timing in the field-test log. 17 Nov 2026.
# Changes 4 files (server/src/routes/meetings.js, client/src/pages/MeetingRoom.jsx, client/src/lib/meetingsApi.js,
# client/src/lib/meetingSound.js) and adds one entry to DECISIONS.md. Checks everything before it writes, backs up what it
# changes, then checks every file again afterwards. It does not commit or push.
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

$FILES = @("server/src/routes/meetings.js", "client/src/pages/MeetingRoom.jsx", "client/src/lib/meetingsApi.js", "client/src/lib/meetingSound.js")
$F_DEC = "DECISIONS.md"
$dec = ConvertFrom-MtBase64 @'
CgojIyBNZWV0aW5nczogRW5kLCB3YWl0aW5nLCBqb2luaW5nIHRpbWUgKDIwMjYtMTEtMTcpCi0gRnJvbSB0aGUgZmllbGQtdGVzdCBsb2cgb2YgMTcgTm92IChNYXJ0aW5zIGFuZCBNYXJ5amFuZSkgYW5kIHRoZSBjb2RlLiBMb2c6IHZvaWNlIHdlbnQgYm90aCB3YXlzIGF0IDI1IHRvIDQ1IGticHMgd2l0aCAwJSBsb3NzLCBzbyB0aGUgb25lLXdheSBzb3VuZCB3YXMgbm90IGEgc2VuZGluZyBmYWlsdXJlOyBNYXJ0aW5zJ3MgYWNjb3VudCB3YXMgaW4gdGhlIHJvb20gdHdpY2UgZm9yIGEgbWludXRlIChkZXNrdG9wIGFuZCBwaG9uZSkgYW5kIG9uZSBvZiB0aGUgdHdvIG5ldmVyIGNvbm5lY3RlZCBwcm9wZXJseS4KLSAqKkVuZCB3YXMgc2xvdzoqKiB0aGUgRW5kIGJ1dHRvbiB3YWl0ZWQgZm9yIHRoZSBzZXJ2ZXIsIHdoaWNoIHdhaXRlZCBmb3IgTGl2ZUtpdCB0byBjb25maXJtIHRoZSByb29tIHdhcyBjbG9zZWQsIHdpdGggbm8gdGltZSBsaW1pdC4gTm93IHlvdSBsZWF2ZSBhdCBvbmNlIGFuZCB0aGUgc2VydmVyIGNsb3NlcyB0aGUgcm9vbSBpbiB0aGUgYmFja2dyb3VuZCAoaXQgaXMgYWxyZWFkeSBtYXJrZWQgZW5kZWQgaW4gdGhlIGRhdGFiYXNlIGZpcnN0KS4KLSAqKiJMb2FkaW5nLi4uIiBmb3IgZXZlcjoqKiB0aGUgbWVldGluZyBwYWdlJ3MgcmVxdWVzdHMgdG8gdGhlIHNlcnZlciBoYWQgbm8gdGltZSBsaW1pdC4gQWZ0ZXIgMzAgc2Vjb25kcyB0aGUgcGFnZSBub3cgc2F5cyAiVGhpcyBpcyB0YWtpbmcgbG9uZ2VyIHRoYW4gdXN1YWwiLCB3aXRoIGEgVHJ5IGFnYWluIGJ1dHRvbi4KLSAqKk5vaXNlIGZpbHRlcjoqKiBpdCBzdGFydGVkIDYgTUIgYWZ0ZXIgdGhlIGZpcnN0IHVubXV0ZSB3aXRoIG5vIHRpbWUgbGltaXQsIGFuZCBhIGZhaWxlZCBzdGFydCBjb3VsZCBsZWF2ZSB0aGUgdm9pY2Ugc2lsZW50LiBBZnRlciAxMiBzZWNvbmRzIGl0IGdpdmVzIHVwLCB0YWtlcyB0aGUgZmlsdGVyIG9mZiB0aGUgbWljcm9waG9uZSBhbmQga2VlcHMgdGhlIGJyb3dzZXIncyBvd24gbm9pc2UgcmVtb3ZhbC4KLSAqKkZpZWxkLXRlc3QgbG9nOioqIGEgbmV3ICJjb25uZWN0ZWQiIGV2ZW50IHdpdGggdGhlIHRpbWUgZnJvbSB0aGUgbWVldGluZyBrZXkgYXJyaXZpbmcsIGFuZCBmcm9tIHRoZSBwYWdlIG9wZW5pbmcsIHRvIGJlaW5nIGNvbm5lY3RlZCwgc28gam9pbmluZyB0aW1lIGNhbiBiZSBtZWFzdXJlZCBuZXh0IHRpbWUuCi0gTm90IGNoYW5nZWQ6IGEgc2Vjb25kIHNpZ24taW4gb2YgdGhlIHNhbWUgYWNjb3VudCBhbHJlYWR5IGNsb3NlcyB0aGUgb2xkZXIgb25lIHdpdGggYSBtZXNzYWdlOyB0aGUgIlRhcCB0byBoZWFyIiBidXR0b24gZm9yIGJsb2NrZWQgc291bmQgYWxyZWFkeSBleGlzdHMuCi0gVGVzdGVkOiB0aGUgY2hhbmdlZCBmaWxlcyBwYXJzZTsgaW5zdGFsbGVyIGNoZWNrZWQgYnkgaGFzaC4gTm90IHJ1bjogYSByZWFsIG1lZXRpbmcsIGxpbnQsIHRoZSBwcm9kdWN0aW9uIGJ1aWxkLgo=
'@
$P_1 = @((ConvertFrom-MtBase64 'ICBpZiAoY2ZnKSBhd2FpdCBuZXcgUm9vbVNlcnZpY2VDbGllbnQoY2ZnLmh0dHBVcmwsIGNmZy5rZXksIGNmZy5zZWNyZXQpLmRlbGV0ZVJvb20ocm9vbU5hbWUobS5pZCkpLmNhdGNoKCgpID0+IHt9KTsK'), (ConvertFrom-MtBase64 'ICAvLyBOb3QgYXdhaXRlZDogdGhlIG1lZXRpbmcgaXMgYWxyZWFkeSBtYXJrZWQgZW5kZWQgYWJvdmUsIGFuZCB3YWl0aW5nIGZvciBMaXZlS2l0IHRvIGFuc3dlciBtYWRlIEVuZCBzbG93IChhbmQgdW5saW1pdGVkIGluIHRpbWUpLgogIGlmIChjZmcpIG5ldyBSb29tU2VydmljZUNsaWVudChjZmcuaHR0cFVybCwgY2ZnLmtleSwgY2ZnLnNlY3JldCkuZGVsZXRlUm9vbShyb29tTmFtZShtLmlkKSkuY2F0Y2goKCkgPT4ge30pOwo='))
$P_2 = @((ConvertFrom-MtBase64 'ICBhc3luYyBmdW5jdGlvbiBlbmQoKSB7CiAgICBsZWF2aW5nLmN1cnJlbnQgPSB0cnVlOwogICAgc2F2ZVJlam9pbihjb2RlLCBudWxsKTsKICAgIHRyeSB7CiAgICAgIGF3YWl0IG1lZXRpbmdzQXBpLmVuZChjb2RlKTsKICAgIH0gY2F0Y2ggewogICAgICAvKiB0aGUgcm9vbSBjbG9zZXMgYW55d2F5IHdoZW4gdGhlIHRpbWUgaXMgdXAgKi8KICAgIH0KICAgIHNldExlZnQodHJ1ZSk7CiAgfQo='), (ConvertFrom-MtBase64 'ICBmdW5jdGlvbiBlbmQoKSB7CiAgICAvLyBMZWF2ZSBhdCBvbmNlIGFuZCBsZXQgdGhlIHNlcnZlciBjbG9zZSB0aGUgcm9vbSBpbiB0aGUgYmFja2dyb3VuZCAoRW5kIHVzZWQgdG8gd2FpdCBmb3IgdGhlIGFuc3dlciwgYW5kIGNvdWxkIHRha2UgbG9uZykuCiAgICBsZWF2aW5nLmN1cnJlbnQgPSB0cnVlOwogICAgc2F2ZVJlam9pbihjb2RlLCBudWxsKTsKICAgIG1lZXRpbmdzQXBpLmVuZChjb2RlKS5jYXRjaCgoKSA9PiB7fSk7IC8vIHRoZSByb29tIGNsb3NlcyBhbnl3YXkgd2hlbiB0aGUgdGltZSBpcyB1cAogICAgc2V0TGVmdCh0cnVlKTsKICB9Cg=='))
$P_3 = @((ConvertFrom-MtBase64 'ICBpZiAoZXJyb3IgJiYgIXNlc3Npb24pIHJldHVybiBzaGVsbCg8cCBjbGFzc05hbWU9ImVycm9yLWJveCI+e2Vycm9yfTwvcD4pOwo='), (ConvertFrom-MtBase64 'ICBpZiAoZXJyb3IgJiYgIXNlc3Npb24pIHJldHVybiBzaGVsbCg8ZGl2PjxwIGNsYXNzTmFtZT0iZXJyb3ItYm94Ij57ZXJyb3J9PC9wPjxidXR0b24gY2xhc3NOYW1lPSJidG4gcHJpbWFyeSIgb25DbGljaz17KCkgPT4gd2luZG93LmxvY2F0aW9uLnJlbG9hZCgpfT5UcnkgYWdhaW48L2J1dHRvbj48L2Rpdj4pOwo='))
$P_4 = @((ConvertFrom-MtBase64 'ICAgIHB1c2goImpvaW4iLCB7IC4uLm5ldEluZm8oKSwgbG93RGF0YTogISFsb3dSZWYuY3VycmVudCwgbW9iaWxlOiAvTW9iaXxBbmRyb2lkfGlQaG9uZS9pLnRlc3QobmF2aWdhdG9yLnVzZXJBZ2VudCB8fCAiIikgfSk7Cg=='), (ConvertFrom-MtBase64 'ICAgIHB1c2goImpvaW4iLCB7IC4uLm5ldEluZm8oKSwgbG93RGF0YTogISFsb3dSZWYuY3VycmVudCwgbW9iaWxlOiAvTW9iaXxBbmRyb2lkfGlQaG9uZS9pLnRlc3QobmF2aWdhdG9yLnVzZXJBZ2VudCB8fCAiIikgfSk7CiAgICAvLyBIb3cgbG9uZyBqb2luaW5nIHRvb2sgKGZpZWxkIHRlc3QpOiBmcm9tIHRoZSBtb21lbnQgdGhlIG1lZXRpbmcga2V5IGFycml2ZWQsIGFuZCBmcm9tIHRoZSBwYWdlIG9wZW5pbmcuCiAgICBjb25zdCBvcGVuZWRBdCA9IERhdGUubm93KCk7CiAgICBjb25zdCBwdXNoQ29ubmVjdGVkID0gKCkgPT4gcHVzaCgiY29ubmVjdGVkIiwgeyBzaW5jZUtleU1zOiBEYXRlLm5vdygpIC0gb3BlbmVkQXQsIHNpbmNlUGFnZU1zOiBNYXRoLnJvdW5kKHBlcmZvcm1hbmNlLm5vdygpKSwgc3RhdGU6IHJvb20uc3RhdGUgfSk7CiAgICBpZiAocm9vbS5zdGF0ZSA9PT0gImNvbm5lY3RlZCIpIHB1c2hDb25uZWN0ZWQoKTsKICAgIGVsc2Ugcm9vbS5vbmNlKFJvb21FdmVudC5Db25uZWN0ZWQsIHB1c2hDb25uZWN0ZWQpOwo='))
$P_5 = @((ConvertFrom-MtBase64 'ICAgICAgcm9vbS5vZmYoUm9vbUV2ZW50LlJlY29ubmVjdGluZywgb25SZWNvbm5lY3RpbmcpLm9mZihSb29tRXZlbnQuUmVjb25uZWN0ZWQsIG9uUmVjb25uZWN0ZWQpLm9mZihSb29tRXZlbnQuQ29ubmVjdGlvblF1YWxpdHlDaGFuZ2VkLCBvblF1YWxpdHkpOwo='), (ConvertFrom-MtBase64 'ICAgICAgcm9vbS5vZmYoUm9vbUV2ZW50LkNvbm5lY3RlZCwgcHVzaENvbm5lY3RlZCk7CiAgICAgIHJvb20ub2ZmKFJvb21FdmVudC5SZWNvbm5lY3RpbmcsIG9uUmVjb25uZWN0aW5nKS5vZmYoUm9vbUV2ZW50LlJlY29ubmVjdGVkLCBvblJlY29ubmVjdGVkKS5vZmYoUm9vbUV2ZW50LkNvbm5lY3Rpb25RdWFsaXR5Q2hhbmdlZCwgb25RdWFsaXR5KTsK'))
$P_6 = @((ConvertFrom-MtBase64 'ICBjb25zdCByZXMgPSBhd2FpdCBmZXRjaChgJHtCQVNFfSR7cGF0aH1gLCB7CiAgICBtZXRob2QsCiAgICBoZWFkZXJzOiB7ICJDb250ZW50LVR5cGUiOiAiYXBwbGljYXRpb24vanNvbiIsIC4uLihhdXRoID8geyBBdXRob3JpemF0aW9uOiBgQmVhcmVyICR7YXV0aH1gIH0gOiB7fSksIC4uLihyb29tVG9rZW4gPyB7ICJ4LXJvb20tdG9rZW4iOiByb29tVG9rZW4gfSA6IHt9KSB9LAogICAgYm9keTogYm9keSA/IEpTT04uc3RyaW5naWZ5KGJvZHkpIDogdW5kZWZpbmVkLAogIH0pOwo='), (ConvertFrom-MtBase64 'ICAvLyBBIHNsb3cgc2VydmVyIHVzZWQgdG8gbGVhdmUgdGhlIHBhZ2Ugd2FpdGluZyBmb3IgZXZlcjogYWZ0ZXIgMzAgc2Vjb25kcyBpdCBzYXlzIHNvLCBpbnN0ZWFkIG9mIHNob3dpbmcgIkxvYWRpbmcuLi4iIGZvciBldmVyLgogIGNvbnN0IGN0bCA9IHR5cGVvZiBBYm9ydENvbnRyb2xsZXIgIT09ICJ1bmRlZmluZWQiID8gbmV3IEFib3J0Q29udHJvbGxlcigpIDogbnVsbDsKICBjb25zdCB0aW1lciA9IGN0bCA/IHNldFRpbWVvdXQoKCkgPT4gY3RsLmFib3J0KCksIDMwMDAwKSA6IG51bGw7CiAgbGV0IHJlczsKICB0cnkgewogICAgcmVzID0gYXdhaXQgZmV0Y2goYCR7QkFTRX0ke3BhdGh9YCwgewogICAgICBtZXRob2QsCiAgICAgIGhlYWRlcnM6IHsgIkNvbnRlbnQtVHlwZSI6ICJhcHBsaWNhdGlvbi9qc29uIiwgLi4uKGF1dGggPyB7IEF1dGhvcml6YXRpb246IGBCZWFyZXIgJHthdXRofWAgfSA6IHt9KSwgLi4uKHJvb21Ub2tlbiA/IHsgIngtcm9vbS10b2tlbiI6IHJvb21Ub2tlbiB9IDoge30pIH0sCiAgICAgIGJvZHk6IGJvZHkgPyBKU09OLnN0cmluZ2lmeShib2R5KSA6IHVuZGVmaW5lZCwKICAgICAgc2lnbmFsOiBjdGwgPyBjdGwuc2lnbmFsIDogdW5kZWZpbmVkLAogICAgfSk7CiAgfSBjYXRjaCAoZSkgewogICAgaWYgKGUgJiYgZS5uYW1lID09PSAiQWJvcnRFcnJvciIpIHsKICAgICAgY29uc3QgZXJyID0gbmV3IEVycm9yKCJUaGlzIGlzIHRha2luZyBsb25nZXIgdGhhbiB1c3VhbC4gQ2hlY2sgeW91ciBjb25uZWN0aW9uIGFuZCB0cnkgYWdhaW4uIik7CiAgICAgIGVyci5zdGF0dXMgPSAwOwogICAgICB0aHJvdyBlcnI7CiAgICB9CiAgICB0aHJvdyBlOwogIH0gZmluYWxseSB7CiAgICBpZiAodGltZXIpIGNsZWFyVGltZW91dCh0aW1lcik7CiAgfQo='))
$P_7 = @((ConvertFrom-MtBase64 'ICAgICAgICBjb25zdCB7IEtyaXNwTm9pc2VGaWx0ZXIsIGlzS3Jpc3BOb2lzZUZpbHRlclN1cHBvcnRlZCB9ID0gYXdhaXQgaW1wb3J0KCIuL2tyaXNwRmlsdGVyLmpzIik7CiAgICAgICAgaWYgKCFpc0tyaXNwTm9pc2VGaWx0ZXJTdXBwb3J0ZWQoKSkgdGhyb3cgbmV3IEVycm9yKCJ1bnN1cHBvcnRlZCIpOwogICAgICAgIHByb2MuY3VycmVudCA9IHByb2MuY3VycmVudCB8fCBLcmlzcE5vaXNlRmlsdGVyKHsgcXVhbGl0eTogbG93RW5kRGV2aWNlKCkgPyAibG93IiA6ICJtZWRpdW0iIH0pOwogICAgICAgIGF3YWl0IHRyYWNrLnNldFByb2Nlc3Nvcihwcm9jLmN1cnJlbnQpOwogICAgICAgIGlmICghZGVhZCkgc2V0U3RhdGUoIm9uIik7CiAgICAgIH0gY2F0Y2ggewogICAgICAgIHByb2MuY3VycmVudCA9IG51bGw7Cg=='), (ConvertFrom-MtBase64 'ICAgICAgICAvLyBBIHNsb3cgbmV0d29yayB1c2VkIHRvIGxlYXZlIHRoaXMgd2FpdGluZyBmb3IgZXZlciAoNiBNQiB0byBmZXRjaCkgYW5kIGEgZmFpbGVkIHN0YXJ0IGNvdWxkIGxlYXZlIHRoZSB2b2ljZSBzaWxlbnQ6CiAgICAgICAgLy8gYWZ0ZXIgMTIgc2Vjb25kcyBpdCBnaXZlcyB1cCwgdGFrZXMgdGhlIGZpbHRlciBvZmYgdGhlIG1pY3JvcGhvbmUgYW5kIGtlZXBzIHRoZSBicm93c2VyJ3Mgb3duIG5vaXNlIHJlbW92YWwuCiAgICAgICAgY29uc3QgbGltID0gKHApID0+IFByb21pc2UucmFjZShbcCwgbmV3IFByb21pc2UoKF8sIG5vKSA9PiBzZXRUaW1lb3V0KCgpID0+IG5vKG5ldyBFcnJvcigic2xvdyIpKSwgMTIwMDApKV0pOwogICAgICAgIGNvbnN0IHsgS3Jpc3BOb2lzZUZpbHRlciwgaXNLcmlzcE5vaXNlRmlsdGVyU3VwcG9ydGVkIH0gPSBhd2FpdCBsaW0oaW1wb3J0KCIuL2tyaXNwRmlsdGVyLmpzIikpOwogICAgICAgIGlmICghaXNLcmlzcE5vaXNlRmlsdGVyU3VwcG9ydGVkKCkpIHRocm93IG5ldyBFcnJvcigidW5zdXBwb3J0ZWQiKTsKICAgICAgICBwcm9jLmN1cnJlbnQgPSBwcm9jLmN1cnJlbnQgfHwgS3Jpc3BOb2lzZUZpbHRlcih7IHF1YWxpdHk6IGxvd0VuZERldmljZSgpID8gImxvdyIgOiAibWVkaXVtIiB9KTsKICAgICAgICBhd2FpdCBsaW0odHJhY2suc2V0UHJvY2Vzc29yKHByb2MuY3VycmVudCkpOwogICAgICAgIGlmICghZGVhZCkgc2V0U3RhdGUoIm9uIik7CiAgICAgIH0gY2F0Y2ggewogICAgICAgIHRyeSB7CiAgICAgICAgICBtaWNUcmFjaygpPy5zdG9wUHJvY2Vzc29yPy4oKS5jYXRjaCgoKSA9PiB7fSk7CiAgICAgICAgfSBjYXRjaCB7CiAgICAgICAgICAvKiBub3RoaW5nIHRvIHJlbW92ZSAqLwogICAgICAgIH0KICAgICAgICBwcm9jLmN1cnJlbnQgPSBudWxsOwo='))
$H_0 = @(@(,$P_1))
$H_1 = @(@(,$P_2) + @(,$P_3) + @(,$P_4) + @(,$P_5))
$H_2 = @(@(,$P_6))
$H_3 = @(@(,$P_7))
$HH = @($H_0, $H_1, $H_2, $H_3)

# ---- check first, change nothing yet
foreach ($f in @($FILES) + @($F_DEC)) { if (-not (Test-Path (Get-MtPath $f))) { Stop-Mt "$f not found." } }
$text = @(); $state = @()
for ($i = 0; $i -lt 4; $i++) {
  $t = Read-MtText $FILES[$i]; $s = Test-MtPatch $t $HH[$i]
  if ($s -eq "bad") { Stop-Mt ($FILES[$i] + " does not have the lines this installer looks for (changed since, or by hand). Send the file to Claude.") }
  $text += $t; $state += $s
}
$d = Read-MtText $F_DEC
$decDone = $d.Contains("## Meetings: End, waiting, joining time")

# ---- back up and write
$bak = Join-Path $Root ("bak-meetings-fix-" + (Get-Date -Format "yyyyMMdd-HHmmss-fff"))
New-Item -ItemType Directory -Path $bak | Out-Null
foreach ($f in @($FILES) + @($F_DEC)) { Copy-Item (Get-MtPath $f) (Join-Path $bak ($f -replace '/', '_')) }
$done = @()
for ($i = 0; $i -lt 4; $i++) {
  if ($state[$i] -eq "done") { $done += ($FILES[$i] + "  (already up to date)") }
  else { Write-MtText $FILES[$i] (Invoke-MtPatch $text[$i] $HH[$i]); $done += ($FILES[$i] + "  (changed)") }
}
if ($decDone) { $done += "$F_DEC  (already up to date)" } else { Write-MtText $F_DEC ($d + (ConvertTo-MtEol $d $dec)); $done += "$F_DEC  (entry added)" }

# ---- check afterwards
$bad = @()
for ($i = 0; $i -lt 4; $i++) { if ((Test-MtPatch (Read-MtText $FILES[$i]) $HH[$i]) -ne "done") { $bad += $FILES[$i] } }
if (-not (Read-MtText $F_DEC).Contains("## Meetings: End, waiting, joining time")) { $bad += $F_DEC }
if ($bad.Count) { Write-Host ("CHECK FAILED for: " + ($bad -join ", ") + ". Your old files are in " + $bak) -ForegroundColor Red; exit 1 }
Write-Host "Meetings fix installed and checked:" -ForegroundColor Green
$done | ForEach-Object { Write-Host ("  " + $_) }
Write-Host ("Backup: " + $bak)
Write-Host "Next: npm run dev in client, try a meeting (join, speak, End), then build, commit and push yourself." -ForegroundColor Green
