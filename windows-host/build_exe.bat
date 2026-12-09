@echo off
setlocal enabledelayedexpansion

cd /d "%~dp0"

taskkill /F /IM VelvetDesk-Host.exe >nul 2>&1

echo [VelvetDesk Host] Installing Python dependencies...
python -m pip install -r requirements.txt
if errorlevel 1 (
    echo Failed to install dependencies.
    exit /b 1
)

echo [VelvetDesk Host] Generating VelvetDesk crest icon...
python make_icon.py
if errorlevel 1 (
    echo Failed to generate icon.
    exit /b 1
)

echo [VelvetDesk Host] Building standalone VelvetDesk-Host.exe...
python -m PyInstaller ^
    --noconfirm ^
    --onefile ^
    --noconsole ^
    --name VelvetDesk-Host ^
    --icon velvetdesk.ico ^
    --hidden-import uvicorn.logging ^
    --hidden-import uvicorn.loops ^
    --hidden-import uvicorn.loops.auto ^
    --hidden-import uvicorn.protocols ^
    --hidden-import uvicorn.protocols.http ^
    --hidden-import uvicorn.protocols.http.auto ^
    --hidden-import uvicorn.protocols.websockets ^
    --hidden-import uvicorn.protocols.websockets.auto ^
    --hidden-import uvicorn.lifespan ^
    --hidden-import uvicorn.lifespan.on ^
    --hidden-import pystray._win32 ^
    --hidden-import win32timezone ^
    --hidden-import comtypes.stream ^
    main.py

if errorlevel 1 (
    echo PyInstaller build failed.
    exit /b 1
)

if exist config.json (
    copy /Y config.json dist\config.json >nul
)

echo.
echo [VelvetDesk Host] Build complete: %~dp0dist\VelvetDesk-Host.exe
endlocal
