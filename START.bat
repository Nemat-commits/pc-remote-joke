@echo off
title PC Remote - Running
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
cd /d %~dp0agent
node src/index.js
echo.
echo The app has stopped. You can close this window.
pause
