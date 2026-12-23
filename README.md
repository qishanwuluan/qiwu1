# 失乐园后 1.0

**《酒鬼女神的酒诡》非官方二次创作 · Windows 本地 AI 对话项目**

> **含轻微剧透**　故事设想从「失乐园」结局之后开始，本页不复述结局。项目由个人出于兴趣制作，与原作开发方、发行方及配音演员无隶属或合作关系。对话采用 AI 生成与预设文本，日语语音由 AI 合成，日常故事是同人创作。

今晚离开万魔殿之前，你在杯垫上盖了一枚章。过了几天，你推门说了句「我回来了」。梵·醺儿也许会把那张杯垫推回你面前。

《失乐园后》是一款可以在 Windows 本机运行的 AI 对话应用。做这个项目，是想让每次重逢都能接上前一晚的话。

## 在万魔殿过一个普通的晚上

**想聊几句，就坐到吧台前。** 在「沉浸酒吧」里，可以用中文打字，听梵用日语回答。文字随声音浮现在她头侧，桌边保留中文字幕。换到「虚拟桌面」，可以一边看她的表情，一边翻前面的消息。两种视图共用同一段对话。

**说到一半，也可以插话。** 按 `F8` 开始连续通话，停顿后会自动发送转写好的文字。梵说话时，你可以开口打断她。梵会根据话题和情绪切换表情与动作。短动作结束后，口型会重新跟上声音。

**不想说话，就翻转沙漏。** 可以选 5、15 或 25 分钟，让她陪你坐一会儿。说声「晚安」，等她回完这一句，酒吧的灯会暗下来，主动问候也会停下。你还可以设定每天的安静时段。

## 她会记住什么

| 你告诉她的事 | 可以在「记忆簿」里查看的变化 |
| --- | --- |
| 「我最喜欢桂花乌龙。」 | 把这杯茶记作长期偏好。 |
| 「今天想换杯拿铁。」 | 留下今天的选择，保留原来的偏好。 |
| 「面试改到下周三了。」 | 如果之前记过这场面试，更新约定的日期。 |

记忆可能有误。你可以查看来源、修改条目、让她忘掉某件事，也可以暂停长期记忆。开启私人日记后，梵会把部分相处片段写进「小酒本」。记忆簿保留可核对的事项，小酒本则用她的口吻写下那一晚。

## 本地运行与隐私

