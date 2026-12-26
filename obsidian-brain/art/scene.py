# A café by a lake, seen from a seat at the table. usage: scene.py <tag|abend|nacht> <out.png> <width> <samples>
import bpy, sys, math, random
from mathutils import Vector, Matrix
phase, out, W, SPP = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
col = S.collection
SIZE = int(phase[3]) if phase.startswith('cup') else None
P = {'tag': 0, 'abend': 1, 'nacht': 2}.get(phase, 0)
pick = lambda *a: a[P]

def rgb(h):
    h = h.lstrip('#'); c = [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x / 12.92) if x <= .04045 else ((x + .055) / 1.055) ** 2.4) for x in c) + (1,)

def mat(name, color, rough=.6, emit=0, trans=0, metal=0, sub=0, noise=0, scale=8, stretch=(1, 1, 1), color2=None, bump=0, spec=.4):
    m = bpy.data.materials.new(name); m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b = n.get('Principled BSDF')
    b.inputs['Base Color'].default_value = rgb(color); b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal; b.inputs['Specular IOR Level'].default_value = spec
    if trans: b.inputs['Transmission Weight'].default_value = trans
    if sub: b.inputs['Subsurface Weight'].default_value = sub; b.inputs['Subsurface Scale'].default_value = .02
    if emit: b.inputs['Emission Color'].default_value = rgb(color); b.inputs['Emission Strength'].default_value = emit
    if color2:
        tc, mp, nz, rp = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeMapping'), n.new('ShaderNodeTexNoise'), n.new('ShaderNodeValToRGB')
        mp.inputs['Scale'].default_value = stretch; nz.inputs['Scale'].default_value = scale; nz.inputs['Detail'].default_value = 6; nz.inputs['Distortion'].default_value = noise
        rp.color_ramp.elements[0].position = .32; rp.color_ramp.elements[1].position = .68
        rp.color_ramp.elements[0].color = rgb(color); rp.color_ramp.elements[1].color = rgb(color2)
        l.new(tc.outputs['Object'], mp.inputs[0]); l.new(mp.outputs[0], nz.inputs['Vector']); l.new(nz.outputs[0], rp.inputs[0]); l.new(rp.outputs[0], b.inputs['Base Color'])
        if bump:
            bp = n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = .01
            l.new(nz.outputs[0], bp.inputs['Height']); l.new(bp.outputs[0], b.inputs['Normal'])
    return m

def add(me, m, name='o', loc=(0, 0, 0), rot=(0, 0, 0), smooth=False):
    o = bpy.data.objects.new(name, me); col.objects.link(o); o.location = loc; o.rotation_euler = rot
    if m: me.materials.append(m)
    if smooth:
        for p in me.polygons: p.use_smooth = True
    return o

def box(size, loc, m, rot=(0, 0, 0), bev=.006, seg=2):
    x, y, z = (s / 2 for s in size)
    v = [(a * x, b * y, c * z) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
    me = bpy.data.meshes.new('box'); me.from_pydata(v, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]); me.update()
    o = add(me, m, 'box', loc, rot)
    if bev:
        b = o.modifiers.new('b', 'BEVEL'); b.width = min(bev, min(size) * .45); b.segments = seg
    return o

def cushion(size, loc, m, rot=(0, 0, 0)):
    o = box(size, loc, m, rot, min(size) * .42, 5)
    for p in o.data.polygons: p.use_smooth = True
    return o

def lathe(prof, loc, m, n=48, rot=(0, 0, 0), sc=1):
    v, f = [], []
    for i in range(n):
        a = 2 * math.pi * i / n
        v += [(r * math.cos(a) * sc, r * math.sin(a) * sc, z * sc) for r, z in prof]
    k = len(prof)
    for i in range(n):
        for j in range(k - 1): f.append((i * k + j, ((i + 1) % n) * k + j, ((i + 1) % n) * k + j + 1, i * k + j + 1))
    me = bpy.data.meshes.new('lathe'); me.from_pydata(v, [], f); me.update()
    return add(me, m, 'lathe', loc, rot, True)

