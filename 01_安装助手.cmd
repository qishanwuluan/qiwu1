@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
if not exist "voice\python\python.exe" goto incomplete
if not exist "setup_helper.py" goto incomplete
"voice\python\python.exe" -I -B -X utf8 "setup_helper.py" %*
set "rc=%errorlevel%"
if not "%rc%"=="0" echo 请检查以上提示。若未出现安装助手，请将整个 ZIP 完整解压到本机短路径后重试。
goto finish
:incomplete
echo 无法找到随包运行库或安装助手。请先完整解压 ZIP，勿直接从压缩包内运行。
set "rc=1"
:finish
popd
if "%~1"=="" pause
exit /b %rc%
