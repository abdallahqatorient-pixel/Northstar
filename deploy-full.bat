@echo off
setlocal
cd /d "%~dp0"
if errorlevel 1 (
    echo ERROR: Could not switch to the script directory.
    pause
    exit /b 1
)

echo ========================================
echo Full Deployment Pipeline
echo ========================================
echo.

REM Ask for version bump
set /p NEW_VERSION="Enter new version (e.g., 0.3.0): "

set "GH_EXE=gh"
where gh >nul 2>nul
if errorlevel 1 (
    if exist "%ProgramFiles%\GitHub CLI\gh.exe" (
        set "GH_EXE=%ProgramFiles%\GitHub CLI\gh.exe"
    ) else (
        echo.
        echo ERROR: GitHub CLI is not installed.
        echo Install GitHub CLI, then authenticate with: gh auth login
        pause
        exit /b 1
    )
)

"%GH_EXE%" auth status >nul 2>nul
if errorlevel 1 (
    echo.
    echo ERROR: GitHub CLI is not authenticated. Run: gh auth login
    pause
    exit /b 1
)

REM Capture the release notes before building so they are included in the updater metadata
echo.
echo Enter the new features, fixes, and improvements for this release.
call node scripts\prompt-release-notes.cjs %NEW_VERSION%
if %errorlevel% neq 0 (
    echo Release notes are required.
    pause
    exit /b 1
)

REM Update version in package.json using Node.js
echo.
echo Step 1: Updating version in package.json...
node -e "const fs = require('fs'); const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')); pkg.version = '%NEW_VERSION%'; fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2));"

REM Build the app
echo.
echo Step 2: Building app...
call npm run build
if %errorlevel% neq 0 (
    echo Build failed!
    pause
    exit /b 1
)

REM Build installer
echo.
echo Step 3: Building installer...
call npm run package:win
if %errorlevel% neq 0 (
    echo Build failed!
    pause
    exit /b 1
)

echo.
echo Step 4: Publishing source changes when this is a Git clone...
git rev-parse --show-toplevel >nul 2>nul
if errorlevel 1 (
    echo No Git clone detected. Source changes will not be pushed; the release installer will still be published.
) else (
    git remote get-url origin >nul 2>nul
    if errorlevel 1 (
        echo ERROR: The Git repository has no origin remote configured.
        pause
        exit /b 1
    )
    git add package.json release-notes.md deploy-full.bat src\QualityDailyTasksPage.jsx electron\main.cjs electron\preload.cjs awfar-service\api\desktop-quality-daily-tasks.js awfar-service\lib\quality-daily-report.cjs tests\quality-daily-chat-review.test.cjs tests\quality-daily-report.test.cjs
    if errorlevel 1 (
        echo ERROR: Could not stage release files.
        pause
        exit /b 1
    )
    git commit -m "Bump version to %NEW_VERSION%"
    if errorlevel 1 (
        echo ERROR: Could not commit the release version.
        pause
        exit /b 1
    )
    git push
    if errorlevel 1 (
        echo ERROR: Could not push the release commit.
        pause
        exit /b 1
    )
)

echo.
echo Step 5: Publishing the GitHub release and uploading update files...
if not exist "release\Northstar-Quality-Operations-Setup-%NEW_VERSION%.exe" (
    echo ERROR: The installer was not created.
    pause
    exit /b 1
)
if not exist "release\Northstar-Quality-Operations-Setup-%NEW_VERSION%.exe.blockmap" (
    echo ERROR: The installer blockmap was not created.
    pause
    exit /b 1
)
if not exist "release\latest.yml" (
    echo ERROR: The updater metadata was not created.
    pause
    exit /b 1
)

"%GH_EXE%" release create v%NEW_VERSION% --repo abdallahqatorient-pixel/Northstar --target main --title "Bump version to %NEW_VERSION%" --notes-file "release-notes.md" "release\Northstar-Quality-Operations-Setup-%NEW_VERSION%.exe" "release\Northstar-Quality-Operations-Setup-%NEW_VERSION%.exe.blockmap" "release\latest.yml"
if errorlevel 1 (
    echo ERROR: Could not publish the release and update files.
    pause
    exit /b 1
)

echo.
echo ========================================
echo GitHub release published successfully.
echo ========================================
echo.
echo Version: %NEW_VERSION%
echo GitHub: https://github.com/abdallahqatorient-pixel/Northstar/releases
echo.
pause
