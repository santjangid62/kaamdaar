@echo off
setlocal
title Kaamdaar Client Setup
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup-client.ps1" %*
echo.
if errorlevel 1 (
  echo Setup failed. Read the message above.
) else (
  echo Setup finished.
)
pause
endlocal
