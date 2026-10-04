# Varsitor pre-commit check (updated 2026-10-04).
# Run from the project folder before every commit:
#   cd C:\Users\USER\Projects\invigil-app
#   powershell -ExecutionPolicy Bypass -File .\pre-commit-check.ps1
# Red = must fix before committing. Yellow = look at it, may be fine.

$ErrorActionPreference = "Stop"
$failed = $false

function Section($title) {
    Write-Host ""
    Write-Host "== $title ==" -ForegroundColor Cyan
}

# Every file git would commit right now: changed, added, renamed or new
# (not ignored), with forward slashes.
function PendingFiles {
    $lines = & git status --porcelain --untracked-files=all
    $out = @()
    foreach ($l in $lines) {
        if ($l.Length -lt 4) { continue }
        $p = $l.Substring(3)
        if ($p -match " -> ") { $p = ($p -split " -> ")[-1] }
        $p = $p.Trim('"') -replace "\\", "/"
        if ($l.Substring(0, 2) -match "D") { continue }
        $out += $p
    }
    return $out
}

Section "Git"
$branch = (& git rev-parse --abbrev-ref HEAD).Trim()
Write-Host "Branch: $branch"
$pending = @(PendingFiles)
Write-Host "Files to commit: $($pending.Count)"

Section "Checking every server file parses (node --check)"
$serverFiles = Get-ChildItem -Path .\server\src -Recurse -Filter *.js
$serverFailCount = 0
foreach ($f in $serverFiles) {
    $output = & node --check $f.FullName 2>&1
    if ($LASTEXITCODE -ne 0) {
        Write-Host "FAIL: $($f.FullName)" -ForegroundColor Red
        Write-Host $output
        $serverFailCount++
        $failed = $true
    }
}
if ($serverFailCount -eq 0) {
    Write-Host "OK - all $($serverFiles.Count) server files parse cleanly." -ForegroundColor Green
} else {
    Write-Host "$serverFailCount of $($serverFiles.Count) server files FAILED." -ForegroundColor Red
}

Section "Building the client (npm run build)"
Push-Location .\client
& npm run build
$clientBuildOk = ($LASTEXITCODE -eq 0)
Pop-Location
if ($clientBuildOk) {
    Write-Host "OK - client builds cleanly." -ForegroundColor Green
} else {
    Write-Host "Client build FAILED." -ForegroundColor Red
    $failed = $true
}

Section "Secrets: .env files"
$envPattern = "(^|/)\.env(\..+)?$"
$envPending = $pending | Where-Object { $_ -match $envPattern -and $_ -notmatch "\.env\.example$" }
$envTracked = & git ls-files | Where-Object { $_ -match $envPattern -and $_ -notmatch "\.env\.example$" }
if ($envPending -or $envTracked) {
    Write-Host "A REAL .env FILE WOULD GO TO GITHUB - DO NOT COMMIT:" -ForegroundColor Red
    @($envPending) + @($envTracked) | Select-Object -Unique | ForEach-Object { Write-Host "  $_" -ForegroundColor Red }
    Write-Host "  If one is already tracked: git rm --cached <file>  (keeps your copy), then change those passwords/keys." -ForegroundColor Red
    $failed = $true
} else {
    Write-Host "OK - no .env file is tracked or about to be committed." -ForegroundColor Green
}

