@echo off
chcp 65001 >nul
title Orbita Bridge - DEMO MODE
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found. Install Node.js 22 LTS from https://nodejs.org/
  pause
  exit /b 1
)

if not exist node_modules (
  echo [ORBITA] First run: installing dependencies...
  call npm install --omit=dev
  if errorlevel 1 (
    echo [ERROR] npm install failed.
    pause
    exit /b 1
  )
)

echo [ORBITA] Starting in DEMO mode (no Star Citizen required)...
node server.mjs --demo %*
pause
