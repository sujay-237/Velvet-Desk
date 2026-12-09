@echo off
setlocal enabledelayedexpansion

cd /d "%~dp0"

if not defined ANDROID_HOME (
    if exist "%LOCALAPPDATA%\Android\Sdk" (
        set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
        set "ANDROID_SDK_ROOT=%LOCALAPPDATA%\Android\Sdk"
    )
)

rem Ensure JDK 17+ is selected for Capacitor 7 / Android Gradle Plugin
if exist "C:\Program Files\Eclipse Adoptium\jdk-21.0.8.9-hotspot" (
    set "JAVA_HOME=C:\Program Files\Eclipse Adoptium\jdk-21.0.8.9-hotspot"
    set "PATH=!JAVA_HOME!\bin;!PATH!"
) else if exist "C:\Program Files\Android\Android Studio\jbr" (
    set "JAVA_HOME=C:\Program Files\Android\Android Studio\jbr"
    set "PATH=!JAVA_HOME!\bin;!PATH!"
)

echo [VelvetDesk Mobile] Building web bundle...
call npm run build
if errorlevel 1 (
    echo Web build failed.
    exit /b 1
)

echo [VelvetDesk Mobile] Syncing Capacitor Android project...
call npx cap sync android
if errorlevel 1 (
    echo Capacitor sync failed.
    exit /b 1
)

echo [VelvetDesk Mobile] Compiling Android Debug APK...
pushd android
call gradlew.bat assembleDebug
set "GRADLE_ERR=%ERRORLEVEL%"
popd

if not "%GRADLE_ERR%"=="0" (
    echo Gradle assembleDebug failed.
    exit /b %GRADLE_ERR%
)

if exist "android\app\build\outputs\apk\debug\app-debug.apk" (
    copy /Y "android\app\build\outputs\apk\debug\app-debug.apk" "android\app\build\outputs\apk\debug\VelvetDesk-Mobile.apk" >nul
    echo.
    echo [VelvetDesk Mobile] Build complete:
    echo   %~dp0android\app\build\outputs\apk\debug\app-debug.apk
    echo   %~dp0android\app\build\outputs\apk\debug\VelvetDesk-Mobile.apk
)
endlocal
