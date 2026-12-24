# usage: depth.py <photo> <outdir> <model folder>. Writes photo.jpg (2880 wide) and depth.png (near = white, edges widened a little and softened)
import sys,time,numpy as np,torch
from PIL import Image,ImageFilter
from transformers import AutoImageProcessor,AutoModelForDepthEstimation
src,out,model=sys.argv[1:4]
im=Image.open(src).convert('RGB'); t=time.time()
p=AutoImageProcessor.from_pretrained(model,local_files_only=True); m=AutoModelForDepthEstimation.from_pretrained(model,local_files_only=True,use_safetensors=True).eval()
print('load',round(time.time()-t,1),'s'); t=time.time()
with torch.no_grad(): d=m(**p(images=im,return_tensors='pt')).predicted_depth[0].numpy()
print('inference',round(time.time()-t,1),'s',d.shape)
lo,hi=np.percentile(d,[1,99]); assert hi>lo
d=(np.clip((d-lo)/(hi-lo),0,1)*255).astype('uint8'); W=1440; H=round(W*im.height/im.width)
Image.fromarray(d).resize((W,H),Image.BICUBIC).save(out+'/depth-raw.png')
Image.fromarray(d).resize((W,H),Image.BICUBIC).filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.GaussianBlur(4)).save(out+'/depth.png')
im.resize((2880,round(2880*im.height/im.width)),Image.LANCZOS).save(out+'/photo.jpg',quality=95)
