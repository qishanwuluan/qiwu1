"""失乐园后 1.0. Run python app.py from Windows."""
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from engine import Engine,ModelError,MODELS,ROOT,available_models
from recall import Encoder
from speech import Speech
from provider import Provider,ProviderError
from api_chat import api_answer
import argparse,contextlib,http.client,json,secrets,threading,time,webbrowser,os

HOST='127.0.0.1'
PORT=18857
WEB=ROOT/'web'
ASSETS={'/art/'+n:ROOT/'art'/n for n in ('room.png','base.png','desk.png','trim.jpg','wall.jpg','pink.jpg')}
ASSETS['/stream.js']=WEB/'stream.js'
ASSETS['/call.js']=WEB/'call.js'
ASSETS['/art/title.png']=ROOT/'art'/'title.png'
ASSETS['/floating.js']=WEB/'floating.js'
ASSETS['/stage.css']=WEB/'stage.css'
ASSETS['/models.js']=WEB/'models.js'
ASSETS['/models.css']=WEB/'models.css'
ASSETS['/warmth.js']=WEB/'warmth.js'
ASSETS['/performance.js']=WEB/'performance.js'
for name in ('rhythm.js','rhythm.css','diary.js','diary.css'):
    ASSETS['/'+name]=WEB/name
for name in ('style.css','panels.css','app.js','reactions.js','catalog.json','mark.svg','mind.js','book.js','book.css'):
    ASSETS['/'+name]=WEB/name
for i in range(1,57):
    name=f'{i:02}.gif'
    ASSETS['/gif/'+name]=ROOT/'portraits'/name
for name in ('life.js','salon.js','recall.js','salon.css','voice.js','voice.css','capture.js','tracks.json','sound.js','lines.json','motion.js'):
    ASSETS['/'+name]=WEB/name
music=Path(os.environ.get('LOCALAPPDATA',str(ROOT)))/'NightTalk'/'V12'/'DLC'
TRACKS={'/music/%02d.mp3'%i:music/('%02d.mp3'%i) for i in range(1,23)}

def identity(port):
    conn=http.client.HTTPConnection(HOST,port,timeout=1)
    try:
        conn.request('GET','/id')
        return conn.getresponse().read(128)==b'AfterParadise-local-1.0'
    except (OSError,http.client.HTTPException):return False
    finally:conn.close()

class LocalServer(ThreadingHTTPServer):
    daemon_threads=True
    allow_reuse_address=False
    def __init__(self,port):
        super().__init__((HOST,port),Page)
        self.url='http://'+HOST+':'+str(self.server_port)
        self.token=secrets.token_urlsafe(32)
        self.engine=Engine()
        self.provider=Provider()
        self.encoder=Encoder()
        self.speech=Speech()
        self.last=time.monotonic()
        self.stop_requested=False
        self.timeout=1
        self.html=(WEB/'index.html').read_text(encoding='utf-8').replace('%%TOKEN%%',self.token).replace('%%FILTER%%',(WEB/'filter.svg').read_text(encoding='utf-8')).encode()
    def loop(self):
        try:
            while not self.stop_requested:
                self.handle_request()
                if time.monotonic()-self.last>300 and not self.engine.lock.locked():break
        finally:
            self.engine.stopping=True
            self.provider.close()
            self.speech.close()
            self.engine.cancel(self.engine.next_id)
            self.engine.stop_model()
            self.encoder.stop()
            self.server_close()
    def handle_error(self,request,client_address):
        if not isinstance(sys.exc_info()[1],(OSError,ConnectionError)):super().handle_error(request,client_address)

