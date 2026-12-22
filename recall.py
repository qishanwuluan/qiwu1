"""Small optional on-device encoder. No user text or vectors stored on the server."""
import http.client,json,math,secrets,socket,subprocess,threading,time
from engine import BIN

class Encoder:
    def __init__(self):
        self.process=None
        self.key=secrets.token_hex(24)
        self.lock=threading.Lock()
        self.closed=False
        self.cooldown=0

    def stop(self):
        self.closed=True
        with self.lock:
            self._kill()

    def _kill(self):
        if self.process and self.process.poll() is None:
            self.process.terminate()
            try:self.process.wait(3)
            except subprocess.TimeoutExpired:self.process.kill()
        self.process=None

    def _start(self):
        if self.process and self.process.poll() is None:return
        model=BIN/'bge-small-zh-v1.5-f16.gguf'
        if not model.is_file():raise OSError('missing encoder')
        with socket.socket() as s:
            s.bind(('127.0.0.1',0));self.port=s.getsockname()[1]
        args=[str(BIN/'llama-server.exe'),'-m',str(model),'--host','127.0.0.1','--port',str(self.port),
              '--api-key',self.key,'--no-webui','--offline','--embedding','--pooling','cls','-ngl','0',
              '-t','3','-tb','4','-np','1','-c','512','-b','512','-ub','512','--log-disable']
        self.process=subprocess.Popen(args,cwd=BIN,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,
           stderr=subprocess.DEVNULL,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        for _ in range(55):
            if self.closed or self.process.poll() is not None:break
            try:
                if self._request('/health',None).get('status')=='ok':return
            except (OSError,http.client.HTTPException,ValueError):pass
            time.sleep(.07)
        raise OSError('encoder offline')

    def _request(self,path,body):
        c=http.client.HTTPConnection('127.0.0.1',self.port,timeout=3 if body else .3)
        try:
            c.request('POST' if body else 'GET',path,json.dumps(body).encode() if body else None,
                      {'Authorization':'Bearer '+self.key,'Content-Type':'application/json'})
            r=c.getresponse()
            if r.status!=200:raise ValueError(r.status)
            return json.loads(r.read())
        finally:c.close()

    def batch(self,texts):
        if not isinstance(texts,list) or not 1<=len(texts)<=12 or any(not isinstance(t,str) or not t.strip() or len(t)>220 for t in texts):
            return []
        if self.closed or time.monotonic()<self.cooldown:return []
        with self.lock:
            if self.closed or time.monotonic()<self.cooldown:return []
            try:
                self._start()
                result=[]
                for i in range(0,len(texts),2):
                    rows=self._request('/v1/embeddings',{'input':texts[i:i+2],'model':'local'})['data']
                    for row in sorted(rows,key=lambda x:x['index']):
                        v=row['embedding']
                        size=math.sqrt(sum(t*t for t in v))
                        if size<1e-7:raise ValueError('empty')
                        result.append([round(1000*x/size) for x in v])
                return result if len(result)==len(texts) else []
            except (OSError,http.client.HTTPException,ValueError,KeyError,TypeError,IndexError,OverflowError):
                self._kill();self.cooldown=time.monotonic()+60
                return []
