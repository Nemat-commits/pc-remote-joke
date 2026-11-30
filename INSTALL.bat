@echo off
title PC Remote - Install
echo ============================================
echo    PC Remote - Installation
echo ============================================
echo.
echo Step 1 of 2: Checking for Node.js (a small program the app needs)...
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo.
  echo   Node.js is not installed yet. Don't worry, it takes 2 minutes:
  echo     1. Go to https://nodejs.org
  echo     2. Click the big green button that says LTS
  echo     3. Run the downloaded file, keep clicking Next, then Finish
  echo     4. When it's done, double-click this INSTALL.bat file again
  echo.
  pause
  exit /b 1
)
echo   Node.js found. Good!
echo.
echo Step 2 of 2: Installing the app (about a minute)...
cd /d %~dp0agent
call npm install
if %errorlevel% neq 0 (
  echo.
  echo   Something went wrong during install.
  echo   Please take a screenshot of this window and ask for help.
  pause
  exit /b 1
)
echo.
echo ============================================
echo    Installation complete!
echo    Now double-click START.bat to run the app.
echo ============================================
pause
