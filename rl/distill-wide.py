"""Fit a two-hidden-layer value model to counterfactual stroke outcomes."""
from pathlib import Path
import numpy as np
import torch
from torch import nn

torch.set_num_threads(2)
torch.manual_seed(77)
files=[Path('.local')/f'wide-{k}.bin' for k in range(4)]
samples=torch.from_numpy(np.concatenate([np.fromfile(f,'<f4').reshape(-1,149) for f in files]))
model=nn.Sequential(nn.Linear(144,256),nn.ReLU(),nn.Linear(256,256),nn.ReLU(),nn.Linear(256,5))
opt=torch.optim.AdamW(model.parameters(),lr=.002)
print('Rows including reflections',len(samples))
for epoch in range(36):
    if epoch==24:opt.param_groups[0]['lr']=.0005
    for chunk in samples[torch.randperm(len(samples))].split(512):
        pred=model(chunk[:,:144])
        loss=nn.functional.smooth_l1_loss(pred,chunk[:,144:],beta=.3)
        opt.zero_grad()
        loss.backward()
        opt.step()
    if epoch%6==5:print(epoch+1,loss.item())
weights=np.concatenate([p.detach().numpy().ravel() for p in model.parameters()])
weights.astype('<f4').tofile('docs/strategy.bin')
