@echo off
REM ============================================================
REM  Damascene AI Services — one-click stop
REM  Kills:
REM    - ngrok.exe (the public tunnel)
REM    - whatever is listening on ports 8100 / 18001 / 18002 / 18003
REM      (gateway, chatbot, visual-search, scene-generation subprocesses)
REM ============================================================

setlocal enabledelayedexpansion

echo Stopping ngrok...
taskkill /f /im ngrok.exe >nul 2>&1
if %errorlevel%==0 (echo   ngrok.exe killed) else (echo   ngrok.exe not running)

for %%P in (8100 18001 18002 18003) do (
    set "killed_%%P=0"
    for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":%%P " ^| findstr "LISTENING"') do (
        taskkill /f /pid %%a >nul 2>&1
        if !errorlevel!==0 (
            echo   port %%P  pid %%a  killed
            set "killed_%%P=1"
        )
    )
    if "!killed_%%P!"=="0" echo   port %%P  nothing listening
)

echo.
echo Done.
timeout /t 3 /nobreak >nul
endlocal
