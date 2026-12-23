"""Acceptance checks for V4 -> PRUEFBERICHT.txt (reads the exported STLs plus the model in generate.py)"""
import numpy as np, trimesh as t, math, itertools
from concurrent.futures import ProcessPoolExecutor
from shapely.geometry import Polygon
from shapely.ops import unary_union
import generate as G
from generate import Manifold, PARTS, D
LEVELS=[.8,1.0,1.15,1.55,1.95]
def stl(n): return D/'STL'/('optional' if PARTS[n]['optional'] else '')/f'{n}.stl'
def narrow(mm,z,w):
    """pieces of layer z that disappear when everything narrower than w is removed (corners are ignored)"""
    p=G.shp(mm.slice(float(z))).buffer(0); o=p.buffer(-w/2,join_style=2).buffer(w/2*1.02,join_style=2,mitre_limit=8); r=p.difference(o.buffer(.02))
    gs=[r] if r.geom_type=='Polygon' else getattr(r,'geoms',[])
    return unary_union([q for q in gs if q.geom_type=='Polygon' and q.area>max(.35,.54*w*w) and q.buffer(-.18).area>.05])
def thin(n):
    """narrowest feature that persists over >= 0.5 mm height (run-out tips of slopes do not count)"""
    m=t.load(stl(n)); mm=G.printed(PARTS[n]); h=m.extents[2]; res=None; where=None
    for z in np.arange(.15,h-.05,max(.6,h/70)):
        for w in LEVELS:
            if res is not None and w>=res: break
            a=narrow(mm,z,w)
            if not a.is_empty and any(0<z+d<h and a.intersection(narrow(mm,z+d,w)).area>.25 for d in (.5,-.5)): res=w; where=z; break
    # overhang: faces pointing down more than 50 deg from vertical, not on the bed
    nz=m.face_normals[:,2]; c=m.triangles_center[:,2]; a=m.area_faces
    ov=a[(nz<-math.sin(math.radians(50)))&(c>.05)].sum(); bed=a[(nz<-.99)&(c<.05)].sum()
    return n,m.is_watertight and m.is_winding_consistent and m.volume>0,m.body_count,m.extents,res,where,ov,bed
def inst():
    return [(n+(f'#{i+1}' if len(d['at'])>1 else ''),n,d['m'].translate(a)) for n,d in PARTS.items() if not d['optional'] for i,a in enumerate(d['at'])]
def near(a,b,pad=0):
    a,b=a.bounding_box(),b.bounding_box(); return all(a[i]<b[i+3]+pad and b[i]<a[i+3]+pad for i in range(3))
