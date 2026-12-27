@echo off
cd /d "%~dp0"
set "TRIAL_DIR=%~dp0trial-data"
set "TRIAL_PORT=17540"
set "TRIAL_BIND_HOST=127.0.0.1"
set "TRIAL_ORIGIN="
set "TRIAL_KEY_FILE="
set "TRIAL_TRUST_PROXY=0"
set "AGENT_API_KEY="
set "INBOUND_MAIL_SECRET="
set "CMB_MAIL_ACCOUNT="
set "CMB_MAIL_AUTH_CODE="
set "CMB_MAIL_DISABLE_WEB_LOGIN=1"
node -e "fetch('http://127.0.0.1:17540/api/health',{signal:AbortSignal.timeout(2000)}).then(r=>r.json()).then(r=>process.exit(r.app==='salary-tracker'&&r.multiuser?0:1)).catch(()=>process.exit(1))"
if not errorlevel 1 (
  start "" "http://127.0.0.1:17540/account#login"
  exit /b
)
node multiuser.js --preview --open
pause