def tube(pts, r, m, cyc=False):
    c = bpy.data.curves.new('t', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = 4
    s = c.splines.new('NURBS'); s.points.add(len(pts) - 1)
    for p, q in zip(s.points, pts): p.co = (*q, 1)
    s.use_endpoint_u = True; s.order_u = min(4, len(pts)); s.use_cyclic_u = cyc
    o = bpy.data.objects.new('tube', c); col.objects.link(o); c.materials.append(m); return o

def ball(r, loc, m, sc=(1, 1, 1), sub=3, rough=0):
    import bmesh
    b = bmesh.new(); bmesh.ops.create_icosphere(b, subdivisions=sub, radius=r)
    for v in b.verts: v.co *= 1 + rough * (random.random() - .5)
    me = bpy.data.meshes.new('ball'); b.to_mesh(me); b.free()
    o = add(me, m, 'ball', loc, smooth=True); o.scale = sc; return o

def leaf_mesh(L, w, bend, fold=.25):
    v, f, n = [], [], 7
    for i in range(n + 1):
        t = i / n; x = w * math.sin(math.pi * t ** .8) * (1 - .15 * t); z = -bend * t * t * L
        v += [(-x, t * L, z + fold * x), (0, t * L, z), (x, t * L, z + fold * x)]
    for i in range(n):
        a = i * 3; f += [(a, a + 1, a + 4, a + 3), (a + 1, a + 2, a + 5, a + 4)]
    me = bpy.data.meshes.new('leaf'); me.from_pydata(v, [], f); me.update(); return me

def plant(loc, h, n, L, w, mats, spread=.5, stems=True):
    for i in range(n):
        a = i * 2.4 + random.random() * .5; t = (i + 1) / n
        b = Vector((math.cos(a) * spread * .25 * t, math.sin(a) * spread * .25 * t, h * (.25 + .75 * t)))
        me = leaf_mesh(L * (1.15 - .45 * t) * random.uniform(.8, 1.15), w * random.uniform(.8, 1.1), random.uniform(.25, .7))
        add(me, random.choice(mats), 'leaf', Vector(loc) + b, (random.uniform(-.1, .75) , random.uniform(-.2, .2), a), True)
        if stems: tube([loc, Vector(loc) + Vector((b.x * .3, b.y * .3, b.z * .6)), Vector(loc) + b], .004, mats[0])

def trail(loc, n, length, mats):
    for i in range(n):
        a = random.uniform(-2.6, -.5); d = random.uniform(.05, .13); L = length * random.uniform(.5, 1)
        pts = [Vector(loc) + Vector((math.cos(a) * d * min(1, 3 * t), math.sin(a) * d * min(1, 3 * t), .04 * math.sin(3 * t) - L * t * t)) for t in [k / 7 for k in range(8)]]
        tube(pts, .0025, mats[0])
        for k, p in enumerate(pts[1:]):
            for s in (-1, 1): add(leaf_mesh(.062, .021, .4), random.choice(mats), 'l', p, (random.uniform(-1.2, -.3), 0, a + s * 1.2 - math.pi / 2), True)

# ---------- materials ----------
wall = mat('wall', '#d9c3a0', .9, color2='#cdb48d', scale=3, bump=.15)
green = mat('green', '#2f5145', .55, color2='#35594c', scale=5)
wood = mat('wood', '#7a4a2a', .42, color2='#9c6539', scale=5, stretch=(1.1, 14, 14), noise=1.4, bump=.12, spec=.5)
dark = mat('dark', '#4a2c1b', .5, color2='#5e3a24', scale=6, stretch=(1.5, 12, 12), noise=1)
darkv = mat('darkv', '#4a2c1b', .5, color2='#5e3a24', scale=6, stretch=(12, 12, 1.5), noise=1)
floor = mat('floor', '#8a5b38', .4, color2='#a26e45', scale=4, stretch=(12, 1.2, 1), noise=1)
china = mat('china', '#f3ead9', .22, spec=.55)
glaze = mat('glaze', '#4c7a77', .25, color2='#5f8f88', scale=9, spec=.55)
terra = mat('terra', '#b4643f', .8, color2='#c5754d', scale=12)
coffee = mat('coffee', '#5a3017', .25, color2='#a06a3b', scale=14, noise=2, spec=.5)
foam = mat('foam', '#e9cfa5', .5)
brass = mat('brass', '#b98a42', .3, metal=1)
paper = mat('paper', '#f4ead4', .85); ink = mat('ink', '#5b6b86', .9)
leather = mat('leather', '#7d3f2a', .5, color2='#8c4a32', scale=18, bump=.1)
velvet = mat('velvet', '#3f6a63', .9, color2='#4b7a72', scale=20)
mustard = mat('mustard', '#c98a2e', .95, color2='#d59a40', scale=25)
leafs = [mat('leaf1', '#4d7a3c', .5, sub=.1), mat('leaf2', '#6a9447', .5, sub=.1), mat('leaf3', '#38633a', .5)]
bulb = mat('bulb', '#ffcf8a', .4, emit=pick(2.5, 14, 26)); flame = mat('flame', '#ffb65c', .4, emit=pick(6, 25, 40))
glow = mat('glow', '#ffd79a', .5, emit=pick(.7, 3.5, 5.5))

# ---------- room: back wall at y=4.6 with the big window on the left ----------
Y = 4.6; wx0, wx1, wz0, wz1 = -2.75, .35, .85, 2.95
def wallpiece(x0, x1, z0, z1, m=wall): box((x1 - x0, .2, z1 - z0), ((x0 + x1) / 2, Y + .1, (z0 + z1) / 2), m, bev=0)
wallpiece(-3.6, wx0, 0, 3.4); wallpiece(wx1, 4.6, 0, 3.4); wallpiece(wx0, wx1, 0, wz0, green); wallpiece(wx0, wx1, wz1, 3.4)
box((4.25, .03, 1.15), (2.475, Y - .015, .575), green); box((4.25, .05, .05), (2.475, Y - .025, 1.17), dark)
for i in range(9): box((.42, .02, .85), (.62 + i * .5, Y - .04, .6), green, bev=.012)
box((8.6, 8, .1), (.5, 1.2, -.05), floor, bev=0); box((8.6, 8, .1), (.5, 1.2, 3.45), wall, bev=0)
for x in (-2.2, -.2, 1.8, 3.8): box((.16, 7, .2), (x, 1.2, 3.3), darkv)
box((.2, 1.3, 3.4), (-3.55, 4.1, 1.7), wall, bev=0); box((.2, 3.4, .6), (-3.55, 1.7, .3), green, bev=0); box((.2, 3.4, .5), (-3.55, 1.7, 3.15), wall, bev=0); box((.2, 3, 3.4), (-3.55, -1.5, 1.7), wall, bev=0)
for y in (0, .85, 1.7, 2.55, 3.4): box((.07, .06, 2.4), (-3.5, y, 1.75), dark)
box((.2, 8, 3.4), (4.7, 1.2, 1.7), wall, bev=0); box((8.6, .2, 3.4), (.5, -2.8, 1.7), wall, bev=0)
# window frame, three wings with a row of small panes above
for x in (wx0, wx0 + (wx1 - wx0) / 3, wx0 + 2 * (wx1 - wx0) / 3, wx1): box((.09, .14, wz1 - wz0), (x, Y - .02, (wz0 + wz1) / 2), darkv)
for z in (wz0, 2.42, wz1): box((wx1 - wx0 + .1, .14, .08), ((wx0 + wx1) / 2, Y - .02, z), dark)
for i in range(3):
    c = wx0 + (i + .5) * (wx1 - wx0) / 3; box((.035, .08, .5), (c, Y, 2.68), darkv, bev=.003)
box((wx1 - wx0 + .3, .34, .06), ((wx0 + wx1) / 2, Y - .15, wz0 - .04), wood)
# things on the sill
for x, r, n in ((-2.4, .085, 16), (-1.35, .07, 12), (-.1, .09, 18)):
    lathe([(0, 0), (r * .75, 0), (r, r * 1.7), (r * 1.08, r * 1.7), (r * 1.08, r * 1.95), (r * .9, r * 1.95), (r * .88, r * 1.6), (0, r * 1.6)], (x, Y - .17, wz0 - .01), terra)
    plant((x, Y - .17, wz0 + r * 1.4), r * 2.6, n, .19, .045, leafs, .5)
# light bulbs on a string above the window
pts = [(wx0 - .1 + (wx1 - wx0 + .2) * i / 24, Y - .22, 3.02 - .2 * abs(math.sin(math.pi * i / 8)) ) for i in range(25)]
tube(pts, .005, dark)
for i, p in enumerate(pts):
    if i % 2: ball(.024, (p[0], p[1], p[2] - .035), bulb, (1, 1, 1.25), 2)

# shelves with books, cups and trailing plants
cols = ['#8c3b2a', '#c17f3a', '#2f5a5a', '#e2cfa4', '#5b4a6b', '#7a8f5a', '#a85a3f', '#34506e', '#d0a14e', '#efe3c8']
books = [mat(f'b{i}', c, .8) for i, c in enumerate(cols)]
for z in (1.62, 2.12, 2.62):
    box((2.7, .28, .045), (2.35, Y - .15, z), wood)
    for x in (1.2, 2.35, 3.5): box((.03, .22, .12), (x, Y - .12, z - .08), brass, bev=.004)
    x = 1.1
    while x < 3.6:
        r = random.random()
        if r < .62:
            for _ in range(random.randint(4, 9)):
                w, h = random.uniform(.022, .05), random.uniform(.2, .31)
                if x + w > 3.65: break
                box((w, random.uniform(.15, .2), h), (x + w / 2, Y - .14, z + .024 + h / 2), random.choice(books), (0, random.choice([0, 0, 0, .06]), 0), .004); x += w + .002
            x += .05
        elif r < .82:
            for k in range(random.randint(2, 3)): lathe([(0, 0), (.028, 0), (.043, .07), (.04, .07), (.026, .006), (0, .006)], (x + .06, Y - .15, z + .024 + k * .038), random.choice([china, glaze]), 24)
            x += .16
        else:
            lathe([(0, 0), (.05, 0), (.066, .11), (.058, .11), (.045, .09), (0, .09)], (x + .1, Y - .15, z + .023), random.choice([terra, glaze]), 28); trail((x + .1, Y - .17, z + .14), 9, .42, leafs); x += .26

# lamps over the room
def pendant(x, y, z, r=.2, m=green):
    tube([(x, y, 3.4), (x, y, 2.9), (x, y, z + r * .9)], .006, dark)
    lathe([(r * .16, r * .95), (r * .2, r * .7), (r * .62, r * .5), (r, 0), (r * .97, 0), (r * .6, r * .44), (r * .15, r * .64)], (x, y, z), m)
    lathe([(0, r * .9), (r * .16, r * .95)], (x, y, z), brass, 16); ball(r * .3, (x, y, z + r * .16), bulb, sub=2)
    L = bpy.data.lights.new('p', 'POINT'); L.energy = pick(9, 34, 46); L.color = (1, .68, .36); L.shadow_soft_size = .06
    o = bpy.data.objects.new('p', L); o.location = (x, y, z - .06); col.objects.link(o)
pendant(.42, 3.0, 1.74, .2); pendant(1.75, 3.2, 1.8, .2); pendant(-2.62, 3.1, 1.76, .19)

# armchairs with a small table at the window, a long table on the right
def armchair(x, y, a, m):
    M = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(a, 4, 'Z')
    for o in [cushion((.62, .6, .2), (0, 0, .4), m), cushion((.62, .17, .62), (0, .3, .68), m, (-.18, 0, 0)), cushion((.15, .62, .36), (-.36, .02, .48), m), cushion((.15, .62, .36), (.36, .02, .48), m), cushion((.36, .12, .34), (.03, .17, .66), mustard, (-.3, .1, 0))] + [box((.045, .045, .3), (sx * .28, sy * .25, .15), wood) for sx in (-1, 1) for sy in (-1, 1)]:
        o.matrix_world = M @ o.matrix_basis
armchair(-2.05, 3.25, -.55, velvet); armchair(-.35, 3.45, .5, leather)
lathe([(0, .56), (.31, .56), (.32, .575), (.31, .59), (0, .59)], (-1.22, 3.15, 0), wood); lathe([(.03, 0), (.03, .56)], (-1.22, 3.15, 0), brass, 16); lathe([(0, .03), (.2, .015), (.2, 0)], (-1.22, 3.15, 0), brass, 24)
box((1.7, .72, .05), (2.35, 3.05, .75), wood)
for sx in (-1, 1): box((.06, .6, .72), (2.35 + sx * .7, 3.05, .37), dark)
for x in (1.85, 2.75):
    lathe([(0, .46), (.18, .46), (.185, .48), (.17, .5), (0, .5)], (x, 2.5, 0), leather)
    for k in range(4): tube([(x + .06 * math.cos(k * 1.57 + .8), 2.5 + .06 * math.sin(k * 1.57 + .8), .46), (x + .17 * math.cos(k * 1.57 + .8), 2.5 + .17 * math.sin(k * 1.57 + .8), 0)], .011, dark)
# a big plant beside the window
lathe([(0, 0), (.17, 0), (.23, .4), (.21, .4), (.18, .34), (0, .34)], (.78, 4.05, 0), glaze); plant((.78, 4.05, .34), 1.15, 26, .46, .13, leafs, 1.1)

def cup(loc, sc=1, a=0, m=china, art=True):
    lathe([(0, .004), (.045, .004), (.085, .017), (.09, .021), (.086, .024), (.045, .012), (0, .012)], loc, m, 64, sc=sc)
    z = loc[2] + .012 * sc
    lathe([(0, 0), (.028, 0), (.03, .006), (.043, .028), (.05, .062), (.0515, .066), (.049, .066), (.041, .03), (.026, .009), (0, .008)], (loc[0], loc[1], z), m, 64, sc=sc)
    lathe([(0, .0575), (.0475, .0575)], (loc[0], loc[1], z), coffee, 48, sc=sc)
    tube([Vector((loc[0], loc[1], z)) + Matrix.Rotation(a, 3, 'Z') @ Vector(p) * sc for p in ((.045, 0, .054), (.066, 0, .06), (.08, 0, .046), (.07, 0, .026), (.04, 0, .02))], .0052 * sc, m)
    if art:
        for k, w in enumerate((.03, .022, .014)):
            y = -.012 + k * .015
            tube([Vector((loc[0], loc[1], z + .0585 * sc)) + Matrix.Rotation(a + .5, 3, 'Z') @ Vector(p) * sc for p in ((-w, y + .012, 0), (-w * .6, y - .002, 0), (0, y - .009, 0), (w * .6, y - .002, 0), (w, y + .012, 0))], .0028 * sc, foam)
def candle(loc, r=.034, h=.075):
    lathe([(0, 0), (r, 0), (r * 1.15, h), (r * 1.08, h), (r * .92, .006), (0, .006)], loc, mat('glass', '#ffd9a0', .1, trans=.85), 32)
    lathe([(0, 0), (r * .85, 0), (r * .85, h * .5), (0, h * .5)], (loc[0], loc[1], loc[2] + .007), paper, 24)
    ball(.0065, (loc[0], loc[1], loc[2] + h * .5 + .022), flame, (1, 1, 2.1), 2)
    L = bpy.data.lights.new('c', 'POINT'); L.energy = pick(.15, 1.3, 1.9); L.color = (1, .56, .24); L.shadow_soft_size = .012
    o = bpy.data.objects.new('c', L); o.location = (loc[0], loc[1], loc[2] + h + .02); col.objects.link(o)
cup((-1.1, 3.05, .59)); candle((-1.36, 3.2, .59)); candle((2.3, 3.0, .775)); cup((2.75, 2.95, .775))

# ---------- my table: boards running to the window ----------
T = .75
x = -2.1
while x < 2.1:
    w = random.uniform(.17, .23); o = box((w - .003, 2.1, .045), (x + w / 2, .85, T - .0225), wood, bev=.004)
    # each board gets its own piece of the grain, which runs along it
    o.rotation_euler = (0, 0, 0); m2 = wood.copy(); mp = [n for n in m2.node_tree.nodes if n.type == 'MAPPING'][0]
    mp.inputs['Scale'].default_value = (14, 1.1, 14); mp.inputs['Location'].default_value = (random.uniform(0, 50), random.uniform(0, 50), 0); o.data.materials[0] = m2; x += w
# an open notebook with a pencil on the left, books behind, my cup on the right, flowers and a candle
nb = Matrix.Translation((-.62, 1.36, T)) @ Matrix.Rotation(.2, 4, 'Z')
def on(M, o): o.matrix_world = M @ o.matrix_basis; return o
on(nb, box((.45, .31, .008), (0, 0, .004), leather, bev=.003))
for s in (-1, 1):
    v, f = [], []
    for i in range(9):
        t = i / 8; v += [(s * (.004 + .205 * t), y, .012 + .02 * math.sin(math.pi * min(1, t * 1.15)) * (1 - t * .55)) for y in (-.145, .145)]
    for i in range(8): f.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
    me = bpy.data.meshes.new('page'); me.from_pydata(v, [], f); on(nb, add(me, paper, smooth=True))
    for k in range(9):
        L = random.uniform(.1, .165)
        on(nb, tube([(s * .025 if s > 0 else -.19, .115 - k * .026, .0335), ((s * .025 if s > 0 else -.19) + L / 2, .117 - k * .026, .035), ((s * .025 if s > 0 else -.19) + L, .115 - k * .026, .029)], .0009, ink))
on(nb, tube([(.06, -.1, .042), (.13, -.02, .04), (.2, .06, .036)], .0042, mustard))
for i, (c, w, d, a) in enumerate(((0, .27, .2, .12), (2, .25, .185, -.1), (3, .22, .17, .2))): box((w, d, .032), (-1.2, 1.62, T + .016 + i * .033), books[c], (0, 0, a), .004)
candle((-1.19, 1.62, T + .099), .04, .07)
MINE = (-.06, 1.3, T); cup(MINE, 1.3, -.35)
candle((.62, 1.7, T)); candle((.74, 1.76, T), .028, .055)
lathe([(0, 0), (.03, 0), (.047, .035), (.043, .08), (.02, .115), (.024, .135), (.021, .135), (.017, .115), (0, .1)], (1.05, 1.62, T), glaze, 40)
petal, mid = mat('petal', '#f1dfc2', .7, sub=.1), mat('mid', '#d9982f', .8)
for i in range(9):
    a = i * 2.4; q = .03 + .012 * i; h = .3 - .012 * i + random.uniform(-.02, .02); c = Vector((1.05 + math.cos(a) * q, 1.62 + math.sin(a) * q, T + h))
    tube([(1.05, 1.62, T + .12), (1.05 + math.cos(a) * q * .3, 1.62 + math.sin(a) * q * .3, T + h * .7), c], .0018, leafs[0])
    if i % 3 < 2:
        ball(.0085, c, mid, (1, 1, .7), 2)
        for k in range(9): add(leaf_mesh(.027, .0065, .1), petal, 'p', c, (random.uniform(-.1, .25), 0, k * .7), True)
    else:
        for k in range(5): add(leaf_mesh(.05, .012, .4), leafs[k % 3], 'l', c - Vector((0, 0, .02 * k)), (.5, 0, k * 2.4), True)

# ---------- outside: a lake with mountains ----------
def ridge(y, base, amp, m, seed, x0=-60, x1=60, f=1):
    r = random.Random(seed); ph = [r.uniform(0, 6.3) for _ in range(6)]; v, fc, n = [], [], 160
    for i in range(n + 1):
        x = x0 + (x1 - x0) * i / n
        h = base + amp * (.5 + .28 * math.sin(x * .11 * f + ph[0]) + .18 * math.sin(x * .27 * f + ph[1]) + .1 * abs(math.sin(x * .7 * f + ph[2])) + .05 * math.sin(x * 1.9 * f + ph[3]))
        v += [(x, y, -3), (x, y, h)]
    for i in range(n): fc.append((2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1))
    me = bpy.data.meshes.new('r'); me.from_pydata(v, [], fc); add(me, m)
def flat(name, c, e):
    m = bpy.data.materials.new(name); m.use_nodes = True; n = m.node_tree.nodes; n.clear()
    em, o = n.new('ShaderNodeEmission'), n.new('ShaderNodeOutputMaterial'); em.inputs[0].default_value = rgb(c); em.inputs[1].default_value = e; m.node_tree.links.new(em.outputs[0], o.inputs[0]); return m
E = pick(1.0, 1.0, .3)
ridge(75, 1, 15, flat('far', *pick(('#9dbdd2', E), ('#8d6a93', E), ('#34466b', E))), 3)
ridge(62, .5, 9, flat('mid', *pick(('#6f9fae', E), ('#75537f', E), ('#283859', E))), 9)
ridge(50, 0, 4.6, flat('near', *pick(('#5a8a68', E), ('#583f63', E), ('#1d2b43', E))), 21, f=1.5)
# the lake mirrors the sky
water = mat('water', pick('#4d8093', '#6a4a6e', '#15233d'), .13, spec=.9, color2=pick('#6b9aa6', '#8a5a72', '#1b2c4a'), scale=.6, stretch=(.25, 2.2, 1), bump=.5)
box((160, 46, .1), (0, 29, -1.6), water, bev=0)
box((30, 3.2, .1), (0, 6.6, -.5), mat('grass', '#6e8c4a', .95, color2='#829f55', scale=3), bev=0)
bush = [mat(f'bush{i}', c, .95) for i, c in enumerate(['#4d7340', '#658a49', '#7f9a4e'])]
for i in range(26):
    x = random.uniform(-9, 5); r = random.uniform(.22, .42); ball(r, (x, random.uniform(7, 8), -.4 + r * .4), random.choice(bush), (1, 1, .8), 3, .16)
# far shore with little houses and lit windows
hw = [flat(f'h{i}', c, E * .95) for i, c in enumerate(pick(['#efe3cf', '#e3cfae', '#d9b99a'], ['#a87a80', '#93687c', '#b98a80'], ['#2f3a55', '#28324d', '#36405a']))]
hr, win = flat('roof', pick('#b06a4c', '#6d3d50', '#1c2439'), E), flat('win', '#ffcf7d', pick(.0, 2, 2.4))
for i in range(17):
    x = -26 + i * 2.1 + random.uniform(-.6, .6); w, h = random.uniform(1, 1.7), random.uniform(.8, 1.5); y = 47 + random.uniform(-1, 1)
    if random.random() < .16: h = 2.7; w = .8
    box((w, 1, h), (x, y, -1.5 + h / 2), hw[i % 3], bev=0)
    me = bpy.data.meshes.new('roof'); me.from_pydata([(-w * .58, -.6, 0), (w * .58, -.6, 0), (0, -.6, h * .5 if h > 2 else .6), (-w * .58, .6, 0), (w * .58, .6, 0), (0, .6, h * .5 if h > 2 else .6)], [], [(0, 1, 2), (3, 5, 4), (0, 2, 5, 3), (1, 4, 5, 2)]); add(me, hr, loc=(x, y, -1.5 + h))
    if P:
        for k in range(random.randint(1, 3)): box((.16, .05, .22), (x + random.uniform(-w * .3, w * .3), y - .53, -1.5 + h * random.uniform(.35, .75)), win, bev=0)
# a branch reaching into the view, and a small sailing boat
bark = mat('bark', '#4b3a2c', .9)
for a in range(5):
    p0 = Vector((-4.4, 7.2, 3.3 + a * .22)); p = [p0 + Vector((t * (2.3 + .35 * a), -.2 * t, .35 * t - .75 * t * t * (1 + .15 * a))) for t in (0, .25, .5, .75, 1)]; tube(p, .02, bark)
    for k in range(34):
        t = random.uniform(.1, 1); q = p0 + Vector((t * (2.3 + .35 * a), -.2 * t, .35 * t - .75 * t * t * (1 + .15 * a)))
        add(leaf_mesh(random.uniform(.15, .24), .045, .3), random.choice(leafs), 'l', q, (random.uniform(-1.3, .3), 0, random.uniform(0, 6.3)), True)
sail = flat('sail', pick('#fbf4e4', '#ffc9a0', '#6c7894'), E); me = bpy.data.meshes.new('s'); me.from_pydata([(0, 0, 0), (1.05, 0, .15), (0, 0, 2.3), (-.12, 0, .2), (-.8, 0, .15), (-.12, 0, 1.9)], [], [(0, 1, 2), (3, 5, 4)]); add(me, sail, loc=(-7.6, 30, -1.2)); box((2.2, .4, .3), (-7.5, 30, -1.4), dark)

# sky: a dome that only shows a gradient, brighter around the sun
w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; n, l = w.node_tree.nodes, w.node_tree.links
bg = n.get('Background'); tc, sp, rp = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeSeparateXYZ'), n.new('ShaderNodeValToRGB')
l.new(tc.outputs['Generated'], sp.inputs[0]); l.new(sp.outputs['Z'], rp.inputs[0])
stops = pick([(0, '#f9ead0'), (.1, '#d6e6e4'), (.26, '#86bbd6'), (1, '#4f90c0')], [(0, '#ffb25e'), (.09, '#ff9c55'), (.17, '#f47a5e'), (.25, '#c35f86'), (.36, '#7b4f94'), (1, '#33336b')], [(0, '#41557f'), (.12, '#283a63'), (.35, '#172447'), (1, '#0c1530')])
r = rp.color_ramp; r.elements[0].position, r.elements[0].color = stops[0][0], rgb(stops[0][1]); r.elements[1].position, r.elements[1].color = stops[-1][0], rgb(stops[-1][1])
for p, c in stops[1:-1]: r.elements.new(p).color = rgb(c)
nz, mp, add_, cr = n.new('ShaderNodeTexNoise'), n.new('ShaderNodeMapping'), n.new('ShaderNodeMixRGB'), n.new('ShaderNodeValToRGB')
mp.inputs['Scale'].default_value = (1.6, 1.6, 9); nz.inputs['Scale'].default_value = 2.6; nz.inputs['Detail'].default_value = 7
cr.color_ramp.elements[0].position = .5; cr.color_ramp.elements[1].position = .72; cr.color_ramp.elements[1].color = (pick(.75, .6, .12),) * 3 + (1,)
l.new(tc.outputs['Generated'], mp.inputs[0]); l.new(mp.outputs[0], nz.inputs['Vector']); l.new(nz.outputs[0], cr.inputs[0]); l.new(cr.outputs[0], add_.inputs[0]); l.new(rp.outputs[0], add_.inputs[1]); add_.inputs[2].default_value = rgb(pick('#fffaf0', '#ffc59a', '#8fa3cc'))
l.new(add_.outputs[0], bg.inputs[0]); lp, mx = n.new('ShaderNodeLightPath'), n.new('ShaderNodeMix')
# what you see through the window is painted softer than the light it gives
l.new(lp.outputs['Is Camera Ray'], mx.inputs[0]); mx.inputs[2].default_value = pick(1.9, 1.15, .42); mx.inputs[3].default_value = pick(1.0, 1.1, .42); l.new(mx.outputs[0], bg.inputs[1])
def sun(d, e, c, a):
    L = bpy.data.lights.new('s', 'SUN'); L.energy = e; L.color = c; L.angle = a; o = bpy.data.objects.new('s', L); o.rotation_euler = Vector(d).to_track_quat('-Z', 'Y').to_euler(); col.objects.link(o)
if P == 0: sun((2.9, -.75, -1.3), 9, (1, .9, .72), .02); sun((1.1, -3.7, -2.1), 2.2, (1, .92, .78), .03)
if P == 1: sun((.75, -3.5, -.62), 5, (1, .5, .22), .03); ball(2.1, (-17.5, 72, 10.4), flat('sun', '#ffd27a', 3.4), sub=4)
if P == 2: sun((1.5, -3.6, -2.3), .16, (.6, .72, 1), .03); ball(1.5, (-33, 72, 16.5), flat('moon', '#fff0cf', 3.2), sub=4)
if P == 2:
    st = flat('star', '#fff3d8', 3)
    for i in range(110): ball(random.uniform(.05, .12), (random.uniform(-48, 14), 74.5, random.uniform(13, 27)), st, sub=1)
def area(loc, d, size, e, c):
    L = bpy.data.lights.new('a', 'AREA'); L.size = size; L.energy = e; L.color = c; o = bpy.data.objects.new('a', L); o.location = loc; o.rotation_euler = Vector(d).to_track_quat('-Z', 'Y').to_euler(); o.visible_camera = False; o.visible_glossy = False; col.objects.link(o)
area((1.2, -1.6, 2.9), (-.2, 1, -.8), 2.4, pick(48, 24, 15), pick((1, .9, .78), (1, .72, .6), (1, .7, .46)))
area((-3.3, 1.7, 1.8), (1, 0, -.15), 2.2, pick(95, 30, 6), pick((.95, .97, 1), (1, .62, .56), (.5, .62, 1)))

# ---------- the seat ----------
cam = bpy.data.cameras.new('c'); cam.lens = 22; cam.sensor_width = 36; cam.dof.use_dof = True; cam.dof.focus_distance = 2.2; cam.dof.aperture_fstop = 4
o = bpy.data.objects.new('c', cam); o.location = (0, -.1, 1.3); o.rotation_euler = (math.radians(90 - 13), 0, 0); col.objects.link(o); S.camera = o
S.render.engine = 'CYCLES'; S.cycles.samples = SPP; S.cycles.use_denoising = True; S.cycles.denoiser = 'OPENIMAGEDENOISE'; S.cycles.max_bounces = 6; S.cycles.sample_clamp_indirect = 4; S.cycles.caustics_reflective = S.cycles.caustics_refractive = False
S.cycles.use_adaptive_sampling = True; S.cycles.adaptive_threshold = .03
S.render.resolution_x = W; S.render.resolution_y = int(W * 2 / 3) if SIZE is None else W; S.render.film_transparent = False
S.view_settings.view_transform = 'AgX'; S.view_settings.look = 'AgX - Medium High Contrast'; S.view_settings.exposure = pick(.12, .25, .6)
from bpy_extras.object_utils import world_to_camera_view as wv
bpy.context.view_layer.update()
print('MINE', [round(v, 4) for v in wv(S, o, Vector((MINE[0], MINE[1], T + .1)))])
if SIZE is not None:
    # only the cup on an invisible table that catches its shadow
    for x in list(S.objects):
        if x.type in ('MESH', 'CURVE', 'LIGHT'): bpy.data.objects.remove(x)
    china2 = mat('china2', '#f6ecda', .2, spec=.55, color2='#efe2cb', scale=3)
    def handle(r, z0, z1, d, t):
        tube([(r * .93, 0, z1), (r + d * .75, 0, z1 + .004), (r + d, 0, (z0 + z1) / 2 + .004), (r + d * .7, 0, z0), (r * .85, 0, z0 - .004)], t, china2)
    def art(z, k):
        for i, w in enumerate((.034, .026, .016)):
            y = -.014 + i * .017
            tube([Matrix.Rotation(.5, 3, 'Z') @ Vector(p) * k + Vector((0, 0, z)) for p in ((-w, y + .013, 0), (-w * .6, y - .003, 0), (0, y - .01, 0), (w * .6, y - .003, 0), (w, y + .013, 0))], .0032 * k, foam)
    if SIZE == 0:
        lathe([(0, .004), (.035, .004), (.06, .013), (.063, .016), (.06, .019), (.034, .011), (0, .011)], (0, 0, 0), china2, 80)
        lathe([(0, .01), (.021, .01), (.023, .015), (.032, .04), (.0345, .062), (.0325, .062), (.029, .04), (.019, .02), (0, .019)], (0, 0, 0), china2, 80); lathe([(0, .056), (.0318, .056)], (0, 0, 0), coffee, 64); handle(.033, .028, .052, .019, .004)
    elif SIZE == 1:
        cup((0, 0, 0), 1.12, 0, china2)
    elif SIZE == 2:
        lathe([(0, 0), (.04, 0), (.044, .005), (.047, .06), (.048, .108), (.0505, .114), (.047, .114), (.044, .108), (.043, .06), (.039, .01), (0, .009)], (0, 0, 0), china2, 80); lathe([(0, .104), (.0445, .104)], (0, 0, 0), coffee, 64); art(.105, .92); handle(.046, .03, .092, .036, .0068)
    else:
        lathe([(0, 0), (.046, 0), (.05, .006), (.06, .04), (.064, .1), (.064, .15), (.067, .158), (.063, .158), (.06, .15), (.059, .1), (.054, .04), (.045, .012), (0, .01)], (0, 0, 0), china2, 80); lathe([(0, .146), (.0605, .146)], (0, 0, 0), coffee, 64); art(.147, 1.2); handle(.063, .042, .128, .045, .0085)
    me = bpy.data.meshes.new('pl'); me.from_pydata([(-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0)], [], [(0, 1, 2, 3)]); g = add(me, wood); g.is_shadow_catcher = True
    area((-.5, .45, .55), (.5, -.45, -.5), .35, 7, (1, .93, .82)); area((.6, -.5, .7), (-.6, .5, -.65), .9, 5, (1, .86, .7))
    mx.inputs[2].default_value = .6
    cam.dof.use_dof = False; cam.lens = 85; o.location = (0, -1.15, .56); o.rotation_euler = (math.radians(90 - 23.5), 0, 0); S.render.film_transparent = True; S.render.image_settings.color_mode = 'RGBA'; S.view_settings.exposure = .25
S.render.filepath = out; S.render.image_settings.file_format = 'PNG'
bpy.ops.render.render(write_still=True)
