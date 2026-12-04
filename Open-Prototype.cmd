@echo off
setlocal
cd /d "%~dp0"
title Expense App - Prototype
where npm.cmd >nul 2>nul
if errorlevel 1 (
  echo Node.js / npm was not found. Install Node.js, then open this file again.
  pause
  exit /b 1
)
if not exist "node_modules\vite\bin\vite.js" (
  echo Dependencies are missing. Run npm.cmd install in this folder first.
  pause
  exit /b 1
)
echo Opening http://localhost:5173/prototype
echo Keep this window open while using the prototype.
echo Press Ctrl+C in this window to stop the server.
echo.
call npm.cmd run prototype
if errorlevel 1 (
  echo.
  echo The server could not start. Review the error above.
  pause
  exit /b 1
)
