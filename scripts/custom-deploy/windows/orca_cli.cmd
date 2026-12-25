@echo off
setlocal
for %%I in ("%~dp0..\..\..") do set "ORCA_SOURCE=%%~fI"
for %%I in ("%ORCA_SOURCE%\..\orca_local") do set "ORCA_LOCAL=%%~fI"
set "ORCA_USER_DATA_PATH=%ORCA_LOCAL%\profile"
set "ORCA_DEV_USER_DATA_PATH=%ORCA_LOCAL%\profile"
node "%ORCA_SOURCE%\out\cli\index.js" %*
exit /b %errorlevel%
