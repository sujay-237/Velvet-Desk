@echo off
setlocal enabledelayedexpansion

cd /d "%~dp0"

if not exist "dist\VelvetDesk-Host.exe" (
    echo VelvetDesk-Host.exe not found in dist\. Building Host first...
    call build_exe.bat
    if errorlevel 1 exit /b 1
)

echo [VelvetDesk Installer] Packaging VelvetDesk-Setup.exe...
python -m PyInstaller ^
    --noconfirm ^
    --onefile ^
    --noconsole ^
    --name VelvetDesk-Setup ^
    --icon velvetdesk.ico ^
    --add-data "dist\VelvetDesk-Host.exe;payload" ^
    --add-data "dist\config.json;payload" ^
    --add-data "velvetdesk.ico;." ^
    --hidden-import win32com.client ^
    --hidden-import pythoncom ^
    installer.py

if errorlevel 1 (
    echo Failed to build VelvetDesk-Setup.exe.
    exit /b 1
)

echo.
echo [VelvetDesk Installer] Build complete: %~dp0dist\VelvetDesk-Setup.exe
endlocal
