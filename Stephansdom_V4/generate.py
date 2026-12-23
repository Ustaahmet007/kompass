"""Stephansdom V4 - print-ready 70 % model.  Needs: numpy shapely trimesh manifold3d ezdxf
Run:  python generate.py        (then check.py, render.py, slice.py)
Numbers written as  n*S  are V3 units; everything else is real millimetres."""
import numpy as np, math, csv, shutil
import trimesh as t
from manifold3d import Manifold, CrossSection, OpType
from shapely.geometry import Polygon, LineString, Point, box as B
from shapely.ops import unary_union
from shapely.geometry.polygon import orient
from shapely import affinity
from pathlib import Path

# ------------------------------------------------------------------ constants
SCALE = 0.7;  S = SCALE
MIN_ROD_R = 0.6      # tracery / spire lattice radius
MIN_RIB   = 0.8      # roof tile ribs
MIN_WALL  = 2.0      # walls, tower panels
MIN_PLATE = 2.0      # roof plates, gables (thinnest spot)
CLEAR     = 0.2      # clearance per side, ALL plug connections
REST      = 0.1      # gap below resting roof plates
FOOT      = 3.0      # every part standing on the base drops this deep into its pocket
BED       = (245, 145, 165)
PLA       = 1.24     # g/cm3
D = Path(__file__).resolve().parent

TH     = max(3*S, MIN_WALL)          # wall thickness (2.1)
PIN_D  = 3.0;  PIN_L = 4.0           # locating pins
NUB_H  = 1.0;  NUB_HOLE = 1.2        # roof nubs, measured normal to the plate
ROOF_T = max(2.6*S, MIN_PLATE+NUB_HOLE)   # 3.2: leaves MIN_PLATE above the nub holes
TW, TL = 3.0, 3.0                    # wall tongue: width, length
BOSS_D = TW+2*CLEAR+2*MIN_WALL       # depth of the thickened wall end (7.4)
BOSS_L = 5.6                         # length of it
T_MID  = BOSS_D/2                    # tongue axis measured from the outer face
SPIG   = 4.5                         # spigot height of stacked tower levels
DETAIL = 3.7*S                       # how far tower ornament sticks out of the wall face

stone=[205,191,164,255]; green=[65,85,57,255]; copper=[112,145,128,255]; gold=[185,150,55,255]
wood=[96,82,70,255]; tech=[90,130,190,255]
CLAMPLOG={}
def clamp(name, value, minimum):
    r=max(value,minimum); a=CLAMPLOG.setdefault(name,[1e9,minimum]); a[0]=min(a[0],r); return r

# ------------------------------------------------------------------ helpers
def cs(poly):
    geoms=[poly] if poly.geom_type=='Polygon' else [g for g in poly.geoms if g.geom_type=='Polygon']
    rings=[]
    for g in geoms:
        g=orient(g)          # outer ring ccw, holes cw (manifold uses the positive fill rule)
        rings.append(np.array(g.exterior.coords)[:-1]); rings += [np.array(i.coords)[:-1] for i in g.interiors]
    return CrossSection(rings)
def ext(poly,z0,z1): return cs(poly).extrude(z1-z0).translate((0,0,z0))
def U(ms): return Manifold.batch_boolean(list(ms), OP_ADD)
OP_ADD=OpType.Add
def box(x0,x1,y0,y1,z0,z1): return Manifold.cube((x1-x0,y1-y0,z1-z0)).translate((x0,y0,z0))
def place(m,o,u,v,n):
    A=np.zeros((3,4)); A[:,0]=u; A[:,1]=v; A[:,2]=n; A[:,3]=o; return m.transform(A)
def ext_yz(poly,x0,x1): return place(ext(poly,x0,x1),(0,0,0),(0,1,0),(0,0,1),(1,0,0))
def ext_xz(poly,y0,y1): return place(ext(poly,y0,y1),(0,0,0),(1,0,0),(0,0,1),(0,1,0))
def cyl(x,y,z0,z1,r,r2=None,n=32): return Manifold.cylinder(z1-z0,r,r if r2 is None else r2,n).translate((x,y,z0))
def rod(a,b,r,n=8):
    a,b=np.array(a,float),np.array(b,float); v=b-a; L=np.linalg.norm(v); e=r*.4
    T=t.geometry.align_vectors([0,0,1],v/L); m=Manifold.cylinder(L+2*e,r,r,n).translate((0,0,-e)).transform(T[:3]); return m.translate(tuple(a))
def ngon(r,n=8,rot=0.0,x=0,y=0):
    a=np.arange(n)*math.tau/n+rot; return Polygon(np.c_[x+r*np.cos(a),y+r*np.sin(a)])
def loft(p0,z0,p1,z1):
    """hull between two convex outlines"""
    return Manifold.hull_points(np.array([(*c,z0) for c in list(p0.exterior.coords)[:-1]]+[(*c,z1) for c in list(p1.exterior.coords)[:-1]]))
def taper(z0,z1,a,b,x=0,y=0,n=8,rot=math.pi/4): return loft(ngon(a,n,rot,x,y),z0,ngon(b,n,rot,x,y),z1)
def sq(h,x=0,y=0): return B(x-h,y-h,x+h,y+h)
def mirror_y(m): return m.mirror((0,1,0))
def shp(c): # CrossSection -> shapely
    out=Polygon()
    for p in c.to_polygons(): out=out.symmetric_difference(Polygon(p).buffer(0))
    return out
def footprint(m): return shp(m.slice(0.4)).simplify(0.001)
FEET=[]
def with_foot(m):
    """extend the ground outline FOOT mm down and remember it for the pocket in the base"""
    f=footprint(m); FEET.append(f); return m+ext(f,-FOOT,0.4)

# ------------------------------------------------------------------ gothic panel
def arch(w,h):
    spring=h-w*.85; ang=np.linspace(0,math.pi/3,10)
    return [(-w/2,0),(w/2,0),(w/2,spring)]+[(-w/2+w*math.cos(a),spring+w*math.sin(a)) for a in ang[1:]]+[(w/2-w*math.cos(a),spring+w*math.sin(a)) for a in ang[-2::-1]]
def window(x,z,w,h):
    hole=affinity.translate(Polygon(arch(w,h)),x,z)
    rf=clamp('Masswerk_r',.85*S,MIN_ROD_R); rt=clamp('Masswerk_r',.65*S,MIN_ROD_R)
    bars=[hole.exterior.buffer(rf,join_style=2)]; top=z+h
    three = w/4-2*rt >= 1.2           # otherwise the gaps would close: one centre mullion
    rr=w*.22; cy=top-w*.48; ring=Point(x,cy).buffer(rr,quad_segs=6).exterior.buffer(rt)
    if three:
        lines=[LineString([(x-w/4,z),(x-w/4,top)]),LineString([(x+w/4,z),(x+w/4,top)]),LineString([(x,z),(x,cy-rr)])]; bars.append(ring)
    else:
        lines=[LineString([(x,z),(x,top)])]
        if rr-rt>=1.2: bars.append(ring)
    bars += [l.buffer(rt,cap_style=2).intersection(hole) for l in lines]
    b=unary_union(bars).buffer(.25,join_style=2).buffer(-.25,join_style=2)
    ps=[b] if b.geom_type=='Polygon' else b.geoms
    return hole, unary_union([Polygon(p.exterior,[i for i in p.interiors if Polygon(i).area>.8]) for p in ps])
def panel(x0,x1,H,windows,cornices=()):
    """local: x along, y up, z = inward normal, outer face at z=0"""
    poly=B(x0,0,x1,H); bars=[]
    for w in windows: h,b=window(*w); poly=poly.difference(h); bars.append(b)
    ms=[ext(poly,0,TH)]
    if bars: ms.append(ext(unary_union(bars).intersection(B(x0,0,x1,H)),-.75,.9))
    for z in cornices: ms.append(ext(B(x0,z-S,x1,z+S),-.56,.3))
    return U(ms)