- **本机模式**　完整版自带 Qwen3 4B，也提供 1.7B 轻量选项，文字对话、语音识别和日语合成都可以在本机完成；语音起播时间随硬件、句长和播放方式变化。轻量版（见下方下载）不附带对话大模型，语音识别、日语合成与记忆检索仍在本机运行，文字对话需接入外部 API 或补装 Qwen3 模型包。
- **轻量模式自动识别**　启动时若 `runtime\` 中没有 Qwen3 对话模型，界面左下角显示「未配置对话模型 · 点击设置」，设置面板隐藏本机模型选项并引导接入外部 API（`/api/status` 的 `local` 字段为空数组），独立窗口标题显示「失乐园后 1.0 轻量版」；放入模型包后重启即恢复本地模型。
- **聊天与记忆**　保存在当前浏览器的本机站点数据中（独立窗口保存在 `%LOCALAPPDATA%\NightTalk\AppWindow\WebView2`，与浏览器里的旧存档互不相通；旧存档可用 `失乐园后.exe --browser` 或 `启动失乐园后.cmd` 继续访问）。开始新对话会保留长期记忆，清空记忆簿需单独操作。
- **可选的外部模型**　支持兼容 OpenAI Chat Completions 的接口。启用后，角色设定、当前输入（含语音转写）和选定的上下文会发送到所选服务。共享相关记忆、允许日记和主动聊天调用接口均需另行开启。

## 源码与下载

- **轻量版（不含本地对话模型，可选）**　见 [Release v1.0-lite](https://github.com/qishanwuluan/qiwu1/releases/tag/v1.0-lite)。与完整版功能相同，只去掉了 Qwen3 4B / 1.7B 对话模型（约 3.44 GB）：语音识别、日语合成、记忆检索仍在本地运行，文字对话接入 OpenAI 兼容 API（Ollama、LM Studio 或云端服务等）。把 `AfterParadise-1.0-Lite-Setup.exe` 与 `AfterParadise-1.0-Lite-Setup-1.bin` ～ `AfterParadise-1.0-Lite-Setup-5.bin`（共 6 个文件，约 2.25 GB）下载到同一文件夹后双击安装，默认装到 `%LOCALAPPDATA%\Programs\失乐园后 1.0 轻量版`（安装后约 3.12 GB）；与完整版目录、开始菜单项各自独立，但共用本机 18857 端口，请不要同时运行。之后想离线用本地对话，可下载同页的 Qwen3 模型包（`AfterParadise-1.0-Models-Qwen3.zip.001` ～ `.007`，7 个分卷约 3.36 GB），用 7-Zip 打开 `.001` 解压出 `Qwen3-4B-Instruct-2507-Q4_K_M.gguf` 与 `Qwen3-1.7B-Q4_K_M.gguf` 放进轻量版安装目录的 `runtime\` 后重启即可，无需重装、存档保留；删掉这两个模型文件再重启即回到轻量模式。各文件 SHA-256 见 Release 页面（另附 `AfterParadise-1.0-Lite-Setup-SHA256SUMS.txt` 与 `AfterParadise-1.0-Models-Qwen3-SHA256SUMS.txt`）。
- **独立安装包（完整版，推荐）**　见 [Release v1.0-installer](https://github.com/qishanwuluan/qiwu1/releases/tag/v1.0-installer)。本包为完整版，已自带 Qwen3 4B / 1.7B 两个本地对话模型，离线可用；把 `AfterParadise-1.0-Setup.exe` 与全部 `AfterParadise-1.0-Setup-1.bin` ～ `AfterParadise-1.0-Setup-11.bin`（共 12 个文件，约 5.61 GB）下载到同一文件夹，双击 `AfterParadise-1.0-Setup.exe` 按中文向导安装即可：默认装到 `%LOCALAPPDATA%\Programs\失乐园后 1.0`，无需管理员权限，可自选目录，自动创建开始菜单项、桌面快捷方式（可选）和卸载程序；安装完成后双击桌面或开始菜单里的「失乐园后 1.0」（`失乐园后.exe`）即可启动——以**独立桌面窗口**运行，不再打开浏览器，也没有命令行窗口；关闭窗口时本地服务会自动停止并释放模型内存。独立窗口基于系统自带的 WebView2 运行时，若系统缺少或初始化失败会自动回退到默认浏览器并弹窗提示，也可以运行 `失乐园后.exe --browser` 强制使用浏览器。安装前需接受二创 / 非商业声明，各文件 SHA-256 见 Release 页面（另附 `AfterParadise-1.0-Setup-SHA256SUMS.txt`）。2026-12-23 重编版更新了本地对话模型检测（缺少模型时自动切换为轻量模式），`Setup.exe`、`-10.bin`、`-11.bin` 三个附件有变化，其余分卷不变。
- **完整整合包（压缩包分卷版）**　见 [Release v1.0](https://github.com/qishanwuluan/qiwu1/releases/tag/v1.0)，是早期的手动解压版本（不含独立窗口启动器与轻量版适配）。安装包 `失乐园后-1.0.zip` 共 5,200,318,855 字节，拆成 9 个分卷放到 Release：`AfterParadise-1.0.zip.001` ～ `AfterParadise-1.0.zip.009`（前 8 个各 600,000,000 字节，第 9 个 400,318,855 字节；GitHub 附件名不支持中文，所以分卷用英文名，合出来的文件仍是 `失乐园后-1.0.zip`）。把 9 个文件下载到同一文件夹后，用 7-Zip 打开 `AfterParadise-1.0.zip.001` 解压即可；也可以执行下面的命令合并成一个 zip 再解压：

  ```bat
  copy /b AfterParadise-1.0.zip.001+AfterParadise-1.0.zip.002+AfterParadise-1.0.zip.003+AfterParadise-1.0.zip.004+AfterParadise-1.0.zip.005+AfterParadise-1.0.zip.006+AfterParadise-1.0.zip.007+AfterParadise-1.0.zip.008+AfterParadise-1.0.zip.009 失乐园后-1.0.zip
  ```

  各分卷及合并后完整包的 SHA-256 见 Release 页面（另附 `AfterParadise-1.0.zip.sha256.txt`）。解压后双击 `01_安装助手.cmd`，选择「便携运行」或「独立安装」，以后双击 `启动失乐园后.cmd` 即可；图文步骤见包内 `使用教程.html`。
- **源码**　仓库根目录就是 1.0 的源码与配套资源：`app.py`、`engine.py`、`provider.py`、`speech.py`、`web/`、`voice/`、`tests/`、`art/`、`portraits/` 等；独立窗口版启动器（`失乐园后.exe`）的 C# 源码在 [`launcher/`](launcher/README.md)。轻量版与完整版共用同一份源码，是否带本地对话模型只取决于程序目录 `runtime\` 里有没有两个 Qwen3 `.gguf` 文件。为控制仓库体积，`runtime/`（Qwen3 4B / 1.7B / bge 模型与 llama.cpp 运行库）、`voice/python/`（内置 Python）、`voice/models/`、`voice/vendor/` 没有放进仓库，直接从 Release 的完整包中获取即可；把仓库文件覆盖进完整包目录即可运行与调试源码。
- **验证记录**　见 [`失乐园后-1.0-验证记录.md`](失乐园后-1.0-验证记录.md)。

## 关于本仓库

本仓库与 Release 中的内容仅供个人非商业学习与技术研究，请支持正版原作。页面与文档由 AI 辅助撰写。

原作 [《酒鬼女神的酒诡》](https://store.steampowered.com/app/4150720/?l=schinese) 由 Alliance Arts 和 WHO YOU 开发，Alliance Arts 发行。原作角色、美术、录音、音乐及商标等权利归各自权利人所有。相关创作规范见 [Alliance Arts 直播与二次创作指南](https://alliance-arts.co.jp/zh-CN/news-detail/2795/)。

感谢 Fan Soule、N.E.K.O. 和万魔殿桌宠带来的设计启发。语音实验使用 GPT-SoVITS 与 Star_AIVoice / FEMME model。FEMME 模型及其输出限非商业研究用途。
