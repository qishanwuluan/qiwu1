@echo off
setlocal
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
if not exist "voice\python\python.exe" (
  echo 找不到内置运行环境，请先将压缩包全部解压到短路径。
  if "%~1"=="" pause
  popd
  exit /b 1
)
"voice\python\python.exe" -B -X utf8 "voice\game_path.py" 
set "rc=%errorlevel%"
if not "%rc%"=="0" (
  echo 操作失败。请运行 01_安装助手.cmd 检查环境。
  if "%~1"=="" pause
)
if "%rc%"=="0" pause
popd
exit /b %rc%
