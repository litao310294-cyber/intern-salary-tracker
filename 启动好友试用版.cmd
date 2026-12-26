@echo off
setlocal
cd /d "%~dp0"
node multiuser.js --open
if errorlevel 1 pause
