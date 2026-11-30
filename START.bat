@echo off
title PC Remote - Running
cd /d %~dp0

REM Optional: put your public relay address on one line in relay-url.txt
REM (e.g. wss://pc-remote-joke.fly.dev) to reach this PC from anywhere.
if exist "relay-url.txt" (
  set /p RELAY_URL=<"relay-url.txt"
)

REM First run? Install everything automatically (one command, under the hood).
if not exist "agent\node_modules\express" (
  echo ============================================
  echo    First run - setting things up
  echo ============================================
  echo.
  echo   Installing the libraries. This takes about a minute.
  echo   Leave this window open...
  echo.
  call node scripts\setup.js
  if errorlevel 1 (
    echo.
    echo   Setup failed. Check your internet connection, then
    echo   double-click this file again.
    echo.
    pause
    exit /b 1
  )
  echo.
)

echo ============================================
echo    PC Remote is running!
echo.
echo    1. Open your web browser (Chrome, Edge, Firefox...)
echo    2. Go to:  http://localhost:3000
echo    3. Type in the Access Key printed below
echo.
echo    Keep the key secret - anyone with it can control this PC.
echo    To stop the app, just close this window.
echo ============================================
echo.
node agent\src\index.js
echo.
echo The app has stopped. You can close this window.
pause
