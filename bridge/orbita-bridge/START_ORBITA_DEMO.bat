@echo off
rem Legacy launcher (demo mode): starts the tray app without keeping a console window open.
cd /d "%~dp0"
start "" "%~dp0OrbitaBridge.exe" --demo %*
exit /b 0
