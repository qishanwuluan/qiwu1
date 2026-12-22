"""Maintain a single 50 Hz timeline across incremental FEMME renders."""
import torch

HOLD=8
CONTEXT=40

def extend(state,mean,logs,mask,scale,generator):
    end=mean.size(-1)
    previous=state.get('end',0)
    if end<=previous:raise ValueError('non-increasing voice timeline')
    left=max(0,previous-CONTEXT)
    shared=previous-left
    new_noise=torch.randn((*mean.shape[:-1],end-previous),dtype=mean.dtype,device=mean.device,generator=generator)
    if shared:
        noise=torch.cat((state['noise'][...,-shared:],new_noise),dim=-1)
    else:noise=new_noise
    z=mean[...,left:]+noise*torch.exp(logs[...,left:])*scale
    if shared:
        old=state['latent'][...,-shared:]
        # Keep the original waveform under the join. Only the last four
        # (not yet sent) frames transition to the improved right context.
        width=min(shared,HOLD//2)
        blend=torch.linspace(0,1,width,dtype=mean.dtype,device=mean.device)
        blend=blend.square()*(3-2*blend)
        z[...,:shared-width]=old[...,:shared-width]
        z[...,shared-width:shared]=torch.lerp(old[...,-width:],z[...,shared-width:shared],blend)
    state.update(end=end,noise=noise[...,-CONTEXT:].clone(),latent=z[...,-CONTEXT:].clone())
    return z,mask[...,left:]