# ------------------------------------------------------------------ roof geometry (y,z section)
class Roof:
    def __init__(s,W,H,R):
        s.W,s.H,s.R=W*S,H*S,R*S; s.E=s.W+3*S; s.t=(s.R-s.H)/s.E; s.k=math.hypot(1,s.t); s.len=s.E*s.k
    def outer(s,y): return s.R-s.t*y
    def under(s,y): return s.outer(y)-ROOF_T*s.k
    def eave(s): return (s.E-ROOF_T*s.t/s.k, s.H-ROOF_T/s.k)
    def plate(s): e=s.eave(); return Polygon([(.05,s.outer(.05)),(s.E,s.H),e,(.05,s.under(.05))])
    def keepout(s):  # everything from the plate underside upwards
        e=s.eave(); return Polygon([(-1,s.under(-1)),e,(s.E,s.H),(s.E,s.H+90),(-1,s.H+90)]).buffer(REST,join_style=2)
    def band(s,y0,y1,lo,hi): return Polygon([(y0,s.under(y0)-lo),(y1,s.under(y1)-lo),(y1,s.under(y1)-hi),(y0,s.under(y0)-hi)])
RA=Roof(82,139,238); RB=Roof(72,126,211)

# ------------------------------------------------------------------ part registry
PARTS={}
def rotm(axis,deg): return t.transformations.rotation_matrix(math.radians(deg),axis)[:3,:3]
UP=np.eye(3); FLIP=rotm([1,0,0],180); XUP=rotm([0,1,0],-90); XDOWN=rotm([0,1,0],90)
def add(name,m,color,orient=UP,otext='stehend wie im Modell',support='NEIN',joins='',at=((0,0,0),),optional=False,stage=0,explode=(0,0,0)):
    PARTS[name]=dict(m=m,color=color,orient=orient,otext=otext,support=support,joins=joins,at=[tuple(a) for a in at],optional=optional,stage=stage,explode=explode)

# ------------------------------------------------------------------ tower envelopes (incl. ornament)
TOW={'10_Suedturm':(282,-99,[(0,108,66),(108,108,62),(216,102,54),(318,88,44)]),
     '13_Nordturm':(300,94,[(0,105,66),(105,105,61),(210,75,52)]),
     '15_Heidenturm_-1':(-1,-68,[(0,105,28),(105,100,26)]),
     '15_Heidenturm_1':(-1,68,[(0,105,28),(105,100,26)])}
def envelope(n,k):
    cx,cy,l=TOW[n]; h=l[k][2]*S/2+DETAIL; return cx*S-h,cx*S+h,cy*S-h,cy*S+h
def envbox(n,k,c=.3,top=None):
    a=envelope(n,k); z,H,_=TOW[n][2][k]; return box(a[0]-c,a[1]+c,a[2]-c,a[3]+c,z*S-c,(z+H)*S+c if top is None else top)
ROOFCUT=U([envbox('10_Suedturm',1),envbox('10_Suedturm',2),envbox('13_Nordturm',1),envbox('13_Nordturm',2)]+[envbox(f'15_Heidenturm_{s}',0,top=300) for s in (-1,1)])

# ------------------------------------------------------------------ 01-05 nave walls
# built for the north side (y>0); south is mirrored.   ends: 'T' tongue, 'G' groove
X_CH=535*S-TH                                     # inner face of the choir end wall
def notch(x): return 3.1 if any(abs(x-J[i])<.2 for i in (1,2,4)) else 6     # snug slot for the roof trusses
def nave_wall(x0,x1,roof,centers,butts,west,east):
    W,H=roof.W,roof.H; n=(0,-1,0)
    wins=[(c-x0,17*S,19*S,H-35*S) for c in centers]
    zc=roof.under(W)-1.3
    ms=[place(panel(0,x1-x0,H,wins,[3*S,zc]),(x0,W,0),(1,0,0),(0,0,1),n)]
    ztop=roof.eave()[1]
    for xx in butts:
        y=W+4*S
        ms += [box(xx-3.5*S,xx+3.5*S,y-6*S,y+6*S,0,H-17*S), box(xx-4.5*S,xx+4.5*S,y-6*S,y+7.5*S,0,12*S),
               loft(sq(3.54*S,xx,y),H-17*S,sq(.6,xx,y),ztop)]
    # roof seat: 45 deg corbel all along the inside
    yi=W-7.1; zn=roof.under(yi)-2.0
    ms.append(ext_yz(Polygon([(W-1,zn-6.1),(yi,zn),(yi,H+15),(W-1,H+15)]),x0+notch(x0),x1-notch(x1)))
    zb=H-5
    for a,b in ((x0,x0+BOSS_L),(x1-BOSS_L,x1)): ms.append(box(a,b,W-BOSS_D,W-.1,0,zb))
    # LED rail brackets (hook slot) under the window sill
    mid=(x0+x1)/2
    if x1-x0>55:
        for xx in (mid-14,mid+14):
            ms.append(ext_yz(Polygon([(W-TH+.5,0),(W-TH-4.4,0),(W-TH-4.4,6),(W-TH-2.4,6),(W-TH-2.4,2.5),(W-TH+.5,2.5)]),xx-4,xx+4))
    m=U(ms)^box(x0,x1,0,200,0,300)
    m-=ext_yz(roof.keepout(),x0-1,x1+1)
    # nubs for the roof plate
    e=9 if x1-x0<40 else 14
    for xx in (x0+e,x1-e): m+=cyl(xx,W-3.6,roof.under(W-3.6)-2.5,H+12,PIN_D/2)-ext_yz(roof.keepout().buffer(0).union(B(-5,H+30,W+5,H+99)),x0-1,x1+1).translate((0,0,REST*roof.k+NUB_H*roof.k)); NUBS.append((roof,xx))
    y=W-T_MID
    def groove(a,b): return box(a,b,y-TW/2-CLEAR,y+TW/2+CLEAR,-5,zb+20)
    if west=='G': m-=groove(x0-1,x0+TL+2*CLEAR)
    if east=='G': m-=groove(x1-TL-2*CLEAR,x1+1)
    if east=='T': m+=box(x1-1,x1+TL,y-TW/2,y+TW/2,0,zb-1)
    return m
NUBS=[]; NUBPOS={}
g=.1
eS=envelope('10_Suedturm',0); eN=envelope('13_Nordturm',0); eH=envelope('15_Heidenturm_1',0)
J=[0,105*S,210*S,315*S,420*S,535*S]
def bays(i): L=(J[i+1]-J[i]); return [J[i]+L*(j+.5)/3 for j in range(3)]
def butt(i): L=J[i+1]-J[i]; return [J[i]+2*S,J[i]+L/3,J[i]+2*L/3,J[i+1]-2*S]
WALLRANGE={}
for s,side in ((1,'Nord'),(-1,'Sued')):
    for i in range(5):
        roof=RA if i<3 else RB; x0,x1=J[i]+g,J[i+1]-g; west,east='G','T'
        if i==0: x0=eH[1]+CLEAR
        if i==2: x1=(eN if s==1 else eS)[0]-CLEAR; east='G'
        if i==3: x0=(eN if s==1 else eS)[1]+CLEAR
        if i==4: x1=X_CH-CLEAR; east='G'
        cen=[]
        for c in bays(i):
            c2=min(max(c,x0+BOSS_L+9.5*S+.2),x1-BOSS_L-9.5*S-.2)
            if abs(c2-c)<4.5*S: cen.append(c2)         # window hidden behind a tower: dropped
        bt=[b for b in butt(i) if x0-.2<b-3.5*S+2 and b+3.5*S-2<x1+.2 and not(i==0 and b<x0+9*S) and not (i==2 and b>x1-5*S) and not (i==3 and b<x0+5*S)]
        NUBS.clear(); m=nave_wall(x0,x1,roof,cen,bt,west,east); NUBPOS[(i,s)]=[n[1] for n in NUBS]; WALLRANGE[(i,s)]=(x0,x1)
        if s==-1: m=mirror_y(m)
        nb=lambda k:f'{k:02d}_Wand_{side}'
        tow='10_Suedturm_1' if s==-1 else '13_Nordturm_1'
        l=[f'15_Heidenturm_{s}_1',nb(1),nb(2),tow,nb(4)][i]; r=[nb(2),nb(3),tow,nb(5),f'07_Chorabschluss_{s}'][i]
        add(nb(i+1),with_foot(m),stone,joins=f'21_Sockel (Tasche) / {l} + {r} (Nut-Feder) / 08_Dach_{i+1}_{s} (Noppen)',stage=30,explode=(0,s*70,40))

