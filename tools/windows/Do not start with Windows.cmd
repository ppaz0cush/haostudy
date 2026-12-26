@echo off
rem Takes back what "Start with Windows.cmd" has done.
powershell.exe -NoProfile -Command ^
  "Remove-Item -ErrorAction Ignore ([Environment]::GetFolderPath('Startup') + '\HaoStudy.lnk')"
echo HaoStudy does not start together with Windows any more. If it is running now, it goes on until you turn off the computer.
pause
