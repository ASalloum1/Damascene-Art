@echo off
REM ============================================================
REM  Damascene AI Services — one-click launcher
REM  Starts the gateway (chatbot + visual-search + scene-generation
REM  on :8000) and the ngrok tunnel on the stable domain in two
REM  side-by-side windows.
REM
REM  Internally the gateway spawns subprocesses on:
REM    18001 (chatbot), 18002 (visual-search), 18003 (scene-generation)
REM
REM  Stop everything: close both windows (or press Ctrl+C in each).
REM ============================================================

setlocal
set "AI_DIR=%~dp0"
set "NGROK_DOMAIN=fall-dipping-tug.ngrok-free.dev"
set "PUBLIC_PORT=8000"

echo.
echo === Damascene AI Services launcher ===
echo Gateway dir : %AI_DIR%
echo Public port : %PUBLIC_PORT%
echo ngrok domain: %NGROK_DOMAIN%
echo.

REM --- 1) Gateway window (chatbot + visual-search behind :8000) ---
start "Damascene AI Gateway (port %PUBLIC_PORT%)" cmd /k ^
  "cd /d "%AI_DIR%" && set PYTHONIOENCODING=utf-8 && py -3.12 serve_all.py"

REM --- 2) ngrok window (public tunnel to :%PUBLIC_PORT%) ---
REM Brief delay so the gateway has a head start binding the port.
timeout /t 3 /nobreak >nul

start "ngrok -> %NGROK_DOMAIN%" cmd /k ^
  "ngrok http --url=%NGROK_DOMAIN% %PUBLIC_PORT%"

echo Both windows launched.
echo Public URL: https://%NGROK_DOMAIN%/
echo Local URL : http://localhost:%PUBLIC_PORT%/
echo.
echo This launcher window will close in 5 seconds.
timeout /t 5 /nobreak >nul
endlocal
