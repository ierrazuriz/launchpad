@echo off
cd /d "%~dp0"
start "Launchpad server" /min python server.py
timeout /t 2 /nobreak >nul
rem --app abre sin barras; arrastra la ventana a la TV y presiona F11 para pantalla completa
start chrome --new-window --app=http://localhost:8765/index.html
