@echo off
cd /d "%~dp0"
start "" http://localhost:8080
where python >nul 2>nul
if %errorlevel%==0 (
  python -m http.server 8080
) else (
  py -m http.server 8080
)
