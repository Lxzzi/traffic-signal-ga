@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================================
echo  Traffic Signal Timing - Three Algorithms Comparison
echo ============================================================
echo.
python main.py
echo.
echo ============================================================
pause