# ------------------------------------------------------------------ 06/07 end walls, 09 gables.  local d = depth inwards
def to_x(m,west):  # local (d,y,z) -> world
    return m if west else m.mirror((1,0,0)).translate((535*S,0,0))
def endwall(ye,H,wins,portal,s,outer):
    """half y 0..ye (north); s=-1 half gets mirrored and carries the tongue at y=0"""
    ms=[place(panel(g,ye,H,wins,[3*S,H-3*S]),(0,0,0),(0,1,0),(0,0,1),(1,0,0))]
    if portal:
        for w,dep in ((36,3.2),(30,2.3),(24,1.4)):  # stepped portal, one step per V3 arch
            a=Polygon(arch(w*S,37*S)); b=Polygon(arch((w-6)*S,(37-3)*S)) ; ms.append(ext_yz(a.difference(b).intersection(B(g,0,ye,H)),-dep*S,.3))
        for off in (5,13,28):
            y=max(off*S,g+1.06); z0,z1,p=51*S,129*S,2.7*S
            ms.append(place(ext(Polygon([(.3,z0-p),(-p,z0),(-p,z1),(.3,z1+p)]),y-1.05,y+1.05),(0,0,0),(1,0,0),(0,0,1),(0,1,0)))
    ms.append(box(.1,BOSS_D,g,g+BOSS_L,0,H))
    ms.append(ext_xz(Polygon([(.5,H-11),(9,H-2.5),(9,H),(.5,H)]),g,33))    # shelf for gable
    for y in (10.5,27): ms.append(cyl(5.1,y,H-1,H+PIN_L,PIN_D/2))
    c=T_MID; m=None
    if outer=='G': ms.append(box(.1,BOSS_D,ye-BOSS_L,ye,0,H))
    if outer=='T': ms.append(box(1,TH+TL,ye-T_MID-TW/2,ye-T_MID+TW/2,0,H-8))
    if s==-1: ms.append(box(c-TW/2,c+TW/2,-TL,g+1,0,H-1))
    m=U(ms)
    if s==1: m-=box(c-TW/2-CLEAR,c+TW/2+CLEAR,-1,g+TL+CLEAR+.1,-5,H+9)
    if outer=='G': m-=box(c-TW/2-CLEAR,c+TW/2+CLEAR,ye-TL-2*CLEAR,ye+1,-5,H+9)
    return mirror_y(m) if s==-1 else m
def keypoly(cx,cy,w=8,L=6,flare=2.2,grow=0.0):
    """dovetail pointing to -x from (cx,cy)"""
    return Polygon([(cx+1,cy-w/2),(cx,cy-w/2),(cx-L,cy-w/2-flare),(cx-L,cy+w/2+flare),(cx,cy+w/2),(cx+1,cy+w/2)]).buffer(grow,join_style=2)
def gable(ye,roof,s):
    H=roof.H; o=Polygon([(g,H),(ye,H),(ye,roof.outer(ye)),(g,roof.outer(g))])
    lim=B(-20,H,ye,H+99).difference(roof.keepout()).difference(B(-20,H,0,H+99)).union(B(-20,H,0,roof.under(0)-REST))
    ms=[ext_yz(o,0,TH), ext_yz(roof.band(g,ye,REST,REST+4*roof.k).intersection(lim),TH-.5,TH+4),
        ext_yz(B(g,H,33,H+7).intersection(lim),TH-.5,8.8), ext_yz(B(g,H+24,14,H+44).intersection(lim),TH-.5,TH+4)]
    m=U(ms)
    for y in (10.5,27): m-=cyl(5.1,y,H-1,H+PIN_L+.4,PIN_D/2+CLEAR)
    key=lambda gr: affinity.rotate(keypoly(0,0,grow=gr),0,origin=(0,0))
    if s==1:    # north half carries the dovetail towards -y
        m+=ext_yz(affinity.translate(key(0),0,H+34),0,TH+4)
        return m
    m=mirror_y(m); return m-ext_yz(affinity.translate(key(CLEAR),0,H+34),-1,TH+5)
yw=eH[2]-CLEAR
for s in (-1,1):
    m=to_x(endwall(yw,RA.H,[],True,s,'G'),True)
    add(f'06_Westfassade_{s}',with_foot(m),stone,joins=f'21_Sockel (Tasche) / 06_Westfassade_{-s} + 15_Heidenturm_{s}_1 (Nut-Feder) / 09_Giebel_West_{s} (2 Stifte)',stage=31,explode=(-60,s*12,40))
    m=to_x(endwall(RB.W,RB.H,[(36*S,12*S,26*S,100*S)],False,s,'T'),False)
    add(f'07_Chorabschluss_{s}',with_foot(m),stone,joins=f'21_Sockel (Tasche) / 07_Chorabschluss_{-s} + 05_Wand (Nut-Feder) / 09_Giebel_Ost_{s} (2 Stifte)',stage=31,explode=(60,s*12,40))
    for lab,west,roof,ye in (('West',True,RA,yw),('Ost',False,RB,RB.W)):
        add(f'09_Giebel_{lab}_{s}',to_x(gable(ye,roof,s),west),stone,XUP if west else XDOWN,'liegend, Aussenseite unten',
            joins=f'{"06_Westfassade" if west else "07_Chorabschluss"}_{s} (2 Stifte) / 09_Giebel_{lab}_{-s} (Schwalbenschwanz)',stage=50,explode=((-60 if west else 60),s*12,100))

# ------------------------------------------------------------------ 08 roof plates, 19 trusses
def roofplate(x0,x1,roof,nubs):
    m=ext_yz(roof.plate(),x0,x1); L=x1-x0; rib=clamp('Dachrippe_b',.55*S,MIN_RIB); lines=[]
    qs=np.arange(2*S,roof.len-.5,4*S)
    for j,q in enumerate(qs):
        lines.append(B(0,q-rib/2,L,q+rib/2))
        if j: lines += [B(x-rib/2,q-4*S,x+rib/2,q) for x in np.arange((2+(j%2)*4)*S,L-.5,8*S)]
    r=ext(unary_union(lines).intersection(B(0,1,L,roof.len)),-.3,.6)
    a=1/roof.k; b=roof.t/roof.k
    m+=place(r,(x0,0,roof.R),(1,0,0),(0,a,-b),(0,b,a))^box(x0,x1,.05,200,0,300)
    sh=NUB_HOLE*roof.k
    low=ext_yz(Polygon([(0,roof.under(0)-20),(roof.E+5,roof.under(roof.E+5)-20),(roof.E+5,roof.under(roof.E+5)+sh),(0,roof.under(0)+sh)]),x0-1,x1+1)
    for x in nubs: m-=cyl(x,roof.W-3.6,roof.H-20,roof.H+30,PIN_D/2+CLEAR)^low
    return m
# ---- the two coats of arms on the north side of the choir roof (City of Vienna, Republic of Austria)
WAPPEN={}
def ln(*p,w=1.1): return LineString(p).buffer(w,quad_segs=3)
def both(p): return unary_union([p,affinity.scale(p,-1,1,origin=(0,0))])
def heater(w,h,x=0,y=0):   # shield outline, centred
    a=[(-w/2,h/2),(w/2,h/2),(w/2,-h*.08),(w*.36,-h*.29),(w*.2,-h*.42),(0,-h/2)]; return affinity.translate(Polygon(a+[(-p,q) for p,q in a[4:1:-1]]),x,y)
