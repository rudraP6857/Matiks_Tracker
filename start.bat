@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Matiks Streak Studio

echo.
echo   Matiks Streak Studio
echo   Keep this window open while using the app.
echo   Closing this window stops the web app.
echo.

"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%CD%\scripts\windows-start.ps1" -AppDir "%CD%"
set "EXITCODE=%ERRORLEVEL%"
if not "%EXITCODE%"=="0" (
  echo.
  echo The app stopped or could not start. Read the message above or check .runtime\server.err.log.
  echo.
  pause
)
exit /b %EXITCODE%
