"""Local OpenVINO vocoder. Preserve the original decoder at every padded edge."""
import os,sys,math
from pathlib import Path
import numpy as np
import torch
from torch import nn

N=128
# A fixed-size graph can run on a complete utterance. Each interior tile
# receives the real neighbours on both sides, never zeros at a live seam.
def halo_size(net):
    rate=1
    radius=net.conv_pre.padding[0]
    for i,up in enumerate(net.ups):
        rate*=up.stride[0]
        blocks=net.resblocks[i*net.num_kernels:(i+1)*net.num_kernels]
        radius+=(up.kernel_size[0]-1+max(sum(c.padding[0] for c in [*b.convs1,*b.convs2]) for b in blocks))/rate
    return math.ceil(radius+net.conv_post.padding[0]/rate)+2

def windows(length,halo):
    if not 0<2*halo<N:raise ValueError('vocoder receptive field')
    cursor=0
    while cursor<length:
        left=max(0,cursor-halo)
        right=min(length,left+N)
        stop=right if right==length else right-halo
        yield left,right,cursor,stop
        cursor=stop
def graph(net,ov):
    op=ov.opset13
    x=op.parameter([1,net.conv_pre.in_channels,N],np.float32,name='latent')
    g=op.parameter([1,net.cond.in_channels,1],np.float32,name='speaker')
    inputs=[x,g]
    def mask(n):
        node=op.parameter([1,1,n],np.float32,name='valid'+str(n))
        inputs.append(node)
        return node
    def conv(x,m):
        w=op.constant(m.weight.detach().contiguous().numpy(),shared_memory=False)
        pad=list(m.padding)
        if isinstance(m,nn.ConvTranspose1d):
            a=op.convolution_backprop_data(x,w,list(m.stride),pads_begin=pad,pads_end=pad,
                dilations=list(m.dilation),output_padding=list(m.output_padding))
        else:
            a=op.convolution(x,w,list(m.stride),pad,pad,list(m.dilation))
        if m.bias is not None:a=op.add(a,op.constant(m.bias.detach().numpy().reshape(1,-1,1),shared_memory=False))
        return a
    def act(x,slope=.1):return op.prelu(x,op.constant(np.array([slope],np.float32)))
    n=N
    h=op.multiply(op.add(conv(x,net.conv_pre),conv(g,net.cond)),mask(n))
    for i,up in enumerate(net.ups):
        n*=up.stride[0]
        valid=mask(n)
        y=op.multiply(conv(act(h),up),valid)
        total=None
        for j in range(net.num_kernels):
            block=net.resblocks[i*net.num_kernels+j]
            z=y
            for c1,c2 in zip(block.convs1,block.convs2):
                v=op.multiply(conv(act(z),c1),valid)
                z=op.add(z,op.multiply(conv(act(v),c2),valid))
            total=z if total is None else op.add(total,z)
        h=op.multiply(total,op.constant(np.float32(1/net.num_kernels)))
    return ov.Model([op.tanh(conv(act(h,.01),net.conv_post))],inputs,'NightTalk12Vocoder')

class ArcDecoder(nn.Module):
    def __init__(self,original,core,ov,device):
        super().__init__()
        self.original=original
        model=graph(original,ov)
        self.rates=[int(v.get_shape()[-1])//N for v in model.inputs[2:]]
        self.masks=[np.ones((1,1,N*i),dtype='f4') for i in self.rates]
        self.scratch=np.zeros((1,original.conv_pre.in_channels,N),dtype='f4')
        self.halo=halo_size(original)
        self.precision=os.environ.get('NIGHTTALK_VOICE_PRECISION','f32')
        if self.precision not in ('f16','f32'):self.precision='f32'
        self.runner=core.compile_model(model,device,{'PERFORMANCE_HINT':'LATENCY','INFERENCE_PRECISION_HINT':self.precision})
        self.request=self.runner.create_infer_request()
        self.device=core.get_property(device,'FULL_DEVICE_NAME')
        self.failed=False
        self.tiles=0
        self.cancelled=None
    def forward(self,x,g=None):
        if self.failed or g is None:return self.original(x,g)
        scale=self.rates[-1]
        length=x.shape[-1]
        cancel=self.cancelled
        try:
            speaker=g.contiguous().detach().numpy()
            result=np.empty((1,1,length*scale),dtype='f4')
            self.tiles=0
            for left,right,cursor,stop in windows(length,self.halo):
                if cancel and cancel():raise InterruptedError()
                n=right-left
                self.scratch[:,:,:n]=x[:,:,left:right].detach().numpy()
                self.scratch[:,:,n:]=0
                for r,mask in zip(self.rates,self.masks):
                    mask[:,:,:n*r]=1;mask[:,:,n*r:]=0
                out=self.request.infer([self.scratch,speaker,*self.masks],share_inputs=True,share_outputs=True)[0]
                result[:,:,cursor*scale:stop*scale]=out[:,:,(cursor-left)*scale:(stop-left)*scale]
                self.tiles+=1
            if not np.isfinite(result).all():raise ValueError('vocoder output')
            return torch.from_numpy(result)
        except InterruptedError:raise
        except Exception:
            self.failed=True
            return self.original(x,g)

def replace(model):
    sys.path.insert(0,str(Path(__file__).resolve().parent/'vendor'))
    import openvino as ov
    core=ov.Core()
    device=os.environ.get('NIGHTTALK_OV','GPU')
    if device not in core.available_devices:raise RuntimeError('GPU unavailable')
    cache=Path(os.environ['LOCALAPPDATA'])/'NightTalk/1.0/compiled'
    cache.mkdir(exist_ok=True,parents=True)
    core.set_property({'CACHE_DIR':str(cache)})
    accel=ArcDecoder(model.vits.dec,core,ov,device)
    model.vits.dec=accel.eval()
    return accel
