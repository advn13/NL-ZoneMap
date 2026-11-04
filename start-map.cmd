@echo off
cd /d "%~dp0"
echo Dovida map: http://localhost:8000/
echo Iframe example: http://localhost:8000/embed.html
echo Leave this window open. Press Ctrl+C to stop.
python -m http.server 8000 --bind 127.0.0.1 --directory public
