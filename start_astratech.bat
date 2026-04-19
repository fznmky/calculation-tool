@echo off
title Astratech Pricing Tool Server

:: Change to the directory where this script is located
cd /d "%~dp0"

echo ========================================================
echo        ASTRATECH PRICING TOOL - STARTUP SCRIPT
echo ========================================================
echo.

:: Check if dependencies are installed
IF NOT EXIST "node_modules" (
    echo [i] First time setup: Installing required dependencies...
    cmd /c "npm install"
    echo.
)

:: Wait 1 second then open the browser (pinging localhost acts as a sleep)
start /b cmd /c "ping 127.0.0.1 -n 2 > nul && start http://localhost:3000"

echo [i] Starting the local server on http://localhost:3000
echo [i] PLEASE KEEP THIS WINDOW OPEN while using the tool!
echo [i] To shut down the tool, just close this window or press Ctrl+C.
echo.

:: Start the server (this will block the window and keep it open)
npm start

pause
