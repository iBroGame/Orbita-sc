@echo off
rem Legacy launcher: starts the tray app without keeping a console window open.
cd /d "%~dp0"
start "" "%~dp0OrbitaBridge.exe" %*
exit /b 0
