@echo off
title FlixBox Local Server
echo ====================================================
echo Starting FlixBox Movie Streaming Web App...
echo ====================================================
cd /d "%~dp0frontend"
start http://localhost:5000
python -m http.server 5000
pause
