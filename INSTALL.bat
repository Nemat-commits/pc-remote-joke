@echo off
title PC Remote - Installation
cd /d %~dp0
echo ============================================
echo    PC Remote - Installation
echo ============================================
echo.

echo Step 1 of 2: Checking for Node.js...
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js is not installed yet.
  echo.
  echo   1. Go to https://nodejs.org
  echo   2. Download the LTS version and install it ^(keep clicking Next^)
  echo   3. Then double-click INSTALL.bat again
  echo.
  pause
  exit /b 1
)
node -v
echo   Node.js found. Good!
echo.

echo Step 2 of 2: Installing the app (about a minute)...
echo.
call node scripts\setup.js
if errorlevel 1 (
  echo.
  echo   Installation failed. Check your internet connection and try again.
  echo.
  pause
  exit /b 1
)
echo.
echo ============================================
echo   All done! Now double-click START.bat
echo ============================================
echo.
pause
