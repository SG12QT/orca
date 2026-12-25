@echo off
setlocal
for %%I in ("%~dp0..\..\..") do set "ORCA_SOURCE=%%~fI"
for %%I in ("%ORCA_SOURCE%\..\orca_local") do set "ORCA_LOCAL=%%~fI"
set "PNPM_HOME=%ORCA_LOCAL%\tooling\node_modules\@pnpm\exe.win32-x64"
set "PATH=%PNPM_HOME%;%PATH%"
set "ELECTRON_OVERRIDE_DIST_PATH=%ORCA_LOCAL%\electron"
set "PNPM_CONFIG_STORE_DIR=%ORCA_LOCAL%\store"
set "ORCA_CLI_BUILD_COMPILER=tsrs"
set "ORCA_BACKGROUND_LAUNCH=1"
set "CI=true"
set "HUSKY=0"
pushd "%ORCA_SOURCE%" || exit /b 1
if not exist "%PNPM_HOME%\pnpm.exe" goto failed
if not exist node_modules\electron\path.txt goto failed
node config/scripts/native-build/node-addons/ensure-native-runtime.mjs --check-only || goto failed
if /i "%~1"=="--check" goto done
"%PNPM_HOME%\pnpm.exe" run build:cli || goto failed
"%PNPM_HOME%\pnpm.exe" run build:electron-vite || goto failed
"%PNPM_HOME%\pnpm.exe" run build:web-from-renderer || goto failed
:done
popd
exit /b 0
:failed
echo Check local prerequisites and build output. See README.md.
popd
exit /b 1
