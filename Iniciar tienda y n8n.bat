@echo off
rem Doble clic para arrancar la tienda y n8n, cada uno en su ventana.
rem Para apagarlos, cierra las dos ventanas negras.

start "Tienda (no cerrar)" cmd /k "cd /d "%~dp0tienda-online" && .venv\Scripts\python.exe -m uvicorn app.main:app --reload"
start "n8n (no cerrar)" cmd /k "cd /d "%~dp0automatizaciones-n8n" && npm start"

echo Arrancando... en unos segundos se abrira el navegador.
timeout /t 15 /nobreak >nul
start "" http://127.0.0.1:8000
start "" http://localhost:5678
