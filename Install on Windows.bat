@echo off
REM Double-click to install the game, with a desktop icon and a Start menu entry.
setlocal
cd /d "%~dp0"
set "GAUNTLET_SOURCE=%CD%"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "docs\install.ps1"
if errorlevel 1 pause
endlocal