def eagle(republic):
    wing=unary_union([ln((2,4),(7,10.5),(13,13.5),w=1.5)]+[ln(a,b,w=1.0) for a,b in (((13,13.5),(17.4,9.6)),((12,12.5),(17.2,5.0)),((10.5,12),(15.4,.4)),((8.6,11),(12.8,-2.9)),((6.6,9.5),(9.8,-4.6)),((4.4,7),(6.7,-5.4)))])
    leg=unary_union([ln((2.5,-6),(8,-9.4)),ln((8,-9.4),(10.8,-9.0),w=.7),ln((8,-9.4),(10.4,-11.4),w=.7),ln((8,-9.4),(8,-12.2),w=.7)])
    tail=unary_union([ln((0,-6),(0,-17.5)),ln((0,-7),(3.6,-16.8)),ln((0,-8),(6.4,-14.6),w=.9)])
    ps=[both(wing),both(leg),both(tail),affinity.scale(Point(0,0).buffer(1),5.6,8.5),ln((0,6),(0,12.6),w=2.0),Point(0,13).buffer(2.6),Polygon([(-1.5,14.6),(-5.4,12.9),(-1.5,11.6)])]
    if republic:   # mural crown, sickle (viewer's left), hammer (viewer's right)
        ps += [B(-2.8,15,2.8,16.8),*[B(x-.6,16.7,x+.6,18.2) for x in (-2.2,0,2.2)]]
        ps += [ln((10.2,-13.6),(10.2,-5.6),w=.6),B(8.3,-6.6,12.1,-4.4)]
        arc=[(-12.4+3.0*math.cos(q),-7.2+3.0*math.sin(q)) for q in np.linspace(-2.0,2.2,12)]; ps += [ln(*arc,w=.65),ln((-10.0,-9.4),arc[0],(-13.9,-12.6),w=.65)]
    return unary_union(ps).buffer(.2).buffer(-.2)
def coat(m,name,roof,xc,republic):
    a,b=1/roof.k,roof.t/roof.k; q=39.; o=(xc,a*q,roof.R-b*q)
    put=lambda p,z0,z1: place(ext(p,z0,z1),o,(-1,0,0),(0,-a,b),(0,b,a))      # u runs to -x: reads correctly from outside
    f=heater(43,49,0,-1.5); sh=heater(9.6,11.6,0,-.5)
    ch=B(-9,-2.0,9,1.6).intersection(sh) if republic else unary_union([B(-1.1,-9,1.1,9),B(-9,.2,9,2.4)]).intersection(sh)
    e=eagle(republic).intersection(f.buffer(-1.6))
    L=[(f,.6,[236,229,199,255]),(f.difference(f.buffer(-1.2,join_style=2)),1.4,[183,153,49,255]),(e,1.4,[25,25,25,255]),(sh,2.0,[180,30,35,255]),(ch,2.6,[240,240,235,255])]
    m=m-put(f,0,5); vis=[]
    for p,z,c in L: m+=put(p,-.3,z)
    for i,(p,z,c) in enumerate(L):
        lo=0 if i==0 else L[0][1] if i<3 else L[i-1][1] if i==4 else 1.4
        vis.append((put(p if i!=2 else e.difference(sh),lo if i!=3 else .6,z),c))
    WAPPEN[name]=(vis,put(f,0,5)); return m
rx=[(TH+.1,J[1]-g),(J[1]+g,J[2]-g),(J[2]+g,J[3]),(J[3]+g,J[4]-g),(J[4]+g,535*S-TH-.1)]
for i in range(5):
    roof=RA if i<3 else RB
    for s in (-1,1):
        m=roofplate(*rx[i],roof,NUBPOS[(i,s)])
        if s==-1: m=mirror_y(m)
        m-=ROOFCUT; a=math.degrees(math.atan(roof.t))
        if s==1 and i==3: m=coat(m,'08_Dach_4_1',roof,264.,True)
        if s==1 and i==4: m=coat(m,'08_Dach_5_1',roof,333.,False)
        add(f'08_Dach_{i+1}_{s}',m,green,rotm([1,0,0],s*a),'liegend, Ziegelseite oben',joins=f'{i+1:02d}_Wand_{"Nord" if s==1 else "Sued"} (2 Noppen, NICHT kleben)',stage=60,explode=(0,s*60,120))
def truss(xj,roof):
    y=roof.W-TH-.3; z=roof.H-5; p=Polygon([(-y,z),(y,z),(y,roof.under(y)-REST),(0,roof.under(0)-REST),(-y,roof.under(y)-REST)])
    return ext_yz(p.difference(p.buffer(-5,join_style=2)),xj-3,xj+3)
for k,(xj,roof) in enumerate(((J[1],RA),(J[2],RA),(J[4],RB))):
    w=[1,2,4][k]; add(f'19_Dachbinder_{k+1}',truss(xj,roof),stone,XUP,'liegend',joins=f'{w:02d}_/{w+1:02d}_Wand Nord+Sued (liegt auf Wandpfeilern) / 08_Dach_{w}, {w+1}',stage=45,explode=(0,0,80))
def crossing():
    y=39.4; xj=J[3]; top=RA.under(y)-REST
    p=Polygon([(-y,0),(y,0),(y,top),(0,RA.under(0)-REST),(-y,top)]).difference(affinity.translate(Polygon(arch(60,104)),0,-1))
    rail=RB.band(0,y,REST,REST+4*RB.k); rail=unary_union([rail,affinity.scale(rail,-1,1,origin=(0,0))])
    return ext_yz(p,xj-3.5,xj)+ext_yz(rail,xj-.5,xj+4)
add('19_Vierungsbogen',with_foot(crossing()),stone,XUP,'liegend',joins='21_Sockel (Tasche) / 08_Dach_3, 08_Dach_4 (Auflage)',stage=45,explode=(0,0,40))

# ------------------------------------------------------------------ 10/13/15 tower levels
def level(cx,cy,z0,H,w,top,foot,links=()):
    """top = (opening polygon, spigot polygon) in tower-centred coordinates"""
    half=w/2; ms=[]; big=w>=37*S
    ww=w*.29; wins=[(w*.29,8*S,ww,H-19*S),(w*.71,8*S,ww,H-19*S)] if big else [(w/2,7*S,w*.48,H-16*S)]
    pan=[panel(0,w,H,wins)]
    for zz in (3*S,H-4*S,H*.63):               # cornices, chamfered below
        a,b,p=zz-1.3*S,zz+1.3*S,1.9*S; b=min(b,H); lo=max(a-p,0)
        pan.append(place(ext(Polygon([(1.15,lo),(-.25,lo),(-p,a),(-p,b),(1.15,b)]),-p+.2,w+p-.2),(0,0,0),(0,0,1),(0,1,0),(1,0,0)))
    for wx,wz,wi,wh in wins:                    # raised gable with crockets
        a,c,b=(wx-wi*.67,H*.65),(wx,H-5*S),(wx+wi*.67,H*.65); r=clamp('Wimperg_r',1.15*S,MIN_ROD_R)
        k_=(c[1]-a[1])/(c[0]-a[0]); lo=(a[0]-3/k_,a[1]-3),(b[0]+3/k_,b[1]-3)
        ge=[LineString([lo[0],c,lo[1]]).buffer(r,join_style=2)]
        for e,sg in ((a,1),(b,-1)):
            for f in (.25,.5,.75):
                q=np.array(e)+(np.array(c)-np.array(e))*f; d=np.array(c)-np.array(e); nn=np.array([-d[1],d[0]])*sg/np.linalg.norm(d); q=q+nn*r; ge.append(B(q[0]-.65,q[1]-.75,q[0]+.65,q[1]+.75))
        pan.append(ext(unary_union(ge).intersection(B(-9,H*.63,w+9,H-5*S+r*.6)),-3.15*S,.3))
    for xx in (2*S,w-2*S): pan.append(ext(B(xx-1.75*S,0,xx+1.75*S,H-6*S),-3.7*S,.2))
    P=U(pan); out=[]
    for k in range(4):
        a=k*math.pi/2; c,s_=round(math.cos(a)),round(math.sin(a)); u=np.array([c,s_,0.]); inn=np.array([-s_,c,0.])
        out.append(place(P,-u*half-inn*half,u,(0,0,1),inn))
    for sx in (-1,1):
        for sy in (-1,1):
            x,y=sx*(half-2*S),sy*(half-2*S); out += [box(x-2.5*S,x+2.5*S,y-2.5*S,y+2.5*S,0,H),loft(sq(3.18*S,x,y),H-18*S,sq(.65,x,y),H)]
    inner=half-TH; out=[U(out)-ext(sq(inner),-1,H+1)]; hole,spig=top; bx=hole.bounds[2]; c=np.array(hole.exterior.coords)
    rise=max(inner-bx, inner*math.sqrt(2)-np.max(np.hypot(c[:,0],c[:,1]))); zc=H-1.6-rise
    deck=ext(sq(inner+.6),zc,H)-loft(sq(inner),zc,hole,H-1.6)-ext(hole,H-1.7,H+1); out.append(deck)
    m=U(out)^box(-half-9,half+9,-half-9,half+9,0,H)
    m+=ext(spig,H-1,H+SPIG)
    m=m.translate((cx,cy,z0))
    for l in links: m+=l
    return with_foot(m) if foot else m
