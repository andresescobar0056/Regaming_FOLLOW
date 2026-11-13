@echo off
chcp 65001 >nul
title Regaming - Iniciando
cd /d "%~dp0"

echo.
echo  ==============================
echo     re:gaming  -  Iniciando
echo  ==============================
echo.

where docker >nul 2>nul
if errorlevel 1 (
    echo  [X] Docker no esta instalado.
    echo      Descargalo de https://www.docker.com/products/docker-desktop/
    pause
    exit /b 1
)

docker info >nul 2>nul
if not errorlevel 1 goto docker_ok

echo  Encendiendo Docker Desktop...
if exist "%ProgramFiles%\Docker\Docker\Docker Desktop.exe" start "" "%ProgramFiles%\Docker\Docker\Docker Desktop.exe"
set /a tries=0
:wait_docker
timeout /t 3 /nobreak >nul
docker info >nul 2>nul
if not errorlevel 1 goto docker_ok
set /a tries+=1
if %tries% lss 60 goto wait_docker
echo  [X] Docker no respondio. Abre Docker Desktop manualmente y vuelve a ejecutar este archivo.
pause
exit /b 1

:docker_ok
echo  Construyendo y levantando Regaming (la primera vez tarda unos minutos)...
docker compose up -d --build
if errorlevel 1 (
    echo  [X] Hubo un error al levantar los contenedores.
    pause
    exit /b 1
)

echo  Esperando a que la pagina responda...
set /a tries=0
:wait_app
timeout /t 2 /nobreak >nul
curl -s -o nul http://localhost:3000/ && goto app_ok
set /a tries+=1
if %tries% lss 60 goto wait_app
echo  [!] La app tarda en responder. Revisa con: docker compose logs app
pause
exit /b 1

:app_ok
echo.
echo  [OK] Regaming esta corriendo en http://localhost:3000
start "" http://localhost:3000
echo.
echo  Para apagarlo, ejecuta detener.bat
timeout /t 5 >nul
