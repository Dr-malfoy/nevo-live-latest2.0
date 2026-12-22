@echo off
title MovieBox API Local Backend (Port 7860)
echo ====================================================
echo Starting MovieBox REST API on http://localhost:7860 ...
echo ====================================================
cd /d "%~dp0backend"
set PORT=7860
python api.py
pause