def ringtop(outer,b): return sq(b),sq(outer).difference(sq(b))
def lugtop(outer):   # Heidentuerme: too narrow for a ring with a 12 mm core -> four corner lugs
    c=Point(0,0).buffer(6.1,quad_segs=8); r=sq(outer)
    lug=unary_union([B(min(a*3.8,a*9),min(b*3.8,b*9),max(a*3.8,a*9),max(b*3.8,b*9)) for a in (-1,1) for b in (-1,1)])
    return c,r.intersection(lug).difference(c.buffer(.01))
def link_x(xf,xe,W,s,zt):   # tower face xf -> envelope plane xe -> tongue
    d=1 if xe>xf else -1; y0,y1=sorted((s*(W-BOSS_D),s*W)); yc=s*(W-T_MID); a=[xf-d,xe]; b=[xe-d,xe+d*TL]
    return box(min(a),max(a),y0,y1,0,zt)+box(min(b),max(b),yc-TW/2,yc+TW/2,0,zt)
HAUBE_SP=10.4; HELM_SP=8.0
for n,(cx,cy,lv) in TOW.items():
    cx*=S; cy*=S
    for j,(z,H,w) in enumerate(lv):
        links=[]; e=envelope(n,0); f=w*S/2; zt=H*S-3
        if j==0:
            if n=='10_Suedturm': links=[link_x(cx-f,e[0],RA.W,-1,zt),link_x(cx+f,e[1],RB.W,-1,zt)]; jt='03_/04_Wand_Sued (Feder)'
            elif n=='13_Nordturm': links=[link_x(cx-f,e[0],RA.W,1,zt),link_x(cx+f,e[1],RB.W,1,zt)]; jt='03_/04_Wand_Nord (Feder)'
            else:
                s=1 if cy>0 else -1; yf=cy-s*f; ye=s*eH[2]; q=[yf+s,ye]; q2=[ye+s,ye-s*TL]
                links=[link_x(cx+f,e[1],RA.W,s,zt),box(.0,BOSS_D,min(q),max(q),0,zt)+box(T_MID-TW/2,T_MID+TW/2,min(q2),max(q2),0,zt)]; jt=f'01_Wand + 06_Westfassade_{s} (Feder)'
        if n[:2]=='15': tp=lugtop(26*S/2-TH-CLEAR)
        elif j+1<len(lv): o=lv[j+1][2]*S/2-TH-CLEAR; tp=ringtop(o,o-MIN_WALL-.2)
        elif n[:2]=='10': tp=ringtop(HELM_SP,HELM_SP-2)
        else: tp=ringtop(HAUBE_SP,HAUBE_SP-2)
        nxt=f'{n}_{j+2}' if j+1<len(lv) else {'10':'11_Suedturm_Helm_1','13':'14_Nordturm_Haube','15':f'16_Heidenturm_Dach_{n[14:]}'}[n[:2]]
        jo=(f'21_Sockel (Tasche) / {jt}' if j==0 else f'{n}_{j} (Steckring)')+f' / {nxt} (Steckring oben)'
        add(f'{n}_{j+1}',level(cx,cy,z*S,H*S,w*S,tp,j==0,links),stone,joins=jo,stage=20 if j==0 else 52+j,explode=(0 if n[:2]!='15' else -45,(-1 if cy<0 else 1)*70,j*35+40))

# ------------------------------------------------------------------ 11/12 spire
cx,cy=282*S,-99*S
SEC=[(406,480,24,18),(480,555,18,11),(555,630,11,4.8),(630,666,4.8,1.75)]
sock=[]   # (outer r, hole r, spigot r, core r) at the joint above section j ; octagonal = self indexing
for r1 in (18*S,11*S): ro=r1+.8; R=ro-2.3; sock.append((ro,R,R-.22,R-2.4))
sock.append((4.6,2.1,1.88,0))
SPH=[SPIG,SPIG,3.0]
for j,(z0,z1,r0,r1) in enumerate(SEC):
    z0,z1,r0,r1=[v*S for v in (z0,z1,r0,r1)]; ms=[]; N=8; h=z1-z0; O=lambda r:ngon(r,8)
    P=lambda ang,f:((r0+(r1-r0)*f)*math.cos(ang),(r0+(r1-r0)*f)*math.sin(ang),z0+h*f)
    rr=clamp('Helm_r',max(1.05*S,r0*.065),MIN_ROD_R); rg=clamp('Helm_r',1.05*S,MIN_ROD_R); rx_=clamp('Helm_r',.8*S,MIN_ROD_R)
    if j<3:
        for k in range(N):
            a,b=k*math.tau/N,(k+1)*math.tau/N; ms.append(rod(P(a,0),P(a,1),rr))
            for f in (0,.33,.66,1): ms.append(rod(P(a,f),P(b,f),rg))
            for f in (0,.33,.66):
                if (r0+(r1-r0)*f)*.765<4: continue          # lattice would close up
                for ang in (a,b): ms.append(rod(P(ang,f),P((a+b)/2,f+.33),rx_))
            if j<2: ms.append(loft(affinity.translate(sq(2.1*S),r0*math.cos(a),r0*math.sin(a)),z0,affinity.translate(sq(.6),r0*math.cos(a)*.985,r0*math.sin(a)*.985),z0+24*S))
        ro,R,sp,core=sock[j]; fr=1-(r1+.5-core+1.6)/h
        rin=lambda z:r0+(r1-r0)*(z-z0)/h
        zc=z1-1.6-(r1-core); cone=loft(O(rin(zc)+.5),zc,O(ro),z1)
        cut=loft(O(rin(zc)-.9),zc,O(max(core,.05)),z1-1.6)
        ms.append(cone-cut-(ext(O(core),z1-2,z1+9) if core else Manifold()))
        ms=[U(ms)^box(-40,40,-40,40,z0,z1),ext(O(sp).difference(O(core)) if core else O(sp),z1-1,z1+SPH[j])]
    else:
        ms.append(loft(O(4.6),z0,O(1.5),z1))
        for k in range(N): a=k*math.tau/N; ms.append(rod((4.3*math.cos(a),4.3*math.sin(a),z0+.3),(1.3*math.cos(a),1.3*math.sin(a),z1-.5),rg))
        ms.append(cyl(0,0,z1-1,z1+2.6,.9,n=16))
    if j==0: ms.append(ext(O(r0+1),z0,z0+2.4))
    elif j<3: ms.append(ext(O(sock[j-1][0]),z0,z0+2.4))
    m=U(ms)
    if j==0: m-=ext(sq(HELM_SP+CLEAR),z0-9,z0+2.5)
    else:
        m-=ext(O(sock[j-1][1]),z0-9,z0+SPH[j-1]+.2)
        if j==2: m-=ext(O(sock[1][1]),z0-9,z0+SPH[1]+.2)
    m=(m^box(-40,40,-40,40,z0,z1+9)).translate((cx,cy,0))
    lo='10_Suedturm_4' if j==0 else f'11_Suedturm_Helm_{j}'; up=f'11_Suedturm_Helm_{j+2}' if j<3 else '12_Turmkreuz (Zapfen)'
    add(f'11_Suedturm_Helm_{j+1}',m,stone,support='JA' if j<3 else 'NEIN',joins=f'{lo} (Steckring) / {up}',stage=70+j,explode=(0,-70,180+j*25))
