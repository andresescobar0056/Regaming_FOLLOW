@echo off
chcp 65001 >nul
title Regaming - Deteniendo
cd /d "%~dp0"
echo  Deteniendo Regaming...
docker compose down
echo  [OK] Regaming detenido. Los datos se conservan para la proxima vez.
timeout /t 4 >nul
