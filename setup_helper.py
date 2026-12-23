"""Windows offline setup. Uses only the embedded interpreter and standard library."""
import argparse
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import zlib

ROOT = Path(__file__).resolve().parent
MANIFEST = 'package-files.json'
START = '启动失乐园后.cmd'
GUIDE = '使用教程.html'
GIB = 1024 ** 3
BASIC = (
    START, 'launch.py', 'app.py', 'engine.py', 'speech.py',
    'web/index.html', 'web/app.js', 'web/catalog.json', 'web/motion.js', 'web/performance.js',
    'voice/game_path.py', 'voice/local.json', 'voice/python/python311._pth',
    *(f'voice/profiles/{name}.npz' for name in ('normal','soft','bright','coy','laugh','tease','air','sweet')),
    'art/base.png', 'art/room.png',
    'runtime/llama-server.exe', 'runtime/bge-small-zh-v1.5-f16.gguf',
    'voice/python/python.exe', 'voice/python/python311.dll', 'voice/python/python311.zip',
    'voice/worker.py', 'voice/synth.py', 'voice/models/model.int8.onnx',
    'voice/models/tokens.txt', 'voice/models/FEMME-e15.ckpt',
    'voice/models/FEMME_e12_s4248.pth',
    *(f'portraits/{n:02}.gif' for n in range(1, 57))
)


class SetupError(Exception):
    pass


def runtime_advice():
    """Return non-blocking runtime diagnostics, also usable by the launcher."""
    if os.name != 'nt':
        return []
    try:
        import ctypes
    except (ImportError, OSError):
        return ['无法检测系统运行库。请确认已安装 Microsoft Visual C++ v14 x64 运行库。']
    warnings = []
    missing = []
    for name in ('msvcp140.dll', 'vcruntime140.dll', 'vcruntime140_1.dll', 'vcomp140.dll', 'vulkan-1.dll'):
        try:
            ctypes.WinDLL(name, winmode=0x800)  # LOAD_LIBRARY_SEARCH_SYSTEM32
        except OSError:
            missing.append(name)
    if 'vulkan-1.dll' in missing:
        missing.remove('vulkan-1.dll')
        warnings.append('未检测到 Vulkan。可使用 CPU 运行，若需要 GPU 加速，请更新显卡驱动。')
    if missing:
        warnings.append('本地模型或语音可能无法启动，未能加载 ' + '、'.join(missing) +
                        '。请安装或修复微软 Visual C++ v14 x64 运行库后重试。\n'
                        '微软官方下载　https://aka.ms/vc14/vc_redist.x64.exe')
    return warnings