def cross():
    z=666*S; k=loft(ngon(2.6,16),0,ngon(3.1,16),1.2)+loft(ngon(3.1,16),1.2,ngon(3.1,16),3.0)+loft(ngon(3.1,16),3.0,ngon(1.6,16),4.6)
    k-=cyl(0,0,-1,2.9,.9+CLEAR,n=16)
    top=682*S-z; y=8.3
    p=unary_union([B(-.85,4,.85,top),Polygon([(-.6,y-2.1),(.6,y-2.1),(2.9,y+.2),(2.9,y+1),(-2.9,y+1),(-2.9,y+.2)])])
    return (k+ext_xz(p,-.85,.85)).translate((cx,cy,z))
add('12_Turmkreuz',cross(),gold,joins='11_Suedturm_Helm_4 (Zapfen, kleben)',stage=74,explode=(0,-70,275))

# ------------------------------------------------------------------ 14/16 tower caps (hollow)
x,y=300*S,94*S; O=lambda r:ngon(r,8,math.pi/4)
z=[v*S for v in (285,292,310,323,335)]
m=U([loft(O(27*S),z[0],O(26*S),z[1]),loft(O(26*S),z[1],O(17*S),z[2]),loft(O(17*S),z[2],O(4*S),z[3]),cyl(0,0,z[3]-1,z[4],max(1.4*S,MIN_ROD_R),n=12)])
b=z[0]+5; m-=ext(sq(HAUBE_SP+CLEAR),z[0]-1,b+.1)
m-=loft(O(HAUBE_SP+CLEAR+4),b,O(17*S-3),z[2]-.5)+loft(O(17*S-3),z[2]-.6,O(.3),z[2]-.5+17*S-3.4)
add('14_Nordturm_Haube',m.translate((x,y,0)),copper,joins='13_Nordturm_3 (Steckring)',stage=60,explode=(0,70,150))
for s in (-1,1):
    x,y=-1*S,s*68*S; z=[v*S for v in (205,214,265,270)]; p=26*S/2-TH
    m=U([loft(O(18*S),z[0],O(18*S),z[1]),loft(O(17*S),z[1],O(2*S),z[2]),cyl(0,0,z[2]-1,z[3],max(1.1*S,MIN_ROD_R),n=12)])
    m-=ext(sq(p),z[0]-1,z[0]+SPIG+.2)+loft(sq(p),z[0]+SPIG+.1,sq(.05),z[0]+SPIG+.2+p*1.45)
    add(f'16_Heidenturm_Dach_{s}',m.translate((x,y,0)),stone,joins=f'15_Heidenturm_{s}_2 (Ecknocken)',stage=60,explode=(-45,s*70,130))

