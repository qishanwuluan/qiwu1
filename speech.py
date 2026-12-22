"""Isolated speech engine. Each worker owns its model and consumes one request at a time."""
import base64,json,subprocess,threading,time
from pathlib import Path
VOICE=Path(__file__).resolve().parent/'voice'
AUDITIONS={
    'おかえり、ダーリン。今日は何を飲む？':'01_日常_AI.wav',
    '今日はもう、頑張らなくてもいいんだよ。':'02_安慰_AI.wav',
    'やった、今日は私の勝ちだね！':'03_开心_AI.wav',
}
QUICK={
    'ふふっ、今夜もふたりで。乾杯！':0,
    'あの夜、わざと私をドキドキさせたでしょ？':1,
    'おやすみ。続きは、また明日ね。':2,
    'んっ、そこはツノだってば。もうちょっと横。そう、そこ。':3,
    '私に淹れてくれたの？ このお茶、ゆっくり味わうね。取っちゃだめだよ。':4,
    'グラスを片付けなかっただけ。ずっと待ってたわけじゃないからね？':5,
}

for i,(mood,line,*_) in enumerate(json.loads((VOICE.parent/'web/lines.json').read_text('utf8'))):
    if i<4:AUDITIONS[line]=f'{i+4:02}_{mood}_AI.wav'
    else:QUICK[line]=i+2

class Worker:
    def __init__(self):
        self.lock=threading.Lock()
        self.guard=threading.Lock()
        self.process=None
        self.busy=''
        self.closed=False
        self.cancelled={}
    def cancel(self,rid='',close=False,force=False):
        with self.guard:
            if close:self.closed=True
            if rid:
                self.cancelled[rid]=time.monotonic()
                if self.busy!=rid:return
            p=self.process
            if p and p.poll() is None:
                if close or force:p.kill()
                else:
                    try:
                        p.stdin.write(b'!'+json.dumps(rid).encode('ascii')+b'\n')
                        p.stdin.flush()
                    except OSError:pass
    def request(self,body,emit=None):
        rid=body['id']
        with self.lock:
            with self.guard:
                self.cancelled={k:v for k,v in self.cancelled.items() if time.monotonic()-v<120}
                if self.closed or rid in self.cancelled:raise ValueError()
                if not self.process or self.process.poll() is not None:
                    self.process=subprocess.Popen([str(VOICE/'python/python.exe'),'-B','-X','utf8','-u','worker.py'],
                        stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,
                        cwd=VOICE,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
                p=self.process
                self.busy=rid
            timer=threading.Timer(100,self.cancel,args=(rid,False,True))
            timer.daemon=True
            timer.start()
            try:
                p.stdin.write(json.dumps(body).encode('ascii')+b'\n');p.stdin.flush()
                while True:
                    line=p.stdout.readline(4500000)
                    if not line:raise OSError()
                    if emit and line.startswith(b'~'):
                        try:emit(line[1:])
                        except OSError:
                            # Drain the terminal frame under the same lock. A disconnected
                            # listener must never leak the old response into the next turn.
                            self.cancel(rid)
                            emit=None
                    if line.startswith(b'@'):return json.loads(line[1:])
            finally:
                timer.cancel()
                with self.guard:self.busy=''
                if p.poll() is not None:
                    p.stdin.close();p.stdout.close()

class Speech:
    def __init__(self):
        self.reader=Worker()
        self.player=Worker()
    def close(self):
        for w in (self.reader,self.player):w.cancel(close=True)
    def serve(self,page,op,body):
        rid=body.get('id')
        if not rid or op not in ('speak','listen','silence','cels','warmvoice','warmmic'):return page.send({},status=400)
        if op=='silence':
            self.player.cancel(rid)
            return page.send({'ok':True})
        payload=dict(id=rid,op='warm' if op=='warmvoice' else op)
        if op=='listen':
            if not isinstance(body.get('pcm'),str):return page.send({},status=400)
            payload['pcm']=body['pcm']
        if op=='speak':
            if not isinstance(body.get('text'),str) or not 1<=len(body['text'])<=90:return page.send({},status=400)
            if body['text'] in AUDITIONS:
                local=VOICE.parent/'语音试听'/AUDITIONS[body['text']]
                if local.is_file():return page.send(local.read_bytes(),'audio/wav')
            if body['text'] in QUICK:
                local=VOICE/'quick'/f"{QUICK[body['text']]}.wav"
                if local.is_file():return page.send(local.read_bytes(),'audio/wav')
            payload.update(text=body['text'],mood=str(body.get('mood',''))[:8])
            if body.get('stream') is True and len(body['text'])<=40:
                payload['stream']=True
                page.headers_out(200,'application/x-ndjson; charset=utf-8')
                def write(data):
                    page.wfile.write(data)
                    page.wfile.flush()
                try:
                    data=self.player.request(payload,write)
                except (OSError,ValueError,KeyError):
                    data={'error':'voice interrupted'}
                try:write(json.dumps(data).encode()+b'\n')
                except OSError:pass
                return
        try:
            data=(self.reader if op in ('listen','cels','warmmic') else self.player).request(payload)
            if 'error' in data:return page.send(data,status=503)
            if op=='speak':return page.send(base64.b64decode(data['wav'],validate=True),'audio/wav',voice=data.get('device'))
            return page.send(data)
        except (ValueError,OSError,KeyError):return page.send({},status=503)
