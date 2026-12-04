@echo off
setlocal
title MediMate AI — Cloudflare Secure Remote Tunnel
color 0B

echo ===================================================================
echo             MEDIMATE AI - CLOUDFLARE SECURE REMOTE ACCESS
echo ===================================================================
echo.
echo Starting secure Cloudflare Tunnel for MediMate AI...
echo Accessible from any mobile data, Wi-Fi, phone, or laptop worldwide!
echo.

if not exist "%~dp0cloudflared.exe" (
    echo [Error] cloudflared.exe not found in %~dp0
    pause
    exit /b 1
)

"%~dp0cloudflared.exe" tunnel --protocol http2 --url http://localhost:3001
pause
