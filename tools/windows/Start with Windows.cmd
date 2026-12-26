@echo off
rem From now on, HaoStudy starts together with Windows, without a window. "Do not start with Windows.cmd" takes it back.
setlocal
for /f "tokens=2,* delims=\" %%a in ("%~dp0") do (
  set "DISTRIBUTION=%%a"
  set "FOLDER=/%%b"
)
set "FOLDER=%FOLDER:\=/%../.."
rem wslg.exe is wsl.exe without a window, and does not know "--exec". Why a login shell: HaoStudy.cmd.
powershell.exe -NoProfile -Command ^
  "$ErrorActionPreference = 'Stop';" ^
  "$file = [Environment]::GetFolderPath('Startup') + '\HaoStudy.lnk';" ^
  "$link = (New-Object -ComObject WScript.Shell).CreateShortcut($file);" ^
  "$link.TargetPath = (Get-Command wslg.exe).Source;" ^
  "$link.Arguments = '-d ' + $env:DISTRIBUTION + ' --cd \"' + $env:FOLDER + '\" -- bash -lic \"npm start\"';" ^
  "$link.Save();" ^
  "Start-Process $file"
if errorlevel 1 (
  echo That did not work. HaoStudy.cmd starts the app as before.
) else (
  echo HaoStudy starts together with Windows from now on, and is starting just now: http://localhost:5180
)
pause
