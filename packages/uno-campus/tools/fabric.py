"""渲染中性织物高度场，网页中的柔光与桌布色独立。"""
from pathlib import Path
from PIL import Image
from scipy.ndimage import gaussian_filter as blur
import numpy as np
d=Path(__file__).resolve().parents[1]/'public/assets/workshop'
d.mkdir(exist_ok=True,parents=True)
rng=np.random.default_rng(386)
sz=512,512
Y,X=np.indices(sz)
def random(k):
    a=blur(rng.standard_normal(sz),k,mode='wrap');return a/a.std()
# Twin threads, printed at about 2x screen resolution.
t=np.sin((X+Y)*np.pi*.5)*np.cos((X-Y)*np.pi*.25)
light=128+t*8+random(0)*6.8+random((.48,1.2))*3.2+random(7)*1.56
tone=light[:,:,None]+np.zeros((1,1,3))
Image.fromarray(np.clip(tone,0,255).astype('uint8')).save(d/'weave.webp',quality=91,method=6)
