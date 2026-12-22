"""Re-evaluate the exact binary model loaded in a browser on fresh held-out crops."""
from pathlib import Path
import numpy as np
from train import root, sample
import json
import random
import math
from PIL import Image
import torch
import torch.nn.functional as F

random.seed(718)
np.random.seed(718)
frames,_,truth=zip(*(sample() for _ in range(256)))
v=torch.from_numpy(np.fromfile(root/'docs/detector.bin','<f4'))
x=torch.from_numpy(np.stack(frames)).permute(0,3,1,2).float()/127.5-1
for i,k in enumerate([16,32,48,48,32,2]):
    r=4 if i<2 else 1 if k==2 else 3
    n=r*r*x.shape[1]*k
    weight=v[:n].reshape(k,r,r,-1).permute(0,3,1,2)
    x=F.conv2d(x,weight,v[n:n+k],2 if i<2 else 1,1 if r>1 else 0)
    x=x.sigmoid() if k==2 else x.relu()
    v=v[n+k:]
out=x
peaks=(out==F.max_pool2d(out,3,1,1))&(out>.50)
stats=[]
for k in range(2):
    matches=total=found=counts=0
    for n,t in enumerate(truth):
        todo=list(t[k])
        pts=peaks[n,k].nonzero().tolist()
        total+=len(todo)
        found+=len(pts)
        counts+=int(len(pts)==len(todo))
        for y,x in pts:
            if not todo:break
            dist=lambda p:math.hypot(p[0]-x*4-2,p[1]-y*4-2)
            q=min(todo,key=dist)
            if dist(q)<=5:
                matches+=1
                todo.remove(q)
    stats.append(dict(found=found,actual=total,matched=matches,exact_count=counts))
print(stats)
(root/'vision/metrics.json').write_text(json.dumps(stats,indent=2)+'\n')
(root/'.local').mkdir(exist_ok=True)
Image.fromarray(frames[0]).save(root/'.local/reference.png')
np.array(frames[0]).tofile(root/'.local/reference.rgb')
out[0].numpy().tofile(root/'.local/reference.out')
