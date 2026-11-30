@echo off
setlocal enabledelayedexpansion
title PC Remote - Public Tunnel
cd /d %~dp0

echo ============================================
echo    PC Remote - public access (Cloudflare)
echo ============================================
echo.

REM Download the tunnel client on first run (~53 MB, once).
if not exist "cloudflared.exe" (
  echo   Downloading cloudflared.exe ^(about 53 MB, one time^)...
  echo.
  curl.exe -L -o cloudflared.exe https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe
  if errorlevel 1 (
    echo.
    echo   Download failed. Check your internet connection and run this again.
    pause
    exit /b 1
  )
  echo.
  echo   Downloaded. Good.
  echo.
)

echo   Starting the agent if it isn't already running...
powershell -NoProfile -Command "if (-not (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue)) { Start-Process -WindowStyle Minimized -FilePath '%~dp0START.bat' }"
timeout /t 4 >nul

echo.
echo   Opening the tunnel. Your public address appears below.
echo   Copy the https://....trycloudflare.com line into any browser,
echo   then enter your access key from .access-key
echo.
echo   Leave this window open. Close it to end public access.
echo ============================================
echo.

cloudflared.exe tunnel --url http://localhost:3000

echo.
echo The tunnel has stopped. Public access is now closed.
pause
