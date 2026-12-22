"""Optional, read-only discovery of the user's local game."""
from pathlib import Path
import os,re,sys

GAME='PUKEY_GODDESS_SHOT_TRICK'
FILENAME=GAME+'-Windows.utoc'
def config():
    return Path(os.environ.get('LOCALAPPDATA',Path.home()))/'NightTalk'/'1.0'/'game-path.txt'

def find_game(folder):
    if not folder:return None
    p=Path(os.path.expandvars(str(folder).strip().strip('"')))
    if not p.is_absolute():return None
    for d in (p,p/'Content/Paks',p/GAME/'Content/Paks',p/GAME/GAME/'Content/Paks'):
        file=d if d.name.lower()==FILENAME.lower() else d/FILENAME
        if file.is_file() and file.with_suffix('.ucas').is_file():return file
    return None

def libraries():
    roots=[Path(os.environ.get('ProgramFiles(x86)','C:/Program Files (x86)'))/'Steam']
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER,r'Software\Valve\Steam') as key:
            roots.insert(0,Path(winreg.QueryValueEx(key,'SteamPath')[0]))
    except (OSError,ImportError):pass
    for d in roots:
        yield d
        try:
            vdf=(d/'steamapps/libraryfolders.vdf').read_text(encoding='utf-8-sig')
            for p in re.findall(r'"path"\s+"([^"]+)"',vdf):
                yield Path(p.replace('\\\\','\\'))
        except (OSError,UnicodeError):pass
    yield Path.home()/'Desktop'
    yield Path('D:/Users')/Path.home().name/'Desktop'

def locate():
    if os.environ.get('NIGHTTALK_GAME_DIR'):return find_game(os.environ['NIGHTTALK_GAME_DIR'])
    try:
        p=find_game(config().read_text(encoding='utf-8-sig'))
        if p:return p
    except (OSError,ValueError,UnicodeError):pass
    for path in libraries():
        if not path.is_absolute() or str(path).startswith('\\\\'):continue
        p=find_game(path/'steamapps/common')
        if p:return p
    return None

def main():
    old=locate()
    print('失乐园后 1.0 · 关联本机原作\n只读取本机兼容的口型数据。跳过此步也可以聊天。')
    print('当前找到的文件',old or '无')
    raw=input('将原作游戏目录拖入此窗口后按回车。直接回车退出，输入 - 清除手动路径。\n').strip()
    if not raw:return 0
    if raw=='-':
        config().unlink(missing_ok=True)
        print('已恢复自动查找。重启本地服务后生效。')
        return 0
    found=find_game(raw)
    if not found:
        print('没有找到匹配的 .utoc 和 .ucas 文件。请检查目录，原设置不变。')
        return 1
    config().parent.mkdir(exist_ok=True,parents=True)
    config().write_text(str(found),encoding='utf8')
    print('已保存路径。请在设置中关闭本地服务并重新启动，再查看口型状态。')
    return 0

if __name__=='__main__':sys.exit(main())