class Page(BaseHTTPRequestHandler):
    protocol_version='HTTP/1.0'
    def log_message(self,*args):pass
    def setup(self):
        self.request.settimeout(30)
        super().setup()
    def valid(self,write=False):
        s=self.server
        if self.headers.get('Host')!=s.url[7:]:return False
        if not write and self.path=='/' and self.headers.get('Sec-Fetch-Mode')=='navigate' and self.headers.get('Sec-Fetch-Dest')=='document':
            return True
        if self.headers.get('Origin',s.url)!=s.url:return False
        if self.headers.get('Sec-Fetch-Site')=='cross-site':return False
        if write and (self.headers.get('X-Session')!=s.token or self.headers.get_content_type()!='application/json'):return False
        return True
    def headers_out(self,status,type_,size=None,cache=False,voice=None):
        self.send_response(status)
        self.send_header('Content-Type',type_)
        if voice in ('CPU','GPU FP32','GPU FP16'):self.send_header('X-Voice-Device',voice)
        self.send_header('Cache-Control','private, max-age=3600' if cache else 'no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
        if size is not None:self.send_header('Content-Length',str(size))
        self.end_headers()
    def send(self,data,type_='application/json; charset=utf-8',status=200,cache=False,voice=None):
        if not isinstance(data,bytes):data=json.dumps(data,ensure_ascii=False).encode()
        self.headers_out(status,type_,len(data),cache,voice)
        self.wfile.write(data)
    def do_GET(self):
        if not self.valid():return self.send({},status=403)
        path=urlsplit(self.path).path
        s=self.server
        if path=='/id':return self.send(b'AfterParadise-local-1.0','text/plain')
        if path=='/favicon.ico':path='/mark.svg'
        if path=='/':
            s.last=time.monotonic()
            return self.send(s.html,'text/html; charset=utf-8')
        if path=='/api/status':
            s.last=time.monotonic()
            en=s.engine
            return self.send(dict(state=en.state,model=en.model,device=en.device,
                 gifs=sum(p.exists() for k,p in ASSETS.items() if k.startswith('/gif/')),
                 local=available_models()))
        if path in TRACKS:
            track=TRACKS[path]
            if not track.is_file():return self.send({},status=404)
            return self.send(track.read_bytes(),'audio/mpeg')
        asset=ASSETS.get(path)
        if not asset or not asset.is_file():return self.send({},status=404)
        kind={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json',
              '.gif':'image/gif','.png':'image/png','.jpg':'image/jpeg'}[asset.suffix]
        return self.send(asset.read_bytes(),kind,cache=path.startswith(('/gif/','/art/')))
    def do_POST(self):
        if not self.valid(True):return self.send({},status=403)
        try:
            length=int(self.headers.get('Content-Length','0'))
            if not 0<length<=(1120000 if self.path=='/api/listen' else 98304):raise ValueError()
            body=json.loads(self.rfile.read(length))
            if not isinstance(body,dict):raise ValueError()
        except (ValueError,UnicodeError):return self.send({},status=400)
        s=self.server;s.last=time.monotonic(); en=s.engine
        if self.path.startswith('/api/provider/'):
            service=s.provider
            action=self.path.removeprefix('/api/provider/')
            try:
                if action=='info':result=service.public()
                elif action=='save':result=service.configure(body)
                elif action=='forget':
                    if service.public()['revision']!=body.get('revision'):
                        raise ProviderError('接口设置已变更，请刷新后重试。')
                    result=service.forget()
                elif action=='list':result=service.models(body)
                elif action=='test':result=service.test(body)
                else:return self.send({},status=404)
            except ProviderError as exc:
                return self.send({'error':str(exc)},status=400)
            return self.send(result)
        model=body.get('model','4b')
        rid=body.get('id','')
        remote=self.path=='/api/chat' and model=='api'
        if not isinstance(model,str) or (not remote and model not in MODELS) or not isinstance(rid,str) or len(rid)>80:
            return self.send({},status=400)
        if self.path=='/api/warm':
            threading.Thread(target=en.warm,args=[model,body.get('language')=='ja'],daemon=True).start()
            return self.send({'ok':True})
        if self.path in ('/api/listen','/api/speak','/api/warmvoice','/api/warmmic','/api/silence','/api/cels'):
            return s.speech.serve(self,self.path[5:],body)
        if self.path=='/api/embed':
            return self.send({'vectors':s.encoder.batch(body.get('texts'))})
        if self.path=='/api/cancel':
            en.cancel(rid)
            s.provider.cancel(rid)
            return self.send({'ok':True})
        if self.path=='/api/exit':
            self.send({'ok':True});s.stop_requested=True
            return
        if self.path!='/api/chat' or not rid:return self.send({},status=400)
        self.headers_out(200,'application/x-ndjson; charset=utf-8')
        def emit(item):
            self.wfile.write((json.dumps(item,ensure_ascii=False)+'\n').encode());self.wfile.flush()
        try:
            reply=api_answer(s.provider,body) if remote else en.answer(model,body.get('messages'),rid,body.get('cue'),body.get('memory'),body.get('scene'))
            with contextlib.closing(reply) as stream:
                for item in stream:emit(item)
        except (ModelError,ProviderError) as e:emit({'error':str(e)})
        except OSError:
            if remote:s.provider.cancel(rid)
            else:en.cancel(rid)
        finally:s.last=time.monotonic()

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--port',type=int,default=PORT)
    parser.add_argument('--no-browser',action='store_true')
    args=parser.parse_args()
    if identity(args.port):
        if not args.no_browser:webbrowser.open(f'http://{HOST}:{args.port}/')
        return
    server=LocalServer(args.port)
    if not args.no_browser:webbrowser.open(server.url+'/')
    try:server.loop()
    except KeyboardInterrupt:pass
if __name__=='__main__':main()
