"""CPU text-to-semantic inference for the one-speaker, batch-one v2Pro decoder."""
import torch,time
from torch import nn
from torch.nn import functional as F
from typing import List,Optional

def pack(w,b):
    scales=(w.detach().abs().amax(1)/127).clamp_min(1e-8)
    quant=torch.quantize_per_channel(w.detach(),scales,torch.zeros_like(scales,dtype=torch.long),0,torch.qint8)
    return torch.ops.quantized.linear_prepack(quant,b.detach())

class Layer(nn.Module):
    def __init__(self,block):
        super().__init__()
        self.project=pack(block.qkv_w,block.qkv_b)
        self.out=pack(block.out_w,block.out_b)
        self.up=pack(block.mlp.w1,block.mlp.b1)
        self.down=pack(block.mlp.w2,block.mlp.b2)
        self.w1=block.norm_w1
        self.b1=block.norm_b1
        self.w2=block.norm_w2
        self.b2=block.norm_b2
        self.eps=block.norm_eps1
        self.h=block.num_heads
        self.dim=block.hidden_dim
    def forward(self,x,keys,values,pos:int,mask:Optional[torch.Tensor]):
        q,k,v=torch.ops.quantized.linear_dynamic(x,self.project,True).chunk(3,-1)
        n=x.shape[1]
        end=pos+n
        keys[:,pos:end].copy_(k)
        values[:,pos:end].copy_(v)
        q=q.reshape(1,n,self.h,-1).transpose(1,2)
        k=keys[:,:end].view(1,end,self.h,-1).transpose(1,2)
        v=values[:,:end].view(1,end,self.h,-1).transpose(1,2)
        a=F.scaled_dot_product_attention(q,k,v,mask).transpose(1,2).reshape(1,n,self.dim)
        x=F.layer_norm(x+torch.ops.quantized.linear_dynamic(a,self.out,True),[self.dim],self.w1,self.b1,self.eps)
        z=F.relu(torch.ops.quantized.linear_dynamic(x,self.up,True))
        return F.layer_norm(x+torch.ops.quantized.linear_dynamic(z,self.down,True),[self.dim],self.w2,self.b2,self.eps)

class Stack(nn.Module):
    def __init__(self,source):
        super().__init__()
        self.blocks=nn.ModuleList(Layer(b) for b in source.blocks)
    def forward(self,x,kv,pos:int,mask:Optional[torch.Tensor]):
        for i,b in enumerate(self.blocks):
            x=b(x,kv[i,0],kv[i,1],pos,mask)
        return x

class CPUDecoder:
    def __init__(self,src):
        self.depth=len(src.blocks)
        self.run=torch.jit.script(Stack(src).eval())
    def process_prompt(self,x,mask,pad):
        n=x.size(1)
        kv=x.new_empty((self.depth,2,1,n+532,x.size(-1)))
        out=self.run(x,kv,0,~mask)
        self.prefilled=time.perf_counter()
        return out,kv,n
    def decode_next_token(self,x,kv,pos):
        return self.run(x,kv,pos,None),kv,pos+1

def install(model):
    model.t2s_transformer=CPUDecoder(model.t2s_transformer)
    del model.h
