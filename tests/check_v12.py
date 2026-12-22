"""Offline checks for tiling, GPU fallback, gating and timbre continuity."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'voice'))
import numpy as np
import torch
from faster import windows,N,ArcDecoder
from continuity import extend,CONTEXT
from synth import master
from torch import nn

for n in range(1,1150):
    cursor=0
    for l,r,a,b in windows(n,15):
        assert l<=a<b<=r<=n and a==cursor and r-l<=N
        assert (l==0 or a-l>=15) and (r==n or r-b>=15)
        cursor=b
    assert cursor==n

class Native(nn.Module):
    def forward(self,x,g):return x+g
class Broken:
    def infer(self,*args,**kwargs):raise RuntimeError('simulated device error')
v=ArcDecoder.__new__(ArcDecoder)
nn.Module.__init__(v)
v.original=Native()
v.failed=False;v.halo=15;v.rates=[1];v.request=Broken()
v.masks=[np.empty((1,1,N),'f4')];v.scratch=np.empty((1,1,N),'f4')
x=torch.ones((1,1,270))
v.cancelled=lambda:True
try:
    v(x,x)
    raise AssertionError('ignored stop')
except InterruptedError:assert not v.failed
v.cancelled=None
assert torch.equal(v(x,x),x+x) and v.failed
assert torch.equal(v(x,x),x+x)

state={}
gen=torch.Generator().manual_seed(112)
for n in (47,93,140,187,188):
    old=state.copy()
    m=torch.ones((1,4,n))*n
    z,mask=extend(state,m,m*.0,torch.ones((1,1,n)),.5,gen)
    if old:
        retained=min(CONTEXT,old['end'])
        assert torch.equal(z[...,:retained-4],old['latent'][...,:retained-4])
    assert z.size(-1)==mask.size(-1) and state['end']==n
x=np.zeros(64000,dtype='f4')
x[1200:9000]=.01;x[46000:53000]=.92
y=master(x)
assert len(y)==53000+5760 and not np.any(y[9000:46000])
assert .88<y.max()<.90 and np.isclose(y[4000]/y[49000],.01/.92)
for bad in (np.zeros(8192),np.array([np.nan])):
    try:master(bad)
    except ValueError:continue
    raise AssertionError('invalid take accepted')
print('PASS 1149 frame lengths, interruption and device fallback, shared latent timeline, intact internal pauses and gain')
