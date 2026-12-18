@echo off
setlocal
cd /d "%~dp0"
if errorlevel 1 (
    echo ERROR: Could not switch to the script directory.
    pause
    exit /b 1
)

echo Installer releases are published to GitHub Releases.
echo Vercel's 100 MB file upload limit is below the installer size.
echo.
call "%~dp0deploy-full.bat"
exit /b %errorlevel%
