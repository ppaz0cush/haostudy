@echo off
rem Starts HaoStudy inside of WSL and opens it in the browser. Closing this window stops it.
rem The distribution and the folder come from the address of this file, such as \\wsl.localhost\Ubuntu\home\me\haostudy\...
setlocal
title HaoStudy
for /f "tokens=2,* delims=\" %%a in ("%~dp0") do (
  set "DISTRIBUTION=%%a"
  set "FOLDER=/%%b"
)
set "FOLDER=%FOLDER:\=/%../.."
rem Only a login shell finds a Node that was installed with nvm. The distribution must not be in quotation marks.
wsl.exe -d %DISTRIBUTION% --cd "%FOLDER%" --exec bash -lic "npm start -- --open %*"
if errorlevel 1 pause
