@echo off
REM Visar ljudbanan.se lokalt via en enkel webbserver (behövs för OpenStreetMap-kartan)
cd /d "%~dp0"
start "ljudbanan testserver - stang fonstret for att avsluta" /min py -m http.server 8765 -d public
timeout /t 2 /nobreak >nul
start "" "http://localhost:8765/"
