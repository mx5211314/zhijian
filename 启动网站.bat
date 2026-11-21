@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-website.ps1" %*
set "launch_exit=%errorlevel%"
if not "%launch_exit%"=="0" (
  echo.
  echo Domain website startup failed. Review the error above, then press any key to close.
  pause >nul
)
exit /b %launch_exit%
