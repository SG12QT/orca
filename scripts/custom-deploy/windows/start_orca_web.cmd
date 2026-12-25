@echo off
setlocal
for %%I in ("%~dp0..\..\..") do set "ORCA_SOURCE=%%~fI"
for %%I in ("%ORCA_SOURCE%\..\orca_local") do set "ORCA_LOCAL=%%~fI"
set "ORCA_DEV_USER_DATA_PATH=%ORCA_LOCAL%\web-profile"
set "ORCA_USER_DATA_PATH=%ORCA_LOCAL%\web-profile"
set "ORCA_BACKGROUND_LAUNCH=1"
set "ELECTRON_OVERRIDE_DIST_PATH=%ORCA_LOCAL%\electron"
set "ELECTRON_RUN_AS_NODE="
cd /d "%ORCA_SOURCE%" || exit /b 1
start "Orca Web" /WAIT "%ORCA_LOCAL%\electron\electron.exe" "." --serve --serve-bind 127.0.0.1 --serve-port 6768 --serve-refuse-public --serve-no-pairing
