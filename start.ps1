# MediMate AI - Launcher Script
Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "       MediMate AI — Your Health. Our Priority." -ForegroundColor Cyan
Write-Host "========================================================" -ForegroundColor Cyan
Set-Location -Path $PSScriptRoot

$serverJob = Start-Job -ScriptBlock {
    Set-Location -Path $using:PSScriptRoot\server
    npx tsx src/index.ts
}

Start-Sleep -Seconds 3

$clientJob = Start-Job -ScriptBlock {
    Set-Location -Path $using:PSScriptRoot\client
    npx vite --host 0.0.0.0 --port 5173
}

Start-Sleep -Seconds 2

Write-Host "`nMediMate AI is running!" -ForegroundColor Green
Write-Host "➜ Local Web App: http://localhost:5173" -ForegroundColor Yellow
Write-Host "➜ Unified Server: http://localhost:3001" -ForegroundColor Yellow

Start-Process "http://localhost:5173"

