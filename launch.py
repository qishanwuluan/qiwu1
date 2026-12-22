import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from app import HOST,PORT,ROOT,identity,ASSETS
import subprocess,time,webbrowser

def launch(open_page=True):
    url=f'http://{HOST}:{PORT}/'
    if not identity(PORT):
        missing=[str(p) for k,p in ASSETS.items() if not k.startswith('/gif/') and not p.is_file()]
        if missing:raise RuntimeError('找不到界面资源，请保留原项目目录。\n'+missing[0])
        server=subprocess.Popen([sys.executable,'-B','-X','utf8',str(ROOT/'app.py'),'--no-browser'],cwd=ROOT,
            stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,
            creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        for _ in range(50):
            if identity(PORT):break
            if server.poll() is not None:raise RuntimeError('请先在旧版设置中关闭本地服务，再启动《失乐园后》1.0。各版本共用本机端口 18857。')
            time.sleep(.14)
        else:raise RuntimeError('本地服务启动超时。请重试。')
    print('失乐园后 1.0  '+url)
    if open_page and not webbrowser.open(url):
        input('请在浏览器中打开上方地址。按回车键结束启动器。')
if __name__=='__main__':
    launch('--no-browser' not in sys.argv)
