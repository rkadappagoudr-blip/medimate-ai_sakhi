@echo off
setlocal
title MediMate AI — Secure Remote Sharing
color 0B

echo ===================================================================
echo             MEDIMATE AI - LIVE REMOTE ACCESS
echo ===================================================================
echo.
echo Launching secure HTTPS remote tunnel for MediMate AI (Port 3001)...
echo Works on any network: Mobile Data (4G/5G), Wi-Fi, Android, iPhone, PC.
echo.

if exist "%~dp0cloudflared.exe" (
    echo [OK] Using Cloudflare Edge Tunnel...
    "%~dp0cloudflared.exe" tunnel --protocol http2 --url http://localhost:3001
) else (
    echo [Tunnel] Using Tunnelmole...
    call tunnelmole 3001
)

pause