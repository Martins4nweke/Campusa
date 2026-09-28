$ErrorActionPreference = "Stop"
$failed = $false

function Section($title) {
    Write-Host ""
    Write-Host "== $title ==" -ForegroundColor Cyan
}

Section "Checking every server file parses (node --check)"
$serverFiles = Get-ChildItem -Path .\server\src -Recurse -Filter *.js
$serverFileCount = $serverFiles.Count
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
    Write-Host "OK - all $serverFileCount server files parse cleanly." -ForegroundColor Green
} else {
    Write-Host "$serverFailCount of $serverFileCount server files FAILED." -ForegroundColor Red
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

Section "Checking for .env files about to be committed"
$gitStatus = & git status --porcelain
$envHits = $gitStatus | Where-Object { $_ -match "\.env$" -and $_ -notmatch "\.env\.example" }
if ($envHits) {
    Write-Host "FOUND REAL .env FILE(S) STAGED/CHANGED - DO NOT COMMIT:" -ForegroundColor Red
    $envHits | ForEach-Object { Write-Host "  $_" -ForegroundColor Red }
    $failed = $true
} else {
    Write-Host "OK - no real .env file is staged or modified." -ForegroundColor Green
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