@echo off
setlocal
set "TABLEOS_HUB_LAUNCHER=%~f0"
set "TABLEOS_HUB_DATA=%~dp0..\data"
set "ACTION=%~1"
if "%ACTION%"=="" set "ACTION=open"
"%~dp0node.exe" --no-warnings "%~dp0hub.cjs" %ACTION%
