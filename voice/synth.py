"""Offline Japanese speech with the research-only Star_AIVoice / FEMME model."""
from pathlib import Path
import os,sys,io,re,math
import numpy as np
import torch
torch.set_num_threads(1)
torch.set_num_interop_threads(1)
torch.backends.mkldnn.enabled=False
sys.path.insert(0,str(Path('gsv/GPT_SoVITS').resolve()))
from module.models import SynthesizerTrn
from AR.models.t2s_model import Text2SemanticDecoder
from text.japanese import g2p,text_normalize
from text import cleaned_text_to_sequence

CACHE=Path(__file__).resolve().parent/'profiles'
class Params:
    pass
def sound_model():
    buf=Path('models/FEMME_e12_s4248.pth').read_bytes()
    if buf[:4]!=b'05\x03\x04':raise ValueError('FEMME v2Pro weights')
    with torch.serialization.safe_globals([(Params,'utils.HParams')]):
        weights=torch.load(io.BytesIO(b'PK'+buf[2:]),map_location='cpu',weights_only=True)
    h=weights['config']
    model=SynthesizerTrn(h.data.filter_length//2+1,h.train.segment_size//h.data.hop_length,
                         n_speakers=h.data.n_speakers,**vars(h.model))
    del model.enc_q
    status=model.load_state_dict(weights['weight'],strict=False)
    if status.missing_keys:raise RuntimeError(str(status.missing_keys[:3]))
    # Fold the generator's fixed weight normalization once, not per PCM packet.
    model.dec.remove_weight_norm()
    return model.eval()
def phones(t):
    clean=re.sub(r'[…・〜～~♪♡♥]+','、',t).strip(' 、。')
    clean=re.sub('[、,，]+','、',clean)
    if not clean:raise ValueError('empty')
    if clean[-1] not in '!?！？':clean+='。'
    from text import _symbol_to_id_v2
    return cleaned_text_to_sequence([p if p in _symbol_to_id_v2 else 'UNK' for p in g2p(text_normalize(clean))],'v2')
def profile(mood,text=''):
    if mood=='气声' or re.search('ささや|秘密だよ|小声で',text):return 'sweet',.98
    if mood in ('心疼','失落','认真','困倦'):
        return ('air',1.) if mood in ('失落','困倦') or '…' in text else ('soft',1.02)
    if mood=='轻笑' or re.search('ふふ|えへへ|あはは',text):return 'laugh',1.045
    if mood in ('撒娇','害羞') or re.search('甘え|もう少しだけ|かまって|なでて|離さないで',text):return 'coy',1.01
    if mood in ('得意','坏笑','微醺'):return 'tease',1.055
    if mood in ('开心','庆祝','狂喜','惊讶'):return 'bright',1.065
    if mood=='温柔':return ('sweet',1.015) if re.search('好き|嬉し|ダーリン|ありがと',text) else ('soft',1.02)
    return 'normal',1.04

def master(audio):
    """One gain per take. Keep the entire breath and the original internal timing."""
    if not np.isfinite(audio).all():raise ValueError('nan')
    peak=float(np.max(np.abs(audio),initial=0.))
    if peak<.002:raise ValueError('silent')
    audio=audio*min(2.45,.89/peak)
    voiced=np.flatnonzero(abs(audio)>.002)
    if not voiced.size:raise ValueError('silent')
    audio=audio[max(0,voiced[0]-1920):voiced[-1]+5761]
    fade=min(320,len(audio)//2)
    if fade:
        ramp=np.sin(np.linspace(0,np.pi/2,fade,dtype='f4'))**2
        audio[:fade]*=ramp
        audio[-fade:]*=ramp[::-1]
    return audio
class Japanese:
    def __init__(self):
        self.vits=sound_model()
        w=torch.load('models/FEMME-e15.ckpt',map_location='cpu',weights_only=True)
        self.gpt=Text2SemanticDecoder(w['config'],inference_only=True)
        self.gpt.load_state_dict({k.removeprefix('model.'):v for k,v in w['weight'].items()})
        self.gpt.eval()
        del w
        self.packed=False
        if os.getenv('NIGHTTALK_FULL_PRECISION')!='1':
            try:
                from packed import install
                install(self.gpt)
                self.packed=True
            except (RuntimeError,ImportError,AttributeError):pass
        self.prompts={}
        for label in ('normal','soft','bright','coy','laugh','tease','air','sweet'):
            if not (CACHE/(label+'.npz')).is_file():continue
            with np.load(CACHE/(label+'.npz'),allow_pickle=False) as ref:
                self.prompts[label]=[torch.from_numpy(ref[key]) for key in ('ids','sem','spec','sv')]
        if 'normal' not in self.prompts:raise FileNotFoundError('voice profiles')
    @torch.inference_mode()
    def line(self,t,mood,cancelled=None):
        label,speed=profile(mood,t)
        if label not in self.prompts:label='normal'
        ref,sem,spec,sv=self.prompts[label]
        ids=torch.LongTensor(phones(t))
        x=torch.cat((ref,ids)).unsqueeze(0)
        n=x.shape[-1]
        pred,_=self.gpt.infer_panel(x,torch.LongTensor([n]),sem[None],torch.zeros((1,1024,n)),
                       top_k=6,top_p=1.,temperature=.88,cancelled=cancelled,early_stop_num=min(525,40+len(ids)*4))
        if cancelled and cancelled():raise InterruptedError()
        codes=pred[:,sem.numel():]
        if codes.shape[-1]<2:raise ValueError('short')
        dec=self.vits.dec
        if hasattr(dec,'cancelled'):dec.cancelled=cancelled
        try:
            audio=self.vits.decode(codes.unsqueeze(0),ids[None],spec,sv_emb=sv,speed=speed)[0,0].numpy()
        finally:
            if hasattr(dec,'cancelled'):dec.cancelled=None
        if cancelled and cancelled():raise InterruptedError()
        return master(audio)
