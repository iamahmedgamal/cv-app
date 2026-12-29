@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
 echo Node.js 20 or newer is required. Use an existing installation.
 pause
 exit /b 1
)
node SERVE-LOCAL.mjs --open
pause