Section "Secrets: passwords and keys inside files"
$secretPatterns = @(
    @{ Name = "database URL with password"; Rx = "postgres(ql)?://[^:\s/]+:[^@\s]{3,}@" },
    @{ Name = "private key"; Rx = "-----BEGIN [A-Z ]*PRIVATE KEY-----" },
    @{ Name = "Supabase service key"; Rx = "SUPABASE_SERVICE_ROLE_KEY\s*[=:]\s*['""]?[A-Za-z0-9._-]{20,}" },
    @{ Name = "JWT / API token"; Rx = "eyJhbGciOi[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}" },
    @{ Name = "Google API key"; Rx = "AIza[0-9A-Za-z_-]{30,}" },
    @{ Name = "secret assignment"; Rx = "(JWT_SECRET|LIVEKIT_API_SECRET|SMTP_PASS|GEMINI_API_KEY)\s*=\s*['""]?[^\s'""$]{8,}" }
)
$placeholderRx = "(?i)process\.env|your[-_ ]?pass|password|change[-_ ]?me|change-in-production|example|placeholder|dev-secret|xxxx|<|\$\{"
$secretHits = @()
foreach ($p in $pending) {
    if ($p -match "\.env\.example$" -or $p -match "(^|/)node_modules/" -or $p -match "pre-commit-check\.ps1$") { continue }
    if (-not (Test-Path -LiteralPath $p -PathType Leaf)) { continue }
    if ((Get-Item -LiteralPath $p).Length -gt 2MB) { continue }
    if ($p -match "\.(png|jpe?g|gif|webp|ico|pdf|zip|woff2?|ttf|xlsx|docx)$") { continue }
    $text = Get-Content -LiteralPath $p -Raw -ErrorAction SilentlyContinue
    if (-not $text) { continue }
    foreach ($sp in $secretPatterns) {
        foreach ($m in [regex]::Matches($text, $sp.Rx)) {
            # Skip obvious placeholders and code that reads the real value
            # from the environment (e.g. process.env.SMTP_PASS).
            if ($m.Value -match $placeholderRx) { continue }
            $secretHits += "  $p  ($($sp.Name))"
            break
        }
    }
}
if ($secretHits.Count) {
    Write-Host "POSSIBLE PASSWORD/KEY IN A FILE TO BE COMMITTED - check and remove before committing:" -ForegroundColor Red
    $secretHits | ForEach-Object { Write-Host $_ -ForegroundColor Red }
    $failed = $true
} else {
    Write-Host "OK - no passwords or keys found in the files to be committed." -ForegroundColor Green
}

Section "Leftover backup files"
$bakPattern = "\.(bak[0-9]*|orig|pgbak|durbak|fixbak|progbak|rej)$|\.bak-[^/]*$|\.bak[0-9]+$"
$bakHits = $pending | Where-Object { $_ -match $bakPattern }
if ($bakHits) {
    Write-Host "Backup files would go to GitHub (they should be ignored - see .gitignore):" -ForegroundColor Red
    $bakHits | ForEach-Object { Write-Host "  $_" -ForegroundColor Red }
    $failed = $true
} else {
    Write-Host "OK - no backup files in the commit." -ForegroundColor Green
}
$bakTracked = & git ls-files | Where-Object { $_ -match $bakPattern }
if ($bakTracked) {
    Write-Host "Backup files already in GitHub from earlier commits (safe to remove from git; your copies stay):" -ForegroundColor Yellow
    $bakTracked | ForEach-Object { Write-Host "  $_" -ForegroundColor Yellow }
    Write-Host '  To remove them from git:  git ls-files | Select-String -Pattern "\.(pgbak|durbak|fixbak|orig)$|\.bak" | ForEach-Object { git rm --cached --quiet $_.Line }' -ForegroundColor Yellow
}

Section "Large files"
$big = $pending | Where-Object { (Test-Path -LiteralPath $_ -PathType Leaf) -and (Get-Item -LiteralPath $_).Length -gt 5MB }
if ($big) {
    Write-Host "Files over 5 MB (GitHub slows down; are these meant to be committed?):" -ForegroundColor Yellow
    $big | ForEach-Object { Write-Host ("  {0}  ({1:N1} MB)" -f $_, ((Get-Item -LiteralPath $_).Length / 1MB)) -ForegroundColor Yellow }
} else {
    Write-Host "OK - no very large files." -ForegroundColor Green
}

Section "Checking for leftover 'Invigil' brand references"
$staleHits = Get-ChildItem -Path .\server\src, .\client\src -Recurse -Include *.js, *.jsx |
    Select-String -Pattern "invigil(?!at)" -CaseSensitive:$false |
    Where-Object { $_.Line -notmatch "invigilat" }
if ($staleHits) {
    Write-Host "Found possible leftover 'Invigil' references (double-check these, not necessarily wrong):" -ForegroundColor Yellow
    $staleHits | ForEach-Object { Write-Host "  $($_.Path):$($_.LineNumber)  $($_.Line.Trim())" -ForegroundColor Yellow }
} else {
    Write-Host "OK - no leftover brand references found." -ForegroundColor Green
}

Section "Summary"
if ($failed) {
    Write-Host "One or more checks FAILED - fix these before committing." -ForegroundColor Red
    exit 1
} else {
    Write-Host "All checks passed. Safe to commit." -ForegroundColor Green
    exit 0
}
