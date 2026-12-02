@echo off
setlocal
cd /d "%~dp0"
title MauriceTV - instalacion

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Falta Node.js. Instalalo desde https://nodejs.org ^(version 22 o superior^)
  echo y vuelve a abrir este archivo.
  echo.
  pause
  exit /b 1
)

echo Compilando el panel...
pushd "%~dp0..\panel"
call npm ci
if errorlevel 1 goto fail
call npm run build
if errorlevel 1 goto fail
popd

echo Creando el acceso directo MauriceTV...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$d=[Environment]::GetFolderPath('Desktop'); $s=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $d 'MauriceTV.lnk')); $s.TargetPath=(Join-Path $env:SystemRoot 'System32\wscript.exe'); $s.Arguments='\"' + (Join-Path '%~dp0' 'MauriceTV.vbs') + '\"'; $s.WorkingDirectory='%~dp0'; $s.IconLocation=(Join-Path $env:SystemRoot 'System32\shell32.dll,13'); $s.Save()"
if errorlevel 1 goto fail

echo.
echo Listo. Doble clic en "MauriceTV" del escritorio y la tele arranca.
echo Si la tele es el monitor de la derecha, abre tv.txt y pon 1920 (o 2560).
echo.
pause
exit /b 0

:fail
popd
echo.
echo Algo fallo: mira el mensaje de arriba.
echo.
pause
exit /b 1
