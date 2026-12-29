@echo off
rem Double-click to start the tabula demo on Windows: the console emulator
rem with a demo band, tabula open to the network, then the browser on the
rem page that connects a tablet (a QR code to scan). Close this window, or
rem press a key in it, to stop it all.
setlocal
cd /d "%~dp0"
title tabula demo
set PORT=8033
if not "%TABULA_PORT%"=="" set PORT=%TABULA_PORT%
set URL=http://localhost:%PORT%/#/access/tablet

curl -fs -o NUL http://localhost:%PORT%/api/whoami >NUL 2>&1
if not errorlevel 1 (
  echo tabula already runs on port %PORT%: opening it.
  start "" "%URL%"
  exit /b 0
)

if not exist demo mkdir demo
set SCENE=
if exist demo.scn set SCENE=-scene demo.scn
start "" /b tabula-emu.exe -listen 127.0.0.1:10023 %SCENE% -library demo\library
start "" /b tabula.exe -http :%PORT% -https none -console 127.0.0.1 -access demo\access.json -sessions demo\sessions -scenes demo\scenes

rem curl comes with Windows 10 (1803) and later; without it, give tabula a few seconds
where curl >NUL 2>&1 || (timeout /t 4 /nobreak >NUL & goto up)
set /a TRIES=0
:wait
curl -fs -o NUL http://localhost:%PORT%/api/whoami >NUL 2>&1
if not errorlevel 1 goto up
set /a TRIES+=1
if %TRIES% geq 20 goto failed
timeout /t 1 /nobreak >NUL
goto wait

:up
start "" "%URL%"
echo.
echo tabula is running: %URL%
echo Scan the QR code on that page with the tablet (same Wi-Fi).
echo If Windows asks whether tabula may use the network, tick Private networks and allow it.
echo.
echo To stop: close this window, or press a key here.
pause >NUL
goto stop

:failed
echo tabula did not start: see the lines above.
pause

:stop
taskkill /im tabula.exe /f >NUL 2>&1
taskkill /im tabula-emu.exe /f >NUL 2>&1
