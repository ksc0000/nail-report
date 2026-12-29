# Local nail try-on. 127.0.0.1 only; photos stay in work\ on this PC and the previous one is removed when a new one is opened.
import os,sys,io,json,time,threading,subprocess,uuid,itertools
from http.server import ThreadingHTTPServer,BaseHTTPRequestHandler
D=os.path.dirname(os.path.abspath(__file__));sys.path.insert(0,D)
import numpy as np,cv2
from PIL import Image,ImageOps
from nailfit import fit,clean,iou
PORT=8794;WK=os.path.join(D,'work');os.makedirs(WK,exist_ok=True)
SM=os.path.join(D,'samples') # optional: your own test photos as sample buttons; never commit them
def samples():return sorted(f[:-4] for f in os.listdir(SM) if f.lower().endswith('.jpg')) if os.path.isdir(SM) else []
class Sam:
    def __init__(s):s.l=threading.Lock();s.p=None;s.c=itertools.count();s.t=time.time()
    def rest(s): # the model holds 2-3 GB: let it go when nobody has used it for a while
        while True:
            time.sleep(5)
            if s.l.acquire(blocking=False):
                try:
                    if s.p and s.p.poll() is None and time.time()-s.t>45:s.p.stdin.close();s.p.wait(20);s.p=None
                except Exception:pass
                finally:s.l.release()
    def start(s):
        s.p=subprocess.Popen([os.environ.get('NT_SAM_PYTHON',sys.executable),'-I',os.path.join(D,'worker.py')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=open(os.path.join(WK,'worker.log'),'w'),text=True,bufsize=1)
        while True:
            r=s.p.stdout.readline()
            if not r:raise RuntimeError('worker did not start')
            if r.startswith('READY'):return
    def ask(s,**j):
        with s.l:
            if s.p is None or s.p.poll() is not None:s.start()
            j['out']=os.path.join(WK,f'r{next(s.c)}.npz');s.p.stdin.write(json.dumps(j)+'\n');s.p.stdin.flush();r=s.p.stdout.readline()
            if not r.startswith('OK'):raise RuntimeError(r or 'worker stopped')
            z=np.load(j['out']);o=(z['m'],z['q']);z.close();os.remove(j['out']);s.t=time.time();return o
sam=Sam();JOBS={}
def skin(im):
    y=cv2.cvtColor(im,cv2.COLOR_BGR2YCrCb).astype(int);return((y[...,1]>136)&(y[...,1]<178)&(y[...,2]>85)&(y[...,2]<130))
def refine(J,tip,base,width=None): # tip, base (image px) -> fitted nail, or None
    im=J['bgr'];H,W=im.shape[:2];T,B=np.array(tip,float),np.array(base,float);L=np.hypot(*(T-B))
    if L<8:return None
    C=(T+B)/2;r=max(L,width or 0)*1.25;box=[int(max(0,C[0]-r)),int(max(0,C[1]-r)),int(min(W,C[0]+r)),int(min(H,C[1]+r))];o=np.array(box[:2]);ax=(T-B)/L;nr=np.array([-ax[1],ax[0]]);t,b,c=T-o,B-o,C-o
    ok=lambda p:[float(np.clip(p[0],0,box[2]-box[0]-1)),float(np.clip(p[1],0,box[3]-box[1]-1))]
    def measure(m):
        q=np.argwhere(m)[:,::-1]-c;u=q@ax;v=(q@nr)[np.abs(u)<L*.25];return np.ptp(np.percentile(v,[2,98])) if len(v)>30 else 0
    if width is None: # width: from masks prompted on the axis only; the widest believable one
        m,q=sam.ask(cmd='one',img=J['path'],box=box,pts=[ok(c),ok(c+ax*L*.27),ok(c-ax*L*.27)],labels=[1,1,1]);cand=[(q[i],measure(clean(m[i],c))) for i in range(3)];cand=[x for x in cand if .3*L<x[1]<1.15*L];width=max(cand)[1] if cand else .68*L
    w=float(width);k=np.array([t+nr*w/2,t-nr*w/2,b+nr*w/2,b-nr*w/2]);bb=[*ok(k.min(0)),*ok(k.max(0))]
    pts=[c,c+ax*L*.27,c-ax*L*.27,b-ax*L*.28,c+nr*w*.85-ax*L*.1,c-nr*w*.85-ax*L*.1]
    m,q=sam.ask(cmd='one',img=J['path'],box=box,pts=[ok(p) for p in pts],labels=[1,1,1,0,0,0],bb=bb);best=None
    for i in np.argsort(-q)[:2]:
        g=clean(m[i],c)
        if .35*L*w<g.sum()<1.6*L*w and(best is None or q[i]>best[0]+.05):best=(q[i],g)
    sure=best is not None
    if sure:p,cost=fit(best[1],(*t,*b,w))
    else:p,cost=np.array([*c,np.arctan2(*(ax[::-1])),L,w,.05,2.3,2.6,0,0]),1. # no believable mask: a plain nail where the hint was, for hand adjustment
    p[:2]+=o;return dict(p=[float(x) for x in p],sure=bool(sure),fit=float(1-cost))
def pick(M,Q,sl,fx,fy,EL=.80,RING=.35): # which grid masks look like nails: smooth oval, skin beside it, all of a similar size
    c=[]
    for m,q in zip(M,Q):
        A=m.sum()
        if not 40<A<256*256*.07:continue
        cs,_=cv2.findContours(m.astype(np.uint8),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE);k=max(cs,key=cv2.contourArea)
        if len(k)<12:continue
        e=cv2.fitEllipse(k);em=np.zeros((256,256),np.uint8);cv2.ellipse(em,e,1,-1);el=iou(em>0,m);_,(w1,w2),_=cv2.minAreaRect((k[:,0].astype(float)*[fx,fy]).astype(np.float32));asp=max(w1,w2)/max(1,min(w1,w2));ring=(cv2.dilate(m.astype(np.uint8),np.ones((5,5),np.uint8))>0)&~m
        if el>EL and 1.05<asp<4.2 and sl[ring].mean()>RING:c.append((q*el,A,m))
    c.sort(key=lambda x:-x[0])
    def nms(c):
        kp=[]
        for _,A,m in c:
            if all((m&k).sum()/min(A,B)<.5 for B,k in kp):kp.append((A,m))
        return kp
    kp=nms(c)
    for lo,hi in((.2,3.),(.22,2.8)): # a whole finger end must not hide the nail in it: drop odd sizes, then choose again
        if kp:ar=np.median([A for A,_ in kp]);kp=nms([x for x in c if lo*ar<x[1]<hi*ar])
    return [m for _,m in kp][:12]
def points(sk,box,s): # where to ask: on and just beside the skin; thin parts (fingers) first, palm and wrist only if needed
    P=[(x,y) for y in np.arange(s/2,box[3]-box[1],s) for x in np.arange(s/2,box[2]-box[0],s)]
    if sk is None:return P,[]
    f=4;sm=cv2.resize(sk,None,fx=1/f,fy=1/f,interpolation=cv2.INTER_AREA);sm=cv2.copyMakeBorder((sm>0).astype(np.uint8),1,1,1,1,cv2.BORDER_CONSTANT);sm=cv2.morphologyEx(sm,cv2.MORPH_CLOSE,np.ones((9,9),np.uint8));R=cv2.distanceTransform(sm,cv2.DIST_L2,5);r=R.max()*.5;core=(cv2.distanceTransform((R<=r).astype(np.uint8),cv2.DIST_L2,5)<r*.9)[1:-1,1:-1];dl=cv2.dilate(sk,np.ones((int(s*1.6)|1,)*2,np.uint8));A=[];B=[]
    for p in P:
        x,y=int(p[0])+box[0],int(p[1])+box[1]
        if dl[y,x]:(B if core[min(y//f,core.shape[0]-1),min(x//f,core.shape[1]-1)] else A).append(p)
    return A,B
def find(J): # whole photo -> nails, one by one into J['nails']
    t0=time.time();im=J['bgr'];H,W=im.shape[:2]
    try:
        sk=skin(cv2.GaussianBlur(im,(0,0),max(W,H)/600)).astype(np.uint8);k=np.ones((max(3,W//150),)*2,np.uint8);sk=cv2.morphologyEx(sk,cv2.MORPH_OPEN,k);box=[0,0,W,H];has=sk.mean()>.04
        if has:
            y,x=np.nonzero(sk);a,b=np.percentile(x,[.5,99.5]),np.percentile(y,[.5,99.5]);g=max(W,H)*.06;box=[int(max(0,a[0]-g)),int(max(0,b[0]-g)),int(min(W,a[1]+g)),int(min(H,b[1]+g))]
        bw,bh=box[2]-box[0],box[3]-box[1];A,B=points(sk if has else None,box,max(bw,bh)/36);sl=skin(cv2.resize(im[box[1]:box[3],box[0]:box[2]],(256,256),interpolation=cv2.INTER_AREA));fx,fy=bw/256,bh/256
        J['msg']='爪を探しています（20〜40秒ほど）';ask=lambda P:sam.ask(cmd='grid',img=J['path'],box=box,pts=[[float(a),float(b)] for a,b in P]);M,Q=ask(A);kp=pick(M,Q,sl,fx,fy)
        if len(kp)<5 and B:J['msg']='もう少し広く探しています';m2,q2=ask(B);M,Q=np.concatenate([M,m2]),np.concatenate([Q,q2]);kp=pick(M,Q,sl,fx,fy)
        if has and kp: # a nail sits on a hand: drop finds beside small skin-coloured things (wood, boxes)
            _,lb,st,_=cv2.connectedComponentsWithStats(cv2.resize(cv2.dilate(sk,np.ones((max(3,W//100),)*2,np.uint8))[box[1]:box[3],box[0]:box[2]],(256,256),interpolation=cv2.INTER_NEAREST));big=st[1:,4].max();near=lambda m:max([st[i,4] for i in np.unique(lb[cv2.dilate(m.astype(np.uint8),np.ones((7,7),np.uint8))>0]) if i]+[0]);kp=[m for m in kp if near(m)>.12*big]
        J['t_grid']=time.time()-t0;J['total']=len(kp);J['npts']=(len(A),len(B));mid=np.array([np.nonzero(sk)[1].mean(),np.nonzero(sk)[0].mean()]) if has else np.array([W/2,H/2])
        for i,m in enumerate(kp):
            J['msg']=f'形を合わせています {i+1}/{len(kp)}';tip,base,w=axis(m,sk,box,fx,fy,mid);r=refine(J,tip,base,w)
            if J.get('stop'):return
            if r:J['nails'].append(r)
        J['msg']=''
    except Exception as e:J['msg']='自動で探せませんでした。爪の根元から先へなぞってください。';J['err']=repr(e)
    J['sec']=round(time.time()-t0,1);J['done']=True
def axis(m,sk,box,fx,fy,mid): # mask -> tip, base, width
    H,W=sk.shape;q=(np.argwhere(m)[:,::-1]+.5)*[fx,fy]+box[:2];ce=q.mean(0);_,v=np.linalg.eigh(np.cov((q-ce).T));best=None;away=(ce-mid)/max(1,np.hypot(*(ce-mid)))
    def beyond(d,L): # share of skin past one end: the finger goes on past the base, not past the tip
        p=(ce+d*L*np.linspace(.62,1.25,12)[:,None]+np.array([-d[1],d[0]])*np.linspace(-.2,.2,5)[:,None,None]*L).reshape(-1,2).astype(int);i=(p[:,0]>=0)&(p[:,1]>=0)&(p[:,0]<W)&(p[:,1]<H);return sk[p[i,1],p[i,0]].sum()/len(p)
    size=lambda e:np.ptp(np.percentile((q-ce)@e,[1,99]))*1.03
    for e in(v[:,1],v[:,0]): # the long axis; the short one only for a nearly round nail that clearly points that way
        L,w=size(e),size(np.array([-e[1],e[0]]));d=beyond(-e,L)-beyond(e,L)+.25*(away@e)
        if best is None or(L>.78*w and abs(d)>best[0]+.35):best=(abs(d),e if d>0 else -e,L,w)
    _,d,L,w=best;k=np.clip((1.75-L/max(1,w))/.5,0,1) # a short, round nail has no clear long axis: lean on the direction of the finger behind it
    if k>0:
        R=max(L,w);y0,y1,x0,x1=[int(np.clip(v,0,z)) for v,z in((ce[1]-2.4*R,H),(ce[1]+2.4*R,H),(ce[0]-2.4*R,W),(ce[0]+2.4*R,W))];yx=np.argwhere(sk[y0:y1,x0:x1])[:,::-1]+[x0,y0]-ce;r=np.hypot(yx[:,0],yx[:,1]);t=(yx@-d)/np.maximum(r,1);z=yx[(r>.9*R)&(r<2.2*R)&(t>.8)]
        if len(z)>50:
            f=-z.mean(0);f/=np.hypot(*f);d=d*(1-k)+f*k;d/=np.hypot(*d);L,w=size(d),size(np.array([-d[1],d[0]]))
    return ce+d*L/2,ce-d*L/2,w
def open_photo(raw):
    im=ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert('RGB');im.thumbnail((2016,2016),Image.LANCZOS)
    for o in JOBS.values():
        o['stop']=True
        try:os.remove(o['path'])
        except OSError:pass
    JOBS.clear();i=uuid.uuid4().hex;p=os.path.join(WK,i+'.png');im.save(p,compress_level=1);b=io.BytesIO();im.save(b,'JPEG',quality=95);J=JOBS[i]=dict(path=p,bgr=np.array(im)[...,::-1].copy(),jpg=b.getvalue(),nails=[],done=False,msg='準備中',total=0);threading.Thread(target=find,args=(J,),daemon=True).start();return dict(id=i,w=im.width,h=im.height)
class Hd(BaseHTTPRequestHandler):
    def log_message(s,*a):pass
    def send(s,b,ty='application/json',code=200):
        if not isinstance(b,bytes):b=json.dumps(b,ensure_ascii=False).encode()
        s.send_response(code);s.send_header('Content-Type',ty);s.send_header('Content-Length',str(len(b)));s.send_header('Cache-Control','no-store');s.send_header('X-Content-Type-Options','nosniff');s.end_headers();s.wfile.write(b)
    def good(s):return s.headers.get('Host') in(f'127.0.0.1:{PORT}',f'localhost:{PORT}')
    def do_GET(s):
        if not s.good():return s.send({'error':'host'},code=403)
        u=s.path.split('?')[0]
        if u in('/','/index.html'):return s.send(open(os.path.join(D,'index.html'),'rb').read(),'text/html; charset=utf-8')
        if u in('/app.js','/nailpaint.js'):return s.send(open(D+u,'rb').read(),'text/javascript; charset=utf-8')
        if u=='/samples':return s.send(samples())
        a=u.strip('/').split('/')
        if len(a)==2 and a[1] in JOBS:
            J=JOBS[a[1]]
            if a[0]=='img':return s.send(J['jpg'],'image/jpeg')
            if a[0]=='job':return s.send({k:J.get(k) for k in('nails','done','msg','total','sec','t_grid')})
        s.send({'error':'not found'},code=404)
    def do_POST(s):
        n=int(s.headers.get('Content-Length') or 0)
        if not s.good() or s.headers.get('X-NT')!='1' or n>40_000_000:return s.send({'error':'refused'},code=403)
        raw=s.rfile.read(n)
        try:
            if s.path=='/open':return s.send(open_photo(raw))
            j=json.loads(raw)
            if s.path=='/sample' and j['name'] in samples():return s.send(open_photo(open(os.path.join(SM,j['name']+'.jpg'),'rb').read()))
            if s.path=='/fit':return s.send(refine(JOBS[j['id']],j['tip'],j['base']) or {'error':'短すぎます'})
        except Exception as e:return s.send({'error':repr(e)[:200]},code=400)
        s.send({'error':'not found'},code=404)
if __name__=='__main__':
    threading.Thread(target=sam.rest,daemon=True).start();print(f'http://127.0.0.1:{PORT}/',flush=True);ThreadingHTTPServer(('127.0.0.1',PORT),Hd).serve_forever()