def main():
    out=[]; P=lambda *a:(print(*a),out.append(' '.join(map(str,a))))
    with ProcessPoolExecutor(4) as ex: R=list(ex.map(thin,PARTS))
    P('1/2/3  STL-Datei | dicht | Koerper | X Y Z | passt | schmalstes Detail < (mm, Schichthoehe; Masswerk Soll 1,2) | Ueberhang>50Grad mm2 | Auflage mm2')
    for n,w,b,e,r,z,ov,bed in R: P(f'{n:32s} {"ok" if w else "UNDICHT"} {b} {e[0]:6.1f}{e[1]:6.1f}{e[2]:6.1f} {"ok" if (e<=np.array(G.BED)+.01).all() else "ZU GROSS"} {"-" if r is None else f"<{r} @{z:.1f}":>12s} {ov:7.0f} {bed:7.0f}')
    P('dicht+1 Koerper:',sum(r[1] and r[2]==1 for r in R),'von',len(R))
    I=inst(); bad=0; adj=[]
    for (a,na,ma),(b,nb,mb) in itertools.combinations(I,2):
        if near(ma,mb,.5):
            v=(ma^mb).volume()
            if v>1e-3: bad+=1; P(f'DURCHDRINGUNG {a} x {b}: {v:.3f} mm3')
            if v<=1e-3: adj.append((a,b))
    P(f'4  Durchdringung: {bad} Paare von {len(adj)+bad} benachbarten')
    # 5 assembly simulation: straight down, against everything already standing
    done=[]; fail=0
    for n,k,m in sorted(I,key=lambda q:(PARTS[q[1]]['stage'],q[0])):
        d=-1 if k.startswith('22_') else 1
        for dz in (.3,1,2,3,4,6,9,14,25,60):
            q=m.translate((0,0,d*dz))
            for b,_,mb in done:
                if near(q,mb) and not (k[:2]=='09' and b[:2]=='09'):   # gable halves are joined flat on the table first
                    v=(q^mb).volume()
                    if v>1e-3: fail+=1; P(f'MONTAGE {n} +{dz} stoesst an {b}: {v:.2f}'); break
            else: continue
            break
        done.append((n,k,m))
    P('5  Montage senkrecht von oben simuliert, Konflikte:',fail)
    f=0
    for n,k,m in I:
        if k.startswith('08_'):
            for dz in (.3,1,2,4,8,15,30):
                q=m.translate((0,0,dz))
                for b,kb,mb in I:
                    if b!=n and near(q,mb) and (q^mb).volume()>1e-3: f+=1; P('DACH klemmt',n,dz,b); break
    P('   Dachplatten einzeln am fertigen Modell abhebbar, Konflikte:',f)
    # every joint has a connector: pushed 1 mm sideways each part must be stopped by a neighbour
    loose=[]
    for n,k,m in I:
        nb=[mb for b,_,mb in I if b!=n and near(m,mb,1.5)]
        fr=[lab for lab,v in (('+x',(1,0,0)),('-x',(-1,0,0)),('+y',(0,1,0)),('-y',(0,-1,0))) if not any((m.translate(v)^mb).volume()>1e-2 for mb in nb)]
        if fr: loose.append(f'{n} {fr}')
    P('5b Seitlich gehalten (1 mm Schub in x/y):',len(I)-len(loose),'von',len(I),'| frei:',loose)
    # 6 wire path
    solid={n:m for n,k,m in I}
    def free(x,y,z0,z1,r,skip=()):
        c=G.cyl(x,y,z0,z1,r); return [n for n,k,m in I if not k.startswith(skip) and near(c,m) and (c^m).volume()>1e-3]
    ex=('20_','22_')
    for lab,(x,y),z in (('Suedturm',G.sT,406*.7),('Nordturm',G.nT,285*.7),('Heidenturm S',G.hT[0],205*.7),('Heidenturm N',G.hT[1],205*.7)):
        P(f'6  {lab}: Sockelbohrung D5,8 frei: {not free(x,y,-42,-3.1,2.9,ex)}; Turmkern D12 frei bis {z:.0f} mm: {not free(x,y,.1,z,6,ex)}; Kabel D3,4 neben LED-Mast frei: {not free(x,y,-42,z,1.7,("22_",))}')
    P('   Suedturmhelm Kern D12 frei bis',round(480*.7),':',not free(*G.sT,406*.7,480*.7,6,('20_',)),'| D7 bis',round(555*.7),':',not free(*G.sT,480*.7,555*.7,3.5))
    for x,y in G.NAVE: P(f'   Langhaus-Bohrung ({x},{y}): D5,8 frei bis unters Dach (z=100): {not free(x,y,-42,100,2.9,("22_",))}')
    for i,(x,y) in enumerate(G.CHAP): P(f'   Kapelle {i+1}: {not free(x,y,-42,20,2.9,("22_",))}')
    P('   Fachhoehe frei:',G.CH,'mm; Mindestspalte:')
    for a,b in (('01_Wand_Sued','02_Wand_Sued'),('21_Sockel_1_SW','02_Wand_Sued'),('10_Suedturm_1','10_Suedturm_2'),('10_Suedturm_4','11_Suedturm_Helm_1'),('08_Dach_2_1','02_Wand_Nord'),('21_Sockel_1_SW','21_Sockel_2_SO')):
        P(f'   {a} <-> {b}: {solid[a].min_gap(solid[b],2):.3f}')
    (D/'PRUEFBERICHT.txt').write_text('\n'.join(out),encoding='utf-8')
if __name__=='__main__': main()
