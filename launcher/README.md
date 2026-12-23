# 独立窗口版启动器（`失乐园后.exe`）源码

`失乐园后.exe` 是一个 C# WinForms 小程序，用系统自带的 **WebView2** 把 `http://127.0.0.1:18857/` 以独立桌面窗口显示，代替“启动服务并打开浏览器”。

## 文件

- `AppWindow.cs`：全部逻辑（启动/探测内置 python 本地服务、WebView2 窗口、权限与全屏处理、关闭窗口时请求 `/api/exit` 停服）。
- `app.manifest`：DPI 感知、长路径与 `asInvoker` 权限清单。
- `AssemblyInfo.cs`：程序集信息。

## 行为

- 默认以独立窗口运行；传 `--browser` 则回退到“打开默认浏览器”。
- 若本地服务未运行，会用 `voice\python\python.exe -B -X utf8 launch.py --no-browser` 启动它并等待 `/id` 就绪。
- WebView2 用户数据目录：`%LOCALAPPDATA%\NightTalk\AppWindow\WebView2`。
- 关闭窗口时向 `POST /api/exit` 发送带 `X-Session` 的请求，让本地服务正常退出并释放模型内存；若 6 秒内未退出，再结束占用 18857 端口的 python 进程。
- 若系统缺少 WebView2 运行时导致初始化失败，会自动改用默认浏览器打开并弹窗提示，此时不会停掉本地服务。
- 窗口标题随本地对话模型自动切换：程序目录 `runtime\` 下存在任一 Qwen3 对话模型（`Qwen3-4B-Instruct-2507-Q4_K_M.gguf` 或 `Qwen3-1.7B-Q4_K_M.gguf`）时标题为「失乐园后 1.0」；两个都不存在（轻量版或未补装模型）时标题为「失乐园后 1.0 轻量版」。

## 编译

需要 .NET Framework 4.x 自带的 `csc.exe`（64 位）和 NuGet 包 `Microsoft.Web.WebView2` 1.0.4402.50 中的：

`Microsoft.Web.WebView2.Core.dll`、`Microsoft.Web.WebView2.WinForms.dll`、`WebView2Loader.dll`（后两个 DLL 需随 exe 一起放到程序目录）。

```bat
csc.exe /nologo /codepage:65001 /target:winexe /platform:x64 /optimize+ ^
  /win32icon:NightTalk.ico /win32manifest:app.manifest ^
  /out:失乐园后.exe AppWindow.cs AssemblyInfo.cs ^
  /r:Microsoft.Web.WebView2.Core.dll /r:Microsoft.Web.WebView2.WinForms.dll ^
  /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Core.dll
```