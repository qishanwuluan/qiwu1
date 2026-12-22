"""One semantic sequence per sentence. Produce the next tokens while decoding audio."""
import threading,queue,time
import numpy as np
import torch
from synth import phones,profile
from schedule import tune
from continuity import HOLD

RATE=32000
HOP=RATE//25
OVERLAP=HOLD//2

def join(previous,new):
    """Keep a single take. Switch at the best matching quiet 8 ms inside the overlap."""
    length=len(previous)
    if len(new)<length:raise ValueError('short overlap')
    width=min(256,length//4)
    radius=min(136,length//10)
    # Score a few candidate joins instead of doubling 140 ms of voiced material.
    best=float('inf')
    for at in range(length//4,3*length//4-width+1,max(1,width//2)):
        a=previous[at:at+width]
        b=new[at-radius:at+radius+width]
        power=np.cumsum(np.r_[0.,b.astype('float64')**2])
        energy=power[width:]-power[:-width]
        err=float(a@a)+energy-2*np.correlate(b,a)
        lag=int(np.argmin(err))
        score=err[lag]+.025*(float(a@a)+energy[lag])
        if score<best:best,cut,shift=score,at,lag-radius
    # Correct the local delay smoothly before the end of the shared region.
    span=length-cut
    pos=np.arange(cut,length)+shift*np.linspace(1,0,span)
    bridge=np.interp(pos,np.arange(length),new[:length]).astype('f4')
    w=np.linspace(0,1,width,dtype='f4')
    w=w*w*(3-2*w)
    bridge[:width]=previous[cut:cut+width]*(1-w)+bridge[:width]*w
    return np.concatenate((previous[:cut],bridge,new[length:]))

class Decoder:
    def __init__(self,model):
        self.model=model
        self.references={}
        tune(0)
        self.pending=queue.Queue()
        threading.Thread(target=self._generate,daemon=True).start()

    @torch.inference_mode()
    def _generate(self):
        # Tiny single-token matrix products suffer when fighting the vocoder
        # for a team of threads. Keep the autoregressive worker single-threaded.
        torch.set_num_threads(1)
        tune(1)
        while True:
            args,opts,pipe=self.pending.get()
            try:
                for item in self.model.gpt.infer_panel_naive(*args,**opts):
                    pipe.put(item)
            except Exception as e:
                pipe.put(e)
            finally:
                pipe.put(None)
                del pipe,args,opts

    @torch.inference_mode()
    def render(self,text,mood,cancel,emit,chunk=24):
        label,speed=profile(mood,text)
        ref,sem,spec,sv=self.model.prompts.get(label,self.model.prompts['normal'])
        ids=torch.LongTensor(phones(text))
        x=torch.cat((ref,ids)).unsqueeze(0)
        n=x.shape[1]
        stopped=threading.Event()
        halt=lambda:stopped.is_set() or cancel()
        pipe=queue.Queue()
        args=(x,torch.LongTensor([n]),sem[None],torch.zeros((1,1024,n)))
        opts=dict(streaming_mode=True,chunk_length=chunk,next_chunk=24,top_k=6,top_p=1.,temperature=.88,
                  early_stop_num=min(525,40+len(ids)*4),cancelled=halt)
        # Separate RNGs keep vocoder draws from perturbing autoregressive token sampling.
        rng=torch.Generator().manual_seed(torch.randint(0,2**31,()).item())
        start=time.perf_counter()
        self.pending.put((args,opts,pipe))
        timeline={}
        tail=None
        history=[];total=0;prior=0
        self.estimate=min(16,max(1.,.095*len(ids)+.65))
        first=True
        gain=None
        frame=HOP//2
        size=HOLD*frame
        try:
            while True:
                part=pipe.get()
                if halt():raise InterruptedError()
                if isinstance(part,Exception):raise part
                if part is None:raise RuntimeError('semantic stream ended early')
                tokens,final=part
                if first:
                    now=time.perf_counter()
                    ready=getattr(self.model.gpt.t2s_transformer,'prefilled',start)
                    first_decode=now-max(start,min(now,ready))
                # When the vocoder falls behind, decode already available tokens
                # together instead of paying the overlap cost for each packet.
                while not first and not final and tokens.shape[-1]<48:
                    try:extra=pipe.get_nowait()
                    except queue.Empty:break
                    if isinstance(extra,Exception):raise extra
                    if extra is None:raise RuntimeError('truncated semantic stream')
                    piece,final=extra
                    if piece is not None:tokens=torch.cat((tokens,piece),dim=-1)
                if tokens is None:
                    if tail is None:raise ValueError('empty')
                    audio=tail
                else:
                    history.append(tokens)
                    length=tokens.size(-1)
                    total+=length
                    # Extra left context is only used to condition decoding.
                    # No sample from an already played interval is sent twice.
                    pred=torch.cat(history,dim=-1).unsqueeze(0)
                    wave,_,_=self.model.vits.decode_streaming(
                        pred,ids[None],spec,sv_emb=sv,speed=speed,generator=rng,
                        reference_cache=self.references.setdefault(label,{}),
                        timeline=timeline)
                    audio=wave[0,0].numpy()
                    end=timeline['end']*frame
                    if tail is not None:
                        length=end-prior+size
                        if len(audio)<length:raise ValueError('short waveform')
                        audio=join(tail,audio[-length:])
                    if len(audio)!=end-prior+(size if tail is not None else 0):
                        raise ValueError('voice timeline mismatch')
                    prior=end
                    if not final:
                        tail=audio[-size:].copy()
                        audio=audio[:-size]
                if halt():raise InterruptedError()
                if not np.isfinite(audio).all():raise ValueError('nan')
                if gain is None:gain=min(2.45,.89/max(.01,float(np.max(np.abs(audio)))))
                audio=audio*gain
                # Smooth the occasional louder consonant without resetting the level at each join.
                loud=np.abs(audio)>.88
                audio[loud]=np.sign(audio[loud])*(.88+.115*np.tanh((np.abs(audio[loud])-.88)/.115))
                voiced=np.flatnonzero(abs(audio)>.002)
                self.next_cost=None
                if first:
                    # Prefilling the reference happens once. Only token generation
                    # and waveform decoding repeat, on separate threads.
                    self.next_cost=max(first_decode,time.perf_counter()-now)
                    if len(voiced):audio=audio[max(0,voiced[0]-1920):]
                    fade=min(196,len(audio))
                    audio[:fade]*=np.linspace(0,1,fade,dtype='f4')
                    first=False
                if final:
                    voiced=np.flatnonzero(abs(audio)>.002)
                    if len(voiced):audio=audio[:voiced[-1]+5761]
                    fade=min(256,len(audio))
                    if fade:audio[-fade:]*=np.linspace(1,0,fade,dtype='f4')
                self.backlog=pipe.qsize()
                self.ratio=(time.perf_counter()-start)/max(.1,total*HOP/speed/RATE)
                emit(audio,final)
                if final:break
        finally:
            stopped.set()
