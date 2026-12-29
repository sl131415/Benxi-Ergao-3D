@echo off
cd /d E:\Benxi3D
start "Benxi3D Server" cmd /c "node server\server.mjs"
timeout /t 2 >nul
start "" "http://127.0.0.1:3880/"
start "" "http://127.0.0.1:3880/forge"
start "Benxi3D Auto-Forge" cmd /c "node pipeline\auto_forge.mjs"
