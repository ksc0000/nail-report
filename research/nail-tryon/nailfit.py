# Nail template (length, widths, how round or square the tip and base are, taper, bend, tilt) fitted to the SAM 2 mask.
import numpy as np,cv2
from scipy.optimize import minimize
def outline(p,n=40): # p: cx,cy,angle,length,width,taper,tip power,base power,bend ; axis points base->tip
    cx,cy,a,L,w,tp,kt,kb,bd,sk=p;kt=np.clip(kt,1.5,7);kb=np.clip(kb,2.0,6);t=np.linspace(-1,1,n);t=np.sin(t*np.pi/2);split=-.15
    up=np.clip((t-split)/(1-split),0,1);dn=np.clip((split-t)/(1+split),0,1);h=np.where(t>split,(1-up**kt)**(1/kt),(1-dn**kb)**(1/kb))*w/2*(1-tp*(t+1)/2)
    x=t*L/2;y=bd*w*(1-t*t)*.5;X=np.r_[x,x[::-1]];Y=np.r_[y+h,(y-h)[::-1]];X=X+sk*Y*np.clip(.6-X/L,0,1);c,s=np.cos(a),np.sin(a);return np.stack([cx+X*c-Y*s,cy+X*s+Y*c],1)
def ras(poly,shape): m=np.zeros(shape,np.uint8);cv2.fillPoly(m,[np.round(poly*16).astype(np.int32)],1,shift=4);return m.astype(bool)
iou=lambda a,b:(a&b).sum()/max(1,(a|b).sum())
def clean(m,c): # the connected piece at the centre, small holes and hairs removed
    m=m.astype(np.uint8);k=max(3,int(np.sqrt(m.sum())/14)|1);e=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(k,k));m=cv2.morphologyEx(cv2.morphologyEx(m,cv2.MORPH_OPEN,e),cv2.MORPH_CLOSE,e);n,l,st,ce=cv2.connectedComponentsWithStats(m)
    if n<2:return m>0
    i=l[int(np.clip(c[1],0,m.shape[0]-1)),int(np.clip(c[0],0,m.shape[1]-1))];i=i or 1+st[1:,4].argmax();return l==i
def fit(m,h,prior=.02): # h: hint in mask coordinates
    tx,ty,bx,by,w=h;L=np.hypot(tx-bx,ty-by);k=96/max(m.shape);sm=cv2.resize(m.astype(np.float32),None,fx=k,fy=k,interpolation=cv2.INTER_AREA);H_,W_=sm.shape
    yx=np.argwhere(m);best=None;a0=np.arctan2(ty-by,tx-bx);st=[[(tx+bx)/2*k,(ty+by)/2*k,a0,L*k,w*k,0.05,2.3,2.6,0,0]]
    if len(yx)>50:
        c=yx.mean(0)[::-1];d=np.array([np.cos(a0),np.sin(a0)]);q=(yx[:,::-1]-c);u=q@d;v=q@np.array([-d[1],d[0]]);st.append([c[0]*k,c[1]*k,a0,np.ptp(np.percentile(u,[1,99]))*k*1.03,np.ptp(np.percentile(v,[2,98]))*k*1.03,.05,2.5,2.6,0,0])
    sc=np.array([2,2,.08,4,4,.12,.8,.8,.12,.2])
    def cost(z,s0):
        p=np.array(s0)+z*sc;mm=np.zeros((H_*4,W_*4),np.uint8);cv2.fillPoly(mm,[np.round((outline(p)*4)*16).astype(np.int32)],255,shift=4,lineType=cv2.LINE_AA);r=cv2.resize(mm,(W_,H_),interpolation=cv2.INTER_AREA)/255.
        i=np.minimum(r,sm).sum();u=np.maximum(r,sm).sum();return 1-i/(u+1e-6)+prior*((p[2]-a0)/.35)**2*.3+prior*(p[8]/.35)**2+prior*.5*(p[9]/.6)**2+prior*max(0,abs(p[5]-.08)-.25)*4+prior*(max(0,p[6]-5)+max(0,p[7]-4))
    for s0 in st:
        o=minimize(cost,np.zeros(10),args=(s0,),method='Powell',options=dict(maxiter=6,xtol=.02,ftol=1e-4),bounds=[(-8,8)]*10)
        if best is None or o.fun<best[0]:best=(o.fun,np.array(s0)+o.x*sc)
    p=best[1].copy();p[[0,1,3,4]]/=k;return p,best[0]
