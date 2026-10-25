@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo MoneyDad LAB FREE v1.2.3 - http://127.0.0.1:8766/
if exist "%LocalAppData%\Programs\Python\Python312\python.exe" (
  "%LocalAppData%\Programs\Python\Python312\python.exe" server.py --open-browser
) else (
  py -3 server.py --open-browser
)
pause
