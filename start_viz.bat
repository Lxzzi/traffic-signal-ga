@echo off
chcp 65001 >nul
title 智能交通信号配时 - 可视化实验室
cd /d "%~dp0"
echo.
echo   ============================================================
echo     智能交通信号配时 · 可视化实验室
echo     数据实时来自本目录下的 Python 算法文件
echo   ============================================================
echo.
echo   正在启动服务，请稍候...
echo   启动后浏览器将自动打开 http://127.0.0.1:8016
echo   关闭窗口或按 Ctrl+C 即可停止服务
echo.

python web/server.py --port 8016 --open
pause
