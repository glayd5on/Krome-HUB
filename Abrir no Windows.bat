@echo off
chcp 65001 >nul
title Hub do Editor
cd /d "%~dp0"

rem Usa o Node.js incluido na pasta; sem ele, o que estiver instalado.
set "NODE=bin\win-x64\node.exe"
if not exist "%NODE%" (
  where node >nul 2>nul
  if errorlevel 1 (
    echo.
    echo   [ERRO] Node.js nao encontrado. Instale a versao 22 ou mais nova em https://nodejs.org
    echo.
    pause
    exit /b 1
  )
  set "NODE=node"
)

if not exist node_modules (
  echo.
  echo   [ERRO] A pasta esta incompleta: falta node_modules. Extraia o .zip inteiro de novo.
  echo.
  pause
  exit /b 1
)

rem O servidor abre o navegador sozinho assim que estiver pronto.
"%NODE%" server.js --open
pause
