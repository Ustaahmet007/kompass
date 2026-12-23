"""Print time / filament per part with PrusaSlicer CLI and a careful Dremel-3D40-like profile -> Druckzeiten.csv"""
import subprocess, re, csv, sys, tempfile, os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
D=Path(__file__).resolve().parent
P=['--bed-shape','0x0,254x0,254x154,0x154','--max-print-height','170','--nozzle-diameter','0.4','--filament-diameter','1.75','--filament-density','1.24',
 '--layer-height','0.2','--first-layer-height','0.2','--perimeters','2','--top-solid-layers','4','--bottom-solid-layers','4','--fill-density','15%','--fill-pattern','grid',
 '--perimeter-speed','40','--external-perimeter-speed','30','--small-perimeter-speed','20','--infill-speed','60','--solid-infill-speed','50','--top-solid-infill-speed','35','--gap-fill-speed','20','--bridge-speed','30','--travel-speed','120','--first-layer-speed','15',
 '--default-acceleration','800','--temperature','215','--bed-temperature','60','--cooling','--slowdown-below-layer-time','12','--min-print-speed','10','--skirts','1','--center','127,77']
def info():
    with open(D/'Stueckliste.csv',encoding='utf-8-sig') as f: return {r['Datei']:r for r in csv.DictReader(f,delimiter=';')}
def one(a):
    n,r=a; f=D/'STL'/('optional' if r['Im_Gesamtmodell']=='optional' else '')/f'{n}.stl'; g=Path(tempfile.gettempdir())/f'{n}.gcode'
    x=['--support-material','--support-material-buildplate-only','--support-material-threshold','40'] if r['Stuetzen']=='JA' else []
    if 'Brim' in r['Druckausrichtung'] or n[:2] in('11','12','16'): x+=['--brim-width','5']
    q=subprocess.run(['prusa-slicer','--export-gcode','--threads','1',*P,*x,'-o',str(g),str(f)],capture_output=True,text=True)
    if not g.exists(): return n,None,None,(q.stdout+q.stderr)[-300:]
    s=g.read_text(errors='ignore'); g.unlink()
    t=re.search(r'estimated printing time \(normal mode\) = (.*)',s).group(1); m=sum(int(v)*{'d':1440,'h':60,'m':1,'s':1/60}[u] for v,u in re.findall(r'(\d+)([dhms])',t)); w=float(re.search(r'filament used \[g\] = ([\d.]+)',s).group(1))
    warn=' '.join(l.strip() for l in (q.stdout+q.stderr).splitlines() if l.strip() and '=>' not in l and re.search('float|bridg|collaps|loose|adhes|fragile|empty|overhang',l,re.I))
    return n,m,w,warn
def main():
    I=info(); 
    R=[]
    with ThreadPoolExecutor(4) as ex:
        for r in ex.map(one,I.items()): R.append(r); print("..",r[0],r[1],flush=True)
    T=G=0; groups={}
    with open(D/'Druckzeiten.csv','w',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f,delimiter=';'); w.writerow(['Datei','Stueck','Minuten_je_Stueck','Gramm_je_Stueck','Im_Gesamtmodell','Slicer_Hinweis'])
        for n,m,g,warn in R:
            if m is None: print('FEHLER',n,warn); continue
            k=int(I[n]['Stueck']); w.writerow([n,k,round(m),round(g,1),I[n]['Im_Gesamtmodell'],warn])
            if I[n]['Im_Gesamtmodell']=='ja': T+=m*k; G+=g*k; a=groups.setdefault('Sockel+Deckel' if n[:2] in('21','22') else 'Dom+LED-Halter',[0,0,0]); a[0]+=k; a[1]+=m*k; a[2]+=g*k
            print(f'{n:30s} x{k} {m:6.0f} min {g:6.1f} g  {warn[:150]}')
    print('SUMME %.1f h  %.0f g'%(T/60,G),{a:(b[0],'%.1f h'%(b[1]/60),'%.0f g'%b[2]) for a,b in groups.items()})
if __name__=='__main__': main()
