@echo off
chcp 65001 >nul
title ESP32 WiFi / IP
cd /d "%~dp0"
if not exist tools\esp32_config.py (
  echo Please extract the whole zip first.
  pause
  exit /b 1
)
where py >nul 2>nul && (set "PY=py -3") || (set "PY=python")
if not exist server\.venv\Scripts\python.exe %PY% -m venv server\.venv
if not exist server\.venv\Scripts\python.exe (
  echo Python 3 not found. Please install it from https://www.python.org/downloads/
  pause
  exit /b 1
)
server\.venv\Scripts\python -c "import serial" 2>nul || server\.venv\Scripts\python -m pip install -q -r tools\requirements.txt
server\.venv\Scripts\python -X utf8 tools\esp32_config.py
pause
