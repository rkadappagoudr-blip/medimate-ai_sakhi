#!/bin/bash
set -e

echo "==================================================================="
echo "              MEDIMATE AI - YOUR HEALTH. OUR PRIORITY."
echo "==================================================================="

# Check Node.js
if ! command -v node &> /dev/null; then
    echo "[ERROR] Node.js is not installed. Please install Node.js v18+ from https://nodejs.org"
    exit 1
fi

# Install dependencies if missing
if [ ! -d "node_modules" ]; then
    echo "[1/3] Installing root dependencies..."
    npm install
fi

if [ ! -d "server/node_modules" ]; then
    echo "[2/3] Installing server dependencies..."
    cd server && npm install && cd ..
fi

if [ ! -d "client/node_modules" ]; then
    echo "[3/3] Installing client dependencies..."
    cd client && npm install && cd ..
fi

# Build client if dist doesn't exist
if [ ! -d "client/dist" ]; then
    echo "[Setup] Building frontend production bundle..."
    cd client && npm run build && cd ..
fi

echo ""
echo "==================================================================="
echo "Starting MediMate AI Full-Stack Server at http://localhost:3001..."
echo "==================================================================="

# Open browser
if which xdg-open > /dev/null; then
    xdg-open "http://localhost:3001" &
elif which open > /dev/null; then
    open "http://localhost:3001" &
fi

cd server
npx tsx src/index.ts

