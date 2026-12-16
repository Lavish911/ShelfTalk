@echo off
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (
  set "PYCMD=python"
) else (
  set "PYCMD=py -3"
)
%PYCMD% serve.py
pause
