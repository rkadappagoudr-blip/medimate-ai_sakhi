@echo off
setlocal enabledelayedexpansion
title MediMate AI — Healthcare Companion
color 0B

echo ===================================================================
echo               MEDIMATE AI - YOUR HEALTH. OUR PRIORITY.
echo ===================================================================
echo.

cd /d "%~dp0"

:: 1. Check Node.js
where node >nul 2>nul
if %ERRORLEVEL% neq 0 (
    color 0C
    echo [ERROR] Node.js is not installed or not in PATH!
    echo Please download and install Node.js (v18+) from: https://nodejs.org
    echo.
    pause
    exit /b 1
)

:: 2. Auto-install dependencies if missing
if not exist "node_modules\" (
    echo [1/3] Installing root dependencies...
    call npm install
)

if not exist "server\node_modules\" (
    echo [2/3] Installing server dependencies...
    cd server
    call npm install
    cd ..
)

if not exist "client\node_modules\" (
    echo [3/3] Installing client dependencies...
    cd client
    call npm install
    cd ..
)

:: 3. Build client if dist doesn't exist
if not exist "client\dist\" (
    echo [Setup] Building frontend production bundle...
    cd client
    call npm run build
    cd ..
)

echo.
echo ===================================================================
echo Starting MediMate AI Full-Stack Server...
echo Unified server with frontend, backend, SQLite DB & AI assistance!
echo ===================================================================
echo.

start "" "http://localhost:3001"

cd server
npx tsx src/index.ts
