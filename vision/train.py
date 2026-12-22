"""Generate labelled synthetic tank crops, train a heatmap detector and export for JS."""
import math, json, random
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import torch
from torch import nn

root=Path(__file__).resolve().parents[1]
torch.manual_seed(47)
torch.set_num_threads(2)
random.seed(47)
np.random.seed(47)
U=random.uniform
W,H,S=96,80,3
grid_y,grid_x=np.mgrid[:20,:24]
reef=Image.open(root/'docs/assets/reef.jpg').convert('RGB').resize((W*S,H*S))
colors=[(255,60,35),(255,210,10),(40,234,140),(255,80,144),(255,140,10),(135,105,250),(246,247,205),(142,243,40)]
def shade(c,f):
    return tuple(int(max(0,min(255,i*f))) for i in c)
def sample():
    noisy=np.random.randint(0,245,(random.randint(2,10),8,3),dtype=np.uint8)
    base=Image.fromarray(noisy).resize(reef.size,Image.Resampling.BICUBIC)
    im=Image.blend(base,reef,U(.02,.98))
    d=ImageDraw.Draw(im)
    targets=np.zeros((2,20,24),dtype=np.float32)
    truth=[[],[]]
    def mark(k,x,y):
        truth[k].append((x,y))
        targets[k]=np.maximum(targets[k],np.exp(-((grid_x+.5-x/4)**2+(grid_y+.5-y/4)**2)/.68))
    for _ in range(random.randint(4,40)):
        x=U(0,W)*S;y=U(0,H)*S;r=U(1,5)
        d.ellipse((x-r,y-r,x+r,y+r),outline=(175,215,230),width=1)
    count=random.randint(1,5)
    if count==1:
        xs=[U(24,72)]
    else:
        margin=U(11,26 if count==2 else 16)
        xs=[margin+i*(W-2*margin)/(count-1)+U(-2,2) for i in range(count)]
    pegs=[(px,U(21,41),U(49,62)) for px in xs]
    pole=random.choice([(244,245,236),(244,245,236),(240,168,25),(200,65,56),(201,232,245)])
    for px,h,b in pegs:
        mark(1,px,h)
        x=px*S;y=h*S
        d.rounded_rectangle((x-4,y-2,x+4,b*S),radius=3,fill=pole,outline=shade(pole,.6))
        d.ellipse((x-20,b*S-6,x+20,b*S+6),fill=pole,outline=shade(pole,.65),width=2)
    for _ in range(random.randint(2,12)):
        x=U(7,W-7);y=U(6,H-6)
        rx=U(3.8,7.3);ry=rx*U(.22,1)
        a=U(-1.6,1.6)
        if random.random()<.16:
            px,h,b=random.choice(pegs)
            x=px+U(-1,1);y=U(h+1,b-2);ry=1.3;a=0
        mark(0,x,y)
        c=random.choice(colors)
        thick=random.randint(5,9)
        pts=[]
        for i in range(25):
            t=i*math.pi/12
            dx,dy=rx*math.cos(t),ry*math.sin(t)
            pts.append(((x+dx*math.cos(a)-dy*math.sin(a))*S,(y+dx*math.sin(a)+dy*math.cos(a))*S))
        d.line([(u,v+2) for u,v in pts],fill=shade(c,.42),width=thick+2,joint='curve')
        d.line(pts,fill=c,width=thick,joint='curve')
        d.line(pts[12:19],fill=tuple((255+i)//2 for i in c),width=2)
    if random.random()<.45:
        x=U(0,W)*S
        d.line([(x,0),(x+40,H*S)],fill=(216,232,232),width=random.randint(1,4))
    im=im.resize((W,H),Image.Resampling.BILINEAR).filter(ImageFilter.GaussianBlur(U(0,.64)))
    pixels=np.array(im,dtype=np.float32)*U(.68,1.19)+np.random.normal(0,U(0,8),(H,W,3))
    return np.clip(pixels,0,255).astype('uint8'),targets,truth

layers=[]
cin=3
for cout,stride in [(16,2),(32,2),(48,1),(48,1),(32,1)]:
    layers.extend([nn.Conv2d(cin,cout,4 if stride==2 else 3,stride,1,bias=False),nn.BatchNorm2d(cout),nn.ReLU()])
    cin=cout
model=nn.Sequential(*layers,nn.Conv2d(cin,2,1)).to(memory_format=torch.channels_last)
optimizer=torch.optim.AdamW(model.parameters(),lr=.002)
def tensor(frames):
    return torch.from_numpy(np.stack(frames)).permute(0,3,1,2).float()/127.5-1

def export():
    model.eval()
    weights=[]
    for i in range(0,len(layers),3):
        layer=torch.nn.utils.fusion.fuse_conv_bn_eval(model[i],model[i+1])
        weights.extend([layer.weight.detach().permute(0,2,3,1).numpy().ravel(),layer.bias.detach().numpy()])
    weights.extend([model[-1].weight.detach().numpy().ravel(),model[-1].bias.detach().numpy()])
    np.concatenate(weights).astype('<f4').tofile(root/'docs/detector.bin')
    model.train()
if __name__=='__main__':
    for step in range(1800):
        frames,labels,_=zip(*(sample() for _ in range(12)))
        y=torch.from_numpy(np.stack(labels))
        pred=model(tensor(frames))
        loss=nn.functional.binary_cross_entropy_with_logits(pred,y,weight=1+9*y)
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()
        if step==1299:optimizer.param_groups[0]['lr']=.0006
        if step%100==99:
            print(step+1,loss.item(),flush=True)
            export()
