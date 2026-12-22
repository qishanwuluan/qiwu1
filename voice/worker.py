"""Private, line-framed subprocess. Audio is never written to disk."""
import base64,contextlib,io,json,os,re,sys,wave
import threading,queue,time
from pathlib import Path
os.environ.update(HF_HUB_OFFLINE='1',TRANSFORMERS_OFFLINE='1',TQDM_DISABLE='1')
import numpy as np
tts=None
decoder=None
recognizer=None

def load_asr():
    global recognizer
    if recognizer is None:
        import sherpa_onnx
        recognizer=sherpa_onnx.OfflineRecognizer.from_sense_voice(model='models/model.int8.onnx',
              tokens='models/tokens.txt',language='auto',use_itn=True,num_threads=3,provider='cpu')

def listen(body):
    raw=base64.b64decode(body['pcm'],validate=True)
    if not 3200<=len(raw)<=832000 or len(raw)%2:raise ValueError()
    data=np.frombuffer(raw,'<i2').astype('float32')/32768.
    if np.max(np.abs(data))<.008:return {'text':''}
    load_asr()
    stream=recognizer.create_stream()
    stream.accept_waveform(16000,data)
    recognizer.decode_stream(stream)
    text=re.sub(r'<\|[^|]*\|>','',stream.result.text).strip()
    return {'text':re.sub(r'(?<=[一-龥ぁ-ヿ]) +(?=[一-龥ぁ-ヿ])','',text)[:600]}

def audio_device():
    vocoder=tts.vits.dec
    if not hasattr(vocoder,'runner') or vocoder.failed:return 'CPU'
    return 'GPU FP32' if vocoder.precision=='f32' else 'GPU FP16'

def play(body):
    global tts,decoder
    from synth import Japanese
    from streaming import Decoder
    if tts is None:
        model=Japanese()
        if os.getenv('NIGHTTALK_CPU')!='1' and os.getenv('NIGHTTALK_NATIVE_VOICE')!='1':
            try:
                from faster import replace
                replace(model)
            except (ImportError,OSError,AttributeError,ValueError,RuntimeError,TypeError):pass
        tts=model
        decoder=Decoder(model)
        if body['op']=='warm':
            decoder.render('おかえり。','微笑',lambda:False,lambda *_:None)
    if body['op']=='warm':
        vocoder=tts.vits.dec
        gpu=hasattr(vocoder,'runner') and not vocoder.failed
        return {'ok':True,'packed':tts.packed,'vocoder':vocoder.device if gpu else 'CPU',
                'precision':vocoder.precision if gpu else 'f32'}
    text=re.sub('[^ぁ-ヿ一-鿿々a-zA-Z0-9０-９、。，!?！？…ぁ-んー ]','',body['text']).strip()
    if not re.search('[ぁ-ヿ]',text) or len(text)>90:raise ValueError()
    if body.get('stream') and len(text)<=40:
        seq=0
        start=time.perf_counter()
        def emit(audio,final):
            nonlocal seq
            data=(audio.clip(-1,1)*32767).astype('<i2').tobytes()
            msg={'seq':seq,'pcm':base64.b64encode(data).decode('ascii'),'last':final,'device':audio_device(),
                 'elapsed':round(time.perf_counter()-start,4),'ahead':decoder.backlog,'next':decoder.next_cost,
                 'ratio':round(decoder.ratio,3),'estimate':round(decoder.estimate,3)}
            print('~'+json.dumps(msg,separators=(',',':')),file=sys.__stdout__,flush=True)
            seq+=1
        decoder.render(text,body.get('mood',''),lambda:body['id'] in cancelled,emit,chunk=24)
        return {'done':True,'blocks':seq}
    chunks=[]
    while len(text)>40:
        ends=list(re.finditer(r'[。！？!?、]',text[8:40]))
        split=ends[-1].end()+8 if ends else 35
        chunks.append(text[:split]);text=text[split:]
    if text:chunks.append(text)
    with io.BytesIO() as buf:
        with wave.open(buf,'wb') as out:
            out.setparams((1,2,32000,0,'NONE','not compressed'))
            for i,sentence in enumerate(chunks):
                if not re.search('[ぁ-ヿ一-鿿]',sentence):continue
                if i:out.writeframes(b'\0'*9600)
                y=tts.line(sentence,body.get('mood',''),lambda:body['id'] in cancelled)
                out.writeframes((y.clip(-1,1)*32767).astype('<i2').tobytes())
        return {'wav':base64.b64encode(buf.getvalue()).decode('ascii'),'device':audio_device()}

def play_cels():
    # Only the matching local build, and only the existing mouth player resources.
    import hashlib,struct,ooz,texture2ddecoder
    info=json.loads(Path('local.json').read_text('utf8'))
    from game_path import locate
    toc=locate()
    if not toc:return {}
    h=toc.read_bytes()
    if len(h)<104 or h[16]!=8 or h[80]&2:return {}
    def num(at,size=4):return int.from_bytes(h[at:at+size],'little')
    hdr,count,block=num(20),num(24),num(44)
    table=hdr+count*22+4*(num(84)+num(96))
    if not block or table+num(28)*12>len(h):return {}
    ids={h[i:i+12].hex():j for j,i in enumerate(range(hdr,hdr+count*12,12))}
    cels={}
    with toc.with_suffix('.ucas').open('rb') as f:
        for key,(uid,expected,digest) in info['ids'].items():
            if uid not in ids:continue
            loc=hdr+12*count+10*ids[uid]
            address=int.from_bytes(h[loc:loc+5],'big')
            row=table+12*(address//block)
            if address%block or row>=table+num(28)*12 or num(row+11,1)!=1:continue
            pos,size,total=num(row,5),num(row+5,3),num(row+8,3)
            if not (0<size<=total<=65536 and total==expected):continue
            f.seek(pos)
            data=f.read(size)
            if hashlib.sha256(data).hexdigest()!=digest:continue
            data=ooz.decompress(data,total)
            w,height=struct.unpack_from('<II',data,len(data)-28)
            if not (w in range(4,257,4) and height in range(4,257,4) and w*height+28<len(data)):continue
            pixels=texture2ddecoder.decode_bc7(data[-28-w*height:-28],w,height)
            rgba=np.frombuffer(pixels,np.uint8).reshape(-1,4)[:,[2,1,0,3]]
            cels[key]=[w,height,base64.b64encode(rgba.tobytes()).decode('ascii')]
    return cels

def handle(line):
    body=json.loads(line)
    if body['op']=='warmmic':
        cold=recognizer is None
        load_asr()
        if cold:
            # First decode allocates the acoustic model's working buffers.
            # Prime them with synthetic silence, before there is any capture.
            probe=recognizer.create_stream()
            probe.accept_waveform(16000,np.zeros(16000,dtype='f4'))
            recognizer.decode_stream(probe)
        return {'ok':True}
    if body['op']=='listen':return listen(body)
    if body['op']=='cels':return play_cels()
    return play(body)

cancelled=set()
jobs=queue.Queue()
def read_commands():
    for line in sys.stdin.buffer:
        if line.startswith(b'!'):
            cancelled.add(json.loads(line[1:]))
        else:jobs.put(line)
    jobs.put(None)

if __name__=='__main__':
    threading.Thread(target=read_commands,daemon=True).start()
    for line in iter(jobs.get,None):
        try:
            with contextlib.redirect_stdout(sys.stderr):
                response=handle(line)
        except Exception as e:
            response={'error':type(e).__name__}
        cancelled.clear()
        print('@'+json.dumps(response,ensure_ascii=True,separators=(',',':')),flush=True)
        del line,response
