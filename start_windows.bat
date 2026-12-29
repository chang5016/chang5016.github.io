@echo off
chcp 65001 >nul
cd /d "%~dp0server"
where py >nul 2>nul && (set "PY=py -3") || (set "PY=python")
if not exist .venv\Scripts\python.exe %PY% -m venv .venv
if not exist .venv\Scripts\python.exe (
  echo Python 3 not found. Please install it from https://www.python.org/downloads/
  pause
  exit /b 1
)
.venv\Scripts\python -m pip install -q -r requirements.txt
.venv\Scripts\python -m pip install -q -U yt-dlp
.venv\Scripts\python app.py
pause