def regular(path, directory=False):
    try:
        info = path.lstat()
    except FileNotFoundError:
        raise SetupError(f'没有找到 {path}。请完整解压后重试。') from None
    is_link = getattr(info, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
    expected = stat.S_ISDIR if directory else stat.S_ISREG
    if is_link or not expected(info.st_mode):
        raise SetupError(f'文件类型异常或为重定向链接，请重新解压。{path}')
    return info.st_size


def read_manifest(root):
    """Only files listed by the package builder can enter the staged install."""
    manifest = root / MANIFEST
    if not manifest.exists():
        return []
    regular(manifest)
    rows = json.loads(manifest.read_text(encoding='utf-8-sig'))
    if not isinstance(rows, dict) or not isinstance(rows.get('files'), list) or not rows['files']:
        raise SetupError('文件清单为空或格式有误。')
    known = {MANIFEST.casefold()}
    entries = []
    for row in rows['files']:
        if not isinstance(row, dict):
            raise SetupError('清单缺少文件信息。')
        name, size, crc = row.get('path'), row.get('size'), row.get('crc32')
        if not isinstance(name, str) or re.search(r'[\x00-\x1f<>:"\\|?*]', name):
            raise SetupError('文件清单中存在非法路径。')
        for part in name.split('/'):
            if (not part or part.endswith(('.', ' ')) or
                    re.fullmatch(r'(?:con|aux|prn|nul|conin\$|conout\$|(?:com|lpt)[0-9¹²³])\s*',
                                 part.split('.')[0], re.I)):
                raise SetupError(f'清单路径无效。{name}')
        if name.casefold() in known:
            raise SetupError(f'清单中出现重名文件。{name}')
        known.add(name.casefold())
        if type(size) is not int or size < 0 or not isinstance(crc, str) or not re.fullmatch(r'[0-9a-fA-F]{8}', crc):
            raise SetupError(f'文件校验信息有误。{name}')
        entries.append((name, size, int(crc, 16)))
    return entries


def preflight(root):
    entries = read_manifest(root)
    listed = {name for name, _, _ in entries}
    for name in BASIC:
        if entries and name not in listed:
            raise SetupError(f'清单缺少必要组件。{name}')
        if not regular(root / name):
            raise SetupError(f'必要组件为空。{name}')
    if entries:
        checked = {root}
        for name, size, _ in entries:
            src = root / name
            parent = src.parent
            while parent not in checked:
                regular(parent, directory=True)
                checked.add(parent)
                parent = parent.parent
            if regular(src) != size:
                raise SetupError(f'文件长度与清单不符。请重新解压 {name}')
    return entries


def verify(root, entries, staging=None):
    """Check files in one pass. When copying, verify the staged bytes as well."""
    total = sum(row[1] for row in entries)
    processed = 0
    next_report = 5
    verb = '复制并核验' if staging else '核验'
    print(f'{verb} {len(entries):,} 个文件，共 {total / GIB:.2f} GiB。请保持本窗口打开。', flush=True)
    created = set()
    for name, size, crc in entries:
        src = root / name
        if staging:
            dest = staging / name
            if dest.parent not in created:
                dest.parent.mkdir(parents=True, exist_ok=True)
                created.add(dest.parent)
            with src.open('rb') as reader, dest.open('xb') as writer:
                shutil.copyfileobj(reader, writer, 2 * 1024 * 1024)
            src = dest
        checksum = 0
        with src.open('rb') as reader:
            while block := reader.read(2 * 1024 * 1024):
                checksum = zlib.crc32(block, checksum)
                processed += len(block)
                if processed * 100 >= next_report * max(total, 1) and next_report < 100:
                    print(f'{verb}  {next_report}%', flush=True)
                    next_report += 5
            if reader.tell() != size or checksum != crc:
                raise SetupError(f'校验未通过。请重新解压 {name}')
    if staging:
        shutil.copyfile(root / MANIFEST, staging / MANIFEST)
    print(f'{verb}  100%　全部通过。', flush=True)


def install(root, entries, target):
    if not entries:
        raise SetupError('缺少 package-files.json。仅支持原地便携运行，请用完整发布包安装。')
    root = root.resolve()
    dest = Path(target).expanduser()
    if not dest.is_absolute():
        raise SetupError(r'请输入带盘符的完整路径，例如 D:\NightTalk\1.0。')
    if dest.is_symlink() or (dest.exists() and getattr(dest.lstat(), 'st_file_attributes', 0)
                             & stat.FILE_ATTRIBUTE_REPARSE_POINT):
        raise SetupError('请使用真实文件夹，不要选择链接或目录联接。')
    dest = dest.resolve()
    if dest.is_relative_to(root) or root.is_relative_to(dest):
        raise SetupError('安装位置必须与解压目录分开。原地使用请选择便携模式。')
    if dest.exists() and (not dest.is_dir() or any(dest.iterdir())):
        raise SetupError(f'目标已有文件，安装已停止。请另选新文件夹。{dest}')
    if max(len(str(dest / name)) for name, _, _ in entries) >= 260:
        raise SetupError(r'安装位置过深，请改用短目录，例如 D:\Games\失乐园后。')
    dest.parent.mkdir(parents=True, exist_ok=True)
    capacity = shutil.disk_usage(dest.parent).free
    needed = sum(row[1] for row in entries) + 256 * 1024 ** 2
    if capacity < needed:
        raise SetupError(f'目标磁盘可用 {capacity/GIB:.2f} GiB，安装预留至少需要 {needed/GIB:.2f} GiB。')
    # A unique directory on the same volume permits a final rename. Only it is
    # automatically cleaned up if copying or verification fails.
    with tempfile.TemporaryDirectory(dir=dest.parent, prefix='.nt16-') as folder:
        staging = Path(folder)
        verify(root, entries, staging)
        existed = dest.exists()
        if existed:
            regular(dest, directory=True)
            dest.rmdir()  # Refuses a nonempty folder, even if changed during copy.
        try:
            staging.rename(dest)  # Windows refuses to overwrite an existing destination.
        except OSError:
            if existed:
                dest.mkdir(exist_ok=True)
            raise
    return dest


def shortcuts(target, desktop=None):
    # Environment variables keep paths containing spaces and punctuation out of
    # the PowerShell source. Windows handles redirected desktop folders here.
    env = dict(os.environ, NT_FOLDER=str(target), NT_DESKTOP=str(desktop or ''),
               NT_LAUNCH=START, NT_GUIDE=GUIDE)
    command = r"""
$ErrorActionPreference = 'Stop'
$folder = $env:NT_FOLDER
$desktop = if ($env:NT_DESKTOP) { $env:NT_DESKTOP } else { [Environment]::GetFolderPath('DesktopDirectory') }
if (-not (Test-Path -LiteralPath $desktop -PathType Container)) { throw 'No desktop' }
$shell = New-Object -ComObject WScript.Shell
function Write-NightTalkLink($label, $file) {
    $target = Join-Path $folder $file
    if (-not (Test-Path -LiteralPath $target -PathType Leaf)) { return }
    $path = Join-Path $desktop ($label + '.lnk')
    $i = 1
    while (Test-Path -LiteralPath $path) {
        if ($shell.CreateShortcut($path).TargetPath -eq $target) { return }
        $i++
        $path = Join-Path $desktop ($label + ' (' + $i + ').lnk')
    }
    $link = $shell.CreateShortcut($path)
    $link.TargetPath = $target
    $link.WorkingDirectory = $folder
    $icon = Join-Path $folder 'NightTalk.ico'
    if ($file -eq $env:NT_LAUNCH -and (Test-Path -LiteralPath $icon)) { $link.IconLocation = $icon + ',0' }
    $link.Save()
}
Write-NightTalkLink '失乐园后 1.0' $env:NT_LAUNCH
Write-NightTalkLink '失乐园后 1.0 使用教程' $env:NT_GUIDE
"""
    ps = Path(os.environ['SystemRoot']) / 'System32/WindowsPowerShell/v1.0/powershell.exe'
    subprocess.run([str(ps), '-NoProfile', '-NonInteractive', '-Command', command],
                   env=env, creationflags=subprocess.CREATE_NO_WINDOW, timeout=30, check=True,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def main(argv=None):
    parser = argparse.ArgumentParser(description='失乐园后 1.0  离线安装助手')
    actions = parser.add_mutually_exclusive_group()
    actions.add_argument('--check', action='store_true', help='仅校验，不安装或启动')
    actions.add_argument('--install', metavar='目录', help='另行安装到指定的全路径')
    actions.add_argument('--portable', action='store_true', help='直接使用解压目录')
    options = parser.add_mutually_exclusive_group()
    options.add_argument('--shortcut', action='store_true', help='在桌面创建启动和教程快捷方式')
    options.add_argument('--no-shortcut', action='store_true', help='不创建桌面快捷方式')
    parser.add_argument('--launch', action='store_true', help='完成后启动')
    args = parser.parse_args(argv)
    interactive = not (args.check or args.install is not None or args.portable)
    print('失乐园后 1.0　　离线安装助手\n')
    print('本机解压位置', ROOT, flush=True)
    for hint in runtime_advice():
        print('提示　' + hint, flush=True)
    if not any((ROOT / 'runtime' / name).is_file() for name in
               ('Qwen3-4B-Instruct-2507-Q4_K_M.gguf', 'Qwen3-1.7B-Q4_K_M.gguf')):
        print('提示　未检测到本地对话模型（轻量版）：请在软件设置中接入外部 API，'
              '或把 Qwen3 模型包解压到 runtime 目录后重启。', flush=True)
    print('正在检查界面、运行库、语音模型和 56 张动图…', flush=True)
    entries = preflight(ROOT)
    if not entries:
        print('未发现发布清单，已完成基础文件检查，无法核验每个文件的 CRC。')
    if interactive:
        size = sum(row[1] for row in entries) / GIB
        print('\n  1　便携使用　　直接使用当前文件夹，无需额外复制。请保留整个文件夹。')
        if entries:
            print(f'  2　另行安装　　复制到其他位置，目标盘另需约 {size+.25:.2f} GiB。')
        print('  3　只做检查　　不安装，不创建快捷方式。')
        print('  0　退出')
        choice = input('\n输入序号，按回车默认选择 1　').strip() or '1'
        if choice == '0':
            return 0
        if choice == '2' and entries:
            default = Path(os.environ.get('LOCALAPPDATA') or Path.home()) / 'NightTalk/Apps/1.0'
            print('\n请选择全新的文件夹。C 盘空间有限时，可填 D 盘的短路径。')
            print('默认位置', default)
            args.install = input('输入安装目录，直接回车使用默认位置　').strip().strip('"') or str(default)
        elif choice == '3':
            args.check = True
        elif choice != '1':
            raise SetupError('请选择菜单中显示的序号。')
    target = ROOT
    if args.install is not None:
        target = install(ROOT, entries, args.install)
        print('安装完成。现在可从新位置启动。')
    elif entries:
        verify(ROOT, entries)
    if args.check:
        return 0
    print('\n程序位置', target / START)
    if (target / GUIDE).is_file():
        print('本地教程', target / GUIDE)
    if args.shortcut or (interactive and not args.no_shortcut and
                         input('在桌面创建启动和教程快捷方式？[Y/n]　').strip().lower() in ('', 'y', 'yes', '是')):
        try:
            shortcuts(target)
            print('桌面快捷方式已就绪。')
        except (OSError, subprocess.SubprocessError):
            print('创建快捷方式失败。程序文件不受影响，可直接使用上面的入口。')
    if args.launch or (interactive and input('现在启动失乐园后？[Y/n]　').strip().lower() in ('', 'y', 'yes', '是')):
        os.startfile(str(target / START))
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (KeyboardInterrupt, EOFError):
        print('\n操作已取消。')
        sys.exit(2)
    except (OSError, ValueError, SetupError) as err:
        print(f'\n安装助手未完成。{err}')
        sys.exit(1)