# ------------------------------------------------------------------ 17/18 chapels (local d = away from nave, mirrored for south)
CHAP=[]
for j,(x,base,L,W,s) in enumerate([(178,82,65,21,-1),(385,72,70,22,1),(470,72,55,22,-1)]):   # chapel 1 moved -14 (V3 hit the tower)
    x,L,W=x*S,L*S,W*S; y0=(base+13.5)*S; H=35*S; dz=12*S; sl=dz/W; k=math.hypot(1,sl); CHAP.append((x+L/2,s*(y0+W/2)))
    nw=int((L-12)//8); wins=[(6+(L-12)*(i+.5)/nw,6*S,9*S,23*S) for i in range(nw)]
    lin=lambda d:H+(W-d)*sl
    ms=[place(panel(0,L,H,wins,[3*S,H-3*S]),(0,W,0),(1,0,0),(0,0,1),(0,-1,0))]
    e=Polygon([(0,0),(W,0),(W,H),(0,lin(0))]); ms += [ext_yz(e,0,TH),ext_yz(e,L-TH,L)]
    for a in (0,L-5.5):
        for d in (0,W-5.5): ms.append(ext_yz(Polygon([(d,0),(d+5.5,0),(d+5.5,lin(d+5.5)),(d,lin(d))]),a,a+5.5))
    pts=[(a,d) for a in (2.9,L-2.9) for d in (2.9,W-2.9)]
    cap=lambda h:ext_yz(Polygon([(-5,0),(W+5,0),(W+5,lin(W+5)+h*k),(-5,lin(-5)+h*k)]),-5,L+5)
    m=U(ms); 
    for a,d in pts: m+=cyl(a,d,H-6,H+30,PIN_D/2)^cap(NUB_H)
    ov=.7; r=ext_yz(Polygon([(-ov,lin(-ov)),(W+ov,lin(W+ov)),(W+ov,lin(W+ov)+ROOF_T*k),(-ov,lin(-ov)+ROOF_T*k)]),-ov,L+ov)
    for a,d in pts: r-=cyl(a,d,0,H+40,PIN_D/2+CLEAR)^cap(NUB_HOLE)
    f=lambda q:(q if s==1 else mirror_y(q)).translate((x,s*y0,0))
    add(f'17_Kapelle_{j+1}',with_foot(f(m)),stone,joins=f'21_Sockel (Tasche) / 18_Kapellendach_{j+1} (4 Noppen)',stage=40,explode=(0,s*110,25))
    add(f'18_Kapellendach_{j+1}',f(r),copper,rotm([1,0,0],s*math.degrees(math.atan(sl))),'liegend, Unterseite unten',joins=f'17_Kapelle_{j+1} (4 Noppen, kleben)',stage=41,explode=(0,s*110,55))

# ------------------------------------------------------------------ 21 base, 22 lids
X0,X1,Y0,Y1=-36,398,-117.25,113.75; XM,YM=163.,-1.75; PT=5.0; CH=37.0; LID=3.0; SW=3.0
zP,zL,zB=-PT,-PT-CH,-PT-CH-LID
sT=(282*S,-99*S); nT=(300*S,94*S); hT=[(-1*S,-68*S),(-1*S,68*S)]
NAVE=[(60,20),(125,20),(270,20),(335,20)]
CABLE=[sT,nT,*hT,*NAVE,*CHAP]
NFC=(60,-91); SPK=(60,91); MIC=(320,91); ESP=(235,-95); BAT=(335,-30); USBY,SWY=-60,-85; ZR=-22
BOSS={1:[(-26,-107),(-26,-10),(154,-107),(154,-10),(98,-107),(64,-10)],2:[(172,-107),(172,-10),(388,-107),(388,-10),(280,-107),(280,-10)],
      3:[(-26,103),(-26,7),(154,103),(154,7),(98,103),(64,7)],4:[(172,103),(172,7),(388,103),(388,7),(280,103),(280,7)]}
RECT={1:(X0,XM,Y0,YM),2:(XM,X1,Y0,YM),3:(X0,XM,YM,Y1),4:(XM,X1,YM,Y1)}
pockets=unary_union([f.buffer(CLEAR,join_style=2) for f in FEET]).buffer(.6,join_style=2).buffer(-.6,join_style=2)
pockets=unary_union([pockets,sq(6.2,*sT),sq(6.2,*nT)]+[sq(4.2,*h) for h in hT])
def frame4(c,w,h,z,arm=8,th=2.0):
    """four corner angles holding a w x h board, hanging below the plate"""
    o=B(c[0]-w/2-th,c[1]-h/2-th,c[0]+w/2+th,c[1]+h/2+th).difference(B(c[0]-w/2,c[1]-h/2,c[0]+w/2,c[1]+h/2))
    o=o.difference(B(c[0]-w/2+arm,c[1]-99,c[0]+w/2-arm,c[1]+99)).difference(B(c[0]-99,c[1]-h/2+arm,c[0]+99,c[1]+h/2-arm)); return ext(o,zP-z,zP+.5)
grille=[(SPK[0]+a*3.6+(b%2)*1.8,SPK[1]+b*3.1) for a in range(-4,5) for b in range(-4,5)]
grille=[p for p in grille if math.dist(p,SPK)<11.6]
mics=[(MIC[0]+a*16+q,MIC[1]+r) for a in (-1,1) for q in (-3,0,3) for r in (-3,0,3)]
outl=B(X0,Y0,X1,Y1)
def base():
    ms=[ext(outl,zP,0),ext(outl.difference(outl.buffer(-SW,join_style=2)),zB,zP+.5)]
    for l in BOSS.values(): ms += [cyl(*p,zL,zP+.5,3.7) for p in l]
    ms += [box(XM-3.1,XM+3.1,Y0+1,Y1-1,zP-10,zP+.5),box(X0+1,X1-1,YM-3.1,YM+3.1,zP-10,zP+.5)]
    ms += [cyl(*SPK,zP-4,zP+.5,16.3,n=64)-cyl(*SPK,zP-9,zP,14.2,n=64)]
    ms += [frame4(ESP,57,29.5,6),frame4(BAT,79,23,12),frame4(MIC,51,34,6),frame4(NFC,61,44.4,4) ]
    m=U(ms)
    neg=[ext(pockets,-FOOT,1)]+[cyl(*p,zP-1,1,3) for p in CABLE]+[cyl(*p,zP-1,1,1.1,n=12) for p in grille]+[cyl(*p,zP-1,1,1.0,n=12) for p in mics]
    neg.append(box(NFC[0]-22,NFC[0]+22,NFC[1]-22,NFC[1]+22,zP-9,-1.0))
    neg.append(ext(sq(23.8,*NFC).difference(sq(22.8,*NFC)),-.5,1))                    # engraved frame marks the window
    for l in BOSS.values(): neg += [cyl(*p,zL-1,zL+12,1.05,n=16) for p in l]
    neg.append(place(ext(B(-6.5,-3.5,6.5,3.5).buffer(-2).buffer(2),-9,9),(X1,USBY,ZR),(0,1,0),(0,0,1),(1,0,0)))
    neg.append(place(ext(Point(0,0).buffer(3),-9,9),(X1,SWY,ZR),(0,1,0),(0,0,1),(1,0,0)))
    for y in (-60,55): neg.append(place(ext(Point(0,0).buffer(1.7),-9,9),(XM,y,zP-5.5),(0,1,0),(0,0,1),(1,0,0)))
    for x in (5,140,190,365): neg.append(place(ext(Point(0,0).buffer(1.7),-9,9),(x,YM,zP-5.5),(1,0,0),(0,0,1),(0,1,0)))
    return m-U(neg)
KX=[-98,-25,30,98]; KY=[30,95,240,350]
def keys(side,gr): # x-seam keys (tiles 2,4 -> 1,3) ; y-seam keys (tiles 3,4 -> 1,2)
    if side=='xS': return [keypoly(XM,y,grow=gr) for y in KX if y<YM]
    if side=='xN': return [keypoly(XM,y,grow=gr) for y in KX if y>YM]
    l=[x for x in KY if (x<XM)==(side=='yW')]; return [affinity.translate(affinity.rotate(keypoly(0,0,grow=gr),90,origin=(0,0)),x,YM) for x in l]
HAS={1:([],['xS','yW']),2:(['xS'],['yE']),3:(['yW'],['xN']),4:(['xN','yE'],[])}
BASE=base(); names={1:'SW',2:'SO',3:'NW',4:'NO'}
def cells(k): a=RECT[k]; return (a[0]-(9 if a[0]==X0 else -g),a[1]+(9 if a[1]==X1 else -g),a[2]-(9 if a[2]==Y0 else -g),a[3]+(9 if a[3]==Y1 else -g))
for k in RECT:
    c=cells(k); m=BASE^box(*c,-99,9); male,fem=HAS[k]
    for f in fem: m-=U([ext(p,zP-.2,9) for p in keys(f,CLEAR)])
    for f in male: m+=BASE^U([ext(p,zP,9) for p in keys(f,0)])
    nb={1:'2,3',2:'1,4',3:'1,4',4:'2,3'}[k]
    add(f'21_Sockel_{k}_{names[k]}',m,wood,FLIP,'Oberseite nach unten',joins=f'21_Sockel_{nb} (Schwalbenschwanz) / 22_Deckel_{k} (6x M2,5)',stage=k,explode=(-15 if k in(1,3) else 15,-15 if k<3 else 15,0))
    i=RECT[k]; q=lambda v,edge,sg: v+sg*(SW+.3) if edge else v+sg*.15
    r=B(q(i[0],i[0]==X0,1),q(i[2],i[2]==Y0,1),q(i[1],i[1]==X1,-1),q(i[3],i[3]==Y1,-1))
    l=ext(r,zB,zL)
    l-=U([cyl(*p,zB-1,zL+1,1.45,n=20)+cyl(*p,zB-.01,zB+1.4,2.9,1.45,n=20) for p in BOSS[k]])
    xc=(i[0]+i[1])/2; yc=(i[2]+i[3])/2; l-=U([ext(B(xc-40+a*10,yc-15,xc-37.5+a*10,yc+15),zB-1,zL+1) for a in range(9)])
    add(f'22_Deckel_{k}_{names[k]}',l,wood,UP,'liegend',joins=f'21_Sockel_{k}_{names[k]} (6x Schraube M2,5x10)',stage=90,explode=(-15 if k in(1,3) else 15,-15 if k<3 else 15,-50))

# ------------------------------------------------------------------ 20 LED holders
def rail(ws,L=44):
    """profile (d,z) hooks into the wall brackets; strip lies in the channel"""
    a=.2; w=ws+.4; b=a+4+w
    p=unary_union([B(a,2.9,a+2,8.4),B(a,6.3,b,8.4),
        Polygon([(a,8),(a+2,8),(a+2,11.0),(a+2.7,11.7),(a+2.7,12.3),(a,12.3)]),Polygon([(b,8),(b-2,8),(b-2,11.0),(b-2.7,11.7),(b-2.7,12.3),(b,12.3)])])
    return p,L
RAILS=[(k,s) for s in (1,-1) for k in (0,1,3,4)]
def railworld(ws):
    p,L=rail(ws); return ext_yz(affinity.scale(p,-1,1,origin=(0,0)),-L/2,L/2)
R10=railworld(10); RNAMES=[]
YUP=rotm([0,1,0],-90)
def rail_at(i,s): r=(RA if i<3 else RB); a=WALLRANGE[(i,s)]; return ((a[0]+a[1])/2, s*(r.W-TH), 0)
for s,side in ((1,'Nord'),(-1,'Sued')):
    q=R10 if s==1 else mirror_y(R10)
    add(f'20_LED_Schiene_10mm_{side}',q,tech,YUP,'hochkant auf Stirnflaeche, Brim',joins='Wandhaken 01_,02_,04_,05_Wand (eingehaengt)',at=[rail_at(i,s) for i in (0,1,3,4)],stage=42,explode=(0,s*25,60))
R5=railworld(5)
add('20_LED_Schiene_5mm',R5,tech,YUP,'hochkant auf Stirnflaeche, Brim',joins='wie 10mm, Alternative fuer 5-mm-Streifen (8 Stk)',at=[rail_at(i,1) for i in (0,1,3,4)],optional=True)
def mast(L=94):   # 12x12 column, wire channel inside, stackable
    u=lambda o,w:sq(o).difference(B(-w/2,-o+2,w/2,o+1))
    body=ext(sq(6).difference(B(-1.8,-2.2,1.8,7)),0,L)
    body-=ext(B(-4,-4,4,7),-1,8.4)+loft(B(-4,-4,4,7),8.3,B(-1.8,-1.8,1.8,7),10.7)
    ten=ext(B(-3.8,-3.8,3.8,6).difference(B(-1.8,-2.2,1.8,7)),L-1,L+8)
    return body+ten
add('20_LED_Mast_Turm',mast(),tech,UP,'stehend, Brim',joins='21_Sockel (Tasche) / untereinander gesteckt; 3 Stk Suedturm, 2 Stk Nordturm',at=[(*sT,-FOOT+94*i) for i in range(3)]+[(*nT,-FOOT+94*i) for i in range(2)],stage=10,explode=(0,0,30))
mh=ext(sq(4).difference(B(-1.9,-2,1.9,5)),0,135)
add('20_LED_Mast_Heidenturm',mh,tech,rotm([1,0,0],90),'liegend, offene Seite oben',joins='21_Sockel (Tasche)',at=[(*h,-FOOT) for h in hT],stage=10,explode=(0,0,30))
# ------------------------------------------------------------------ wood option corner, fit test
cr=ext(B(0,0,35,4).union(B(0,0,4,35)).union(B(0,0,10,10)),0,CH)+ext(Polygon([(0,0),(35,0),(0,35)]),0,4)-cyl(7,7,CH-14,CH+1,1.05)-cyl(16,12,-1,9,1.7)
for z in (14,28): cr-=place(ext(Point(24,z).buffer(1.7),-1,9),(0,0,0),(1,0,0),(0,0,1),(0,1,0))+place(ext(Point(24,z).buffer(1.7),-1,9),(0,0,0),(0,1,0),(0,0,1),(1,0,0))
add('23_Eckstueck_Holzsockel',cr,tech,UP,'stehend',joins='nur Holz-Variante (4 Stk), siehe DXF',optional=True,at=[(0,0,0)]*4)
coupon=(PARTS['21_Sockel_1_SW']['m']^box(J[1]-26,J[1]+26,-72,-44,zP,9))
add('00_Testkachel_klein',coupon,wood,FLIP,'Oberseite nach unten',joins='Passprobe: 01_Wand_Sued + 02_Wand_Sued',optional=True)

# ------------------------------------------------------------------ export
def to_tri(m):
    a=m.to_mesh(); return t.Trimesh(np.asarray(a.vert_properties)[:,:3],np.asarray(a.tri_verts),process=False)
def printed(p):
    A=np.zeros((3,4)); A[:,:3]=p['orient']; m=p['m'].transform(A); b=m.bounding_box(); ex=(b[3]-b[0],b[4]-b[1])
    if (ex[0]>BED[0] or ex[1]>BED[1]) or (ex[1]>ex[0] and ex[1]<=BED[0] and ex[0]<=BED[1]): m=m.rotate((0,0,90)); b=m.bounding_box()
    return m.translate((-b[0],-b[1],-b[2]))
for n_,d_ in PARTS.items():
    if n_[:2] in ('01','02','03','04','05','06','07','11','12','15','16','17'): d_['otext']+=', Brim 5 mm (danach abschneiden)'
def tidy(m): return m.simplify(0.004)
def is_part(d): return not d['optional']
for d in PARTS.values(): d['m']=tidy(d['m'])
def dxf():
    import ezdxf
    doc=ezdxf.new(); doc.units=4; sp=doc.modelspace()
    for n,c in (('UMRISS_FRAESEN',7),('TASCHEN_3mm_TIEF',5),('BOHREN_6mm',1),('NFC_FENSTER_AUSSCHNITT',3),('LAUTSPRECHER_BOHREN',6),('MIKROFON_BOHREN_2mm',4),('ECKSTUECKE_HILFSLINIE',8)): doc.layers.add(n,color=c)
    def pl(poly,l):
        for q in ([poly] if poly.geom_type=='Polygon' else poly.geoms):
            for r in [q.exterior,*q.interiors]: sp.add_lwpolyline(list(r.coords)[:-1],close=True,dxfattribs={'layer':l})
    pl(outl,'UMRISS_FRAESEN'); pl(pockets,'TASCHEN_3mm_TIEF'); pl(sq(20,*NFC),'NFC_FENSTER_AUSSCHNITT')
    for p in CABLE: sp.add_circle(p,3,dxfattribs={'layer':'BOHREN_6mm'})
    for p in grille: sp.add_circle(p,1.1,dxfattribs={'layer':'LAUTSPRECHER_BOHREN'})
    for p in mics: sp.add_circle(p,1.0,dxfattribs={'layer':'MIKROFON_BOHREN_2mm'})
    for a,b in ((X0,Y0),(X1-35,Y0),(X0,Y1-35),(X1-35,Y1-35)): pl(B(a,b,a+35,b+35),'ECKSTUECKE_HILFSLINIE')
    (D/'DXF').mkdir(exist_ok=True); doc.saveas(D/'DXF'/'Holzsockel_Schablone.dxf')
def colored(name,d):
    """preview mesh; roof plates get the V3 zigzag pattern"""
    if not name.startswith('08_') or d['m'].is_empty(): return [(to_tri(d['m']),d['color'])]
    m=d['m']; b=m.bounding_box(); pal={0:[236,229,199,255],1:[235,229,199,255],3:[183,153,49,255],5:[42,47,43,255]}; out=[]; s=1 if b[4]>1 else -1
    zig=lambda n:[(x0+20*S*i, 6*S*n-(30*S if i%2==0 else 0)) for i in range(12)]
    x0=J[int(name[8])-1]            # the V3 pattern restarts at every plate
    vis=[(v^m,c) for v,c in WAPPEN.get(name,([],None))[0]]; out+=[(to_tri(v),c) for v,c in vis if not v.is_empty()]
    if vis: m=m-WAPPEN[name][1]
    rest=m
    for k,c in pal.items():
        ps=[Polygon(zig(n)+zig(n+1)[::-1]) for n in range(k,40,7)]; pr=ext(unary_union(ps),0,300); pr=pr if s==1 else mirror_y(pr)
        out.append((to_tri(m^pr),c)); rest-=pr
    return out+[(to_tri(rest),green)]
def main():
    from concurrent.futures import ThreadPoolExecutor
    if (D/'STL').exists(): shutil.rmtree(D/'STL')
    (D/'STL').mkdir(); (D/'STL'/'optional').mkdir(); scene=t.Scene(); rows=[]
    for n,d in PARTS.items():
        pm=printed(d); tri=to_tri(pm); tri.export((D/'STL'/'optional' if d['optional'] else D/'STL')/f'{n}.stl'); e=tri.extents; v=pm.volume()/1000; a=pm.surface_area()/100
        # shell+infill estimate: 0.86 mm skin everywhere, 15 % inside
        g_=(min(v,a*.086)+.15*max(0,v-a*.086))*PLA
        rows.append([n,len(d['at']) if n!='20_LED_Schiene_5mm' else 8,*[f'{q:.2f}' for q in e],len(pm.decompose()),str(tri.is_watertight),d['otext'],d['support'],f'{v:.2f}',f'{g_:.1f}',d['joins'],'optional' if d['optional'] else 'ja'])
        if not d['optional']:
            for i,p in enumerate(d['at']):
                for q,(tm,c) in enumerate(colored(n,d)):
                    tm.apply_translation(p); tm.visual.face_colors=c; nm=f'{n}#{i+1}.{q}'; scene.add_geometry(tm,node_name=nm,geom_name=nm)
    scene.export(D/'Gesamtmodell.glb'); dxf()
    T=D/'STL'/'00_ZUERST_TESTEN'; T.mkdir()
    for n in ('01_Wand_Sued','02_Wand_Sued','21_Sockel_1_SW'): shutil.copy(D/'STL'/f'{n}.stl',T)
    shutil.copy(D/'STL'/'optional'/'00_Testkachel_klein.stl',T)
    with open(D/'Stueckliste.csv','w',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f,delimiter=';'); w.writerow(['Datei','Stueck','X_mm','Y_mm','Z_mm','Koerper','Wasserdicht','Druckausrichtung','Stuetzen','Volumen_cm3','Filament_g_je_Stueck_ca','Verbunden_mit','Im_Gesamtmodell']); w.writerows(rows)
    b=scene.bounds; cat=[d['m'].bounding_box() for n,d in PARTS.items() if n[:2] not in('20','21','22','23','00')]
    lo=np.min([c[:3] for c in cat],0); hi=np.max([c[3:] for c in cat],0)
    print('cathedral footprint %.1f x %.1f, height above base %.1f'%(hi[0]-lo[0],hi[1]-lo[1],hi[2])); print('with base',np.round(b[1]-b[0],1))
    print(len(rows),'files; bodies!=1:',[r[0] for r in rows if r[5]!=1],'not watertight:',[r[0] for r in rows if r[6]!='True'])
    print('clamps (min used / limit):',{k:tuple(np.round(v,2)) for k,v in CLAMPLOG.items()})
    for r in rows:
        e=[float(q) for q in r[2:5]]
        if any(a>b for a,b in zip(e,BED)): print('TOO BIG',r[0],e)
if __name__=='__main__': main()
