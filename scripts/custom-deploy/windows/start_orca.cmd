@echo off
setlocal
for %%I in ("%~dp0..\..\..") do set "ORCA_SOURCE=%%~fI"
for %%I in ("%ORCA_SOURCE%\..\orca_local") do set "ORCA_LOCAL=%%~fI"
if not exist "%ORCA_LOCAL%\OrcaLauncher.exe" (
    powershell.exe -NoProfile -NonInteractive -File "%~dp0build_launcher.ps1"
    if errorlevel 1 exit /b 1
)
start "" "%ORCA_LOCAL%\OrcaLauncher.exe"
exit /b %errorlevel%
