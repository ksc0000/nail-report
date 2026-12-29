# SAM 2.1 small on the CPU, driven by JSON lines on stdin. The web server starts it, with its own Python if torch lives in another environment.
import sys,os,json,numpy as np,torch
from PIL import Image
from transformers import Sam2Model,Sam2Processor
torch.set_num_threads(6)
d=os.environ.get('NT_SAM_MODEL','facebook/sam2.1-hiera-small') # a local folder, or a name already in the Hugging Face cache (nothing is downloaded)
M=Sam2Model.from_pretrained(d,local_files_only=True).eval();P=Sam2Processor.from_pretrained(d,local_files_only=True)
def emb(im):
    x=P(images=im,return_tensors='pt')
    with torch.no_grad():return M.get_image_embeddings(x['pixel_values'])
def run(E,size,**k):
    i=P(original_sizes=[[size[1],size[0]]],return_tensors='pt',**k)
    with torch.no_grad():return M(image_embeddings=E,**{a:b for a,b in i.items() if a.startswith('input_')},multimask_output=True)
last=(None,None,None)
print('READY',flush=True)
for line in sys.stdin:
    try:
        j=json.loads(line);key=(j['img'],tuple(j['box']))
        if key!=last[0]:
            cr=Image.open(j['img']).convert('RGB').crop(j['box']);last=(key,emb(cr),cr.size)
        _,E,size=last
        if j['cmd']=='grid':
            keep=[];q=[];ix=[];g=j['pts']
            for b in range(0,len(g),64):
                o=run(E,size,input_points=[[[p] for p in g[b:b+64]]],input_labels=[[[1]]*len(g[b:b+64])]);lo=o.pred_masks[0].numpy();s=o.iou_scores[0].numpy()
                for i in range(len(lo)):
                    for m in range(3):
                        if s[i,m]>.8:keep.append(lo[i,m]>0);q.append(s[i,m]);ix.append(b+i)
            np.savez(j['out'],m=np.array(keep,bool).reshape(-1,256,256),q=np.array(q),ix=np.array(ix,int))
        else:
            k=dict(input_points=[[j['pts']]],input_labels=[[j['labels']]])
            if j.get('bb'):k['input_boxes']=[[j['bb']]]
            o=run(E,size,**k);a=P.post_process_masks(o.pred_masks,[[size[1],size[0]]])[0].numpy()[0];s=o.iou_scores[0].numpy()[0]
            np.savez(j['out'],m=a>0,q=s)
        print('OK',flush=True)
    except Exception as e:print('ERR '+repr(e)[:300].replace('\n',' '),flush=True)
