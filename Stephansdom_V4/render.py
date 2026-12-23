"""PNG views of the assembled model (needs vtk)"""
import vtk, numpy as np, sys
from vtk.util.numpy_support import numpy_to_vtk, numpy_to_vtkIdTypeArray
import generate as G
from generate import PARTS, D
(D/'renders').mkdir(exist_ok=True)
def poly(tm):
    p=vtk.vtkPolyData(); pt=vtk.vtkPoints(); pt.SetData(numpy_to_vtk(np.asarray(tm.vertices,dtype=np.float32),deep=1)); p.SetPoints(pt)
    f=np.c_[np.full(len(tm.faces),3),tm.faces].astype(np.int64).ravel(); c=vtk.vtkCellArray(); c.ImportLegacyFormat(numpy_to_vtkIdTypeArray(f,deep=1)); p.SetPolys(c); return p
def actor(tm,col):
    m=vtk.vtkPolyDataMapper(); m.SetInputData(poly(tm)); a=vtk.vtkActor(); a.SetMapper(m); q=a.GetProperty(); q.SetColor(*[c/255 for c in col[:3]]); q.SetInterpolationToFlat(); q.SetAmbient(.28); q.SetDiffuse(.8); return a
def shot(name,items,view,up=(0,0,1),size=(2400,2000),zoom=1.0,focus=None,par=True):
    r=vtk.vtkRenderer(); r.SetBackground(.93,.94,.96)
    for tm,c in items: r.AddActor(actor(tm,c))
    w=vtk.vtkRenderWindow(); w.SetOffScreenRendering(1); w.SetMultiSamples(8); w.SetSize(*size); w.AddRenderer(r)
    k=vtk.vtkLightKit(); k.AddLightsToRenderer(r); cam=r.GetActiveCamera(); cam.SetParallelProjection(par)
    b=r.ComputeVisiblePropBounds(); c=focus or [(b[0]+b[1])/2,(b[2]+b[3])/2,(b[4]+b[5])/2]
    cam.SetFocalPoint(*c); cam.SetPosition(*(np.array(c)+np.array(view,float)*900)); cam.SetViewUp(*up)
    if focus is None: r.ResetCamera(); cam.Zoom(zoom)
    else: cam.SetParallelScale(zoom)
    r.ResetCameraClippingRange(); w.Render()
    s=vtk.vtkWindowToImageFilter(); s.SetInput(w); s.ReadFrontBufferOff(); o=vtk.vtkPNGWriter(); o.SetFileName(str(D/'renders'/f'{name}.png')); o.SetInputConnection(s.GetOutputPort()); o.Write()
    from PIL import Image, ImageChops
    f=D/'renders'/f'{name}.png'; im=Image.open(f).convert('RGB'); b=ImageChops.difference(im,Image.new('RGB',im.size,im.getpixel((2,2)))).getbbox()
    if focus is None: im.crop((max(0,b[0]-40),max(0,b[1]-40),b[2]+40,b[3]+40)).save(f)
def items(sel=lambda n:True,ex=0,shift=None,cut=None):
    out=[]
    for n,d in PARTS.items():
        if d['optional'] or not sel(n): continue
        for a in d['at']:
            v=np.array(a)+ex*np.array(d['explode'])+(np.array(shift(n)) if shift else 0)
            dd=d if cut is None else {**d,'m':d['m'].translate(a)^cut}
            for tm,c in G.colored(n,dd):
                if len(tm.faces): tm.apply_translation(v if cut is None else v-np.array(a)); out.append((tm,c))
    return out
def main():
    al=items(); shot('01_iso',al,(-1,-1.25,.75)); shot('02_front_west',al,(-1,0,.0)); shot('03_seite_sued',al,(0,-1,0)); shot('03b_seite_nord_iso',al,(1,1.25,.7))
    shot('04_explosion',items(ex=1.0),(-1,-1.4,.6),size=(3000,2400))
    A=lambda n:n in('01_Wand_Sued','02_Wand_Sued')
    shot('05_verbinder_wand_sockel',items(A,shift=lambda n:(-12,0,22) if n[0:2]=='01' else (6,0,12))+items(lambda n:n=='21_Sockel_1_SW'),(-.55,-1,.75))
    shot('05b_nut_feder_von_unten',items(A,shift=lambda n:(-7,0,0) if n[0:2]=='01' else (0,0,0)),(.25,.55,-1),up=(0,1,0),focus=(70,-55,0),zoom=17)
    shot('06_sockel_technikfach',items(lambda n:n[:3]=='21_'),(.25,-.6,-1),up=(0,1,0),size=(2800,1900))
    shot('07_innen_ohne_dach',items(lambda n:n[:2] not in('08','18')),(-.55,-.9,1.6))
    shot('08_turm_steckring',items(lambda n:n in('10_Suedturm_1','10_Suedturm_2'),shift=lambda n:(0,0,40) if n[-1]=='2' else (0,0,0)),(-.6,-1,.55))
    shot('09_schnitt',items(cut=G.box(-99,500,-.0,200,-99,600)),(-.25,-1,.25),size=(2800,2200))
    shot('10_dach_unterseite',[(G.to_tri(PARTS['08_Dach_3_1']['m']),G.green)],(-.3,-1,-.3))
    wappen()
    shot('11_sockel_oben',items(lambda n:n[:3]=='21_'),(-.2,-.5,1),up=(0,1,0),size=(2800,1900))
def wappen():
    r=G.RB; n=(0,r.t/r.k,1/r.k)
    shot('12_wappen_norddach',items(lambda n:n in('08_Dach_4_1','08_Dach_5_1')),n,up=(0,-n[2],n[1]),size=(2000,1200))
if __name__=='__main__': main()
