#!/bin/sh
cd "$(dirname "$0")/server" || exit 1
[ -x .venv/bin/python ] || python3 -m venv .venv || exit 1
.venv/bin/python -m pip install -q -r requirements.txt
.venv/bin/python -m pip install -q -U yt-dlp      # YouTube 常改版，保持搜尋可用
exec .venv/bin/python app.py
