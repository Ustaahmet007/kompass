# The other rooms, built from the furniture of scene.py. usage: rooms.py <room> <tag|abend|nacht> <abs out.png> <width> <samples> [part]
# A part is a piece of the picture that changes: p1 to p4 the plant on the desk, w the full glass. "stack 3" is a pile of three books without a room.
import sys, math, random, os, json
idea, PH, out_, W_, S_ = sys.argv[1:6]
part = sys.argv[6] if len(sys.argv) > 6 else ''
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'scene.py')).read()
def cut(a, b): i = src.index(a); return src[i:src.index(b, i)]
sys.argv = ['x', PH, out_, W_, S_]
def rep(s, *prs):
    for a, b in prs:
        assert a in s, a[:60]; s = s.replace(a, b)
    return s
lib = src[:src.index('# ---------- room')]
room = cut('# ---------- room', '# ---------- my table')
table = cut('# ---------- my table', '# ---------- outside')
outside = cut('# ---------- outside', 'def area(')
area_def = cut('def area(', 'area((1.2'); area_calls = cut('area((1.2', '# ---------- the seat')
seat = cut('# ---------- the seat', 'from bpy_extras')
defs = cut('def pendant', 'pendant(.42') + cut('def armchair', 'armchair(-2.05') + cut('def cup(', 'cup((-1.1') + cut("cols = ['#8c", 'for z in (1.62')
if idea == 'terrasse': outside = rep(outside, ('for a in range(5):', 'for a in range(0):'), ("flat('sun', '#ffd27a', 3.4)", "flat('sun', '#ffc24a', 1.7)"))
exec(compile(lib, 'lib', 'exec'))
ASPECT = {'terrasse': 1.5, 'oben': 1.5, 'pinn': 2}.get(idea, 2.4); SPOTS = {}
R = random.Random(5)
def aim(loc, to, lens=22, focus=None, f=5):
    o.location = loc; o.rotation_euler = (Vector(to) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); cam.lens = lens
    cam.dof.focus_distance = focus or (Vector(to) - Vector(loc)).length; cam.dof.aperture_fstop = f
def point(loc, e, c=(1, .62, .3), r=.05):
    L = bpy.data.lights.new('pt', 'POINT'); L.energy = e; L.color = c; L.shadow_soft_size = r; q = bpy.data.objects.new('pt', L); q.location = loc; col.objects.link(q)
def shelf(x0, x1, y, zs, depth=.28, a=None, h=(.2, .3)):
    'boards along x with books, fronts looking to -y; a = matrix to turn the whole thing'
    os = [box((x1 - x0, depth, .035), ((x0 + x1) / 2, y, z), dark, bev=.003) for z in zs]
    for z in zs[:-1]:
        x = x0 + .02
        while x < x1 - .06:
            w, hh = R.uniform(.024, .055), R.uniform(*h)
            if R.random() < .05: x += R.uniform(.04, .12); continue
            os.append(box((w, R.uniform(.15, .2), hh), (x + w / 2, y - depth / 2 + .12, z + .018 + hh / 2), R.choice(books), bev=0)); x += w + .002
    if a:
        for q in os: q.matrix_world = a @ q.matrix_basis
def stack(x, y, z, n, seed=1):
    r = random.Random(seed)
    for i in range(n):
        t = r.uniform(.03, .05); w, d = r.uniform(.2, .25), r.uniform(.15, .18); a = r.uniform(-.25, .25); m = books[r.randrange(len(books))]
        box((w, d, t), (x, y, z + t / 2), m, (0, 0, a), .004); box((w - .008, d - .006, t - .014), (x + .006, y - .006, z + t / 2), paper, (0, 0, a), 0); z += t + .001
    return z
def boards(x0, x1, y0, y1, z):
    x = x0
    while x < x1:
        w = R.uniform(.15, .21); q = box((w - .003, y1 - y0, .045), (x + w / 2, (y0 + y1) / 2, z - .0225), wood, bev=.004); m2 = wood.copy(); mp_ = [n for n in m2.node_tree.nodes if n.type == 'MAPPING'][0]
        mp_.inputs['Scale'].default_value = (14, 1.1, 14); mp_.inputs['Location'].default_value = (R.uniform(0, 50), R.uniform(0, 50), 0); q.data.materials[0] = m2; x += w

if idea == 'oben':
    exec(compile(room, 'room', 'exec')); exec(compile(table, 'table', 'exec')); exec(compile(outside, 'out', 'exec')); exec(compile(area_def + area_calls, 'ar', 'exec')); exec(compile(seat, 'seat', 'exec'))
    if 1:
        aim((.15, -2.62, 3.0), (.15, 3, 1.1), 21, 3.4, 9); box((.1, 4, 3.4), (-3.42, 1.6, 1.7), wall, bev=0)
        for i_, yy in enumerate((.6, 1.9)): box((.04, .75, .55), (-3.36, yy, 1.75), wood); box((.05, .65, .45), (-3.355, yy, 1.75), mat(f'pc{i_}', '#7da0a5', .8, color2='#d7a45c', scale=3, stretch=(1, 1, 5)), bev=0)
        box((8, .09, .06), (.5, -1.3, 2.3), wood); box((8, .5, .12), (.5, -1.5, 1.35), dark, bev=0)
        x = -3.4
        while x < 4.5: q = box((1.1, .9, .05), (x + .55, -1.86, 2.4), wood, bev=.004); x += 1.103
        cup((.1, -1.7, 2.425), 1.25, -.35); candle((.95, -1.6, 2.425), .04, .07); stack(-.55, -1.6, 2.425, 2, 4); MINE = (.1, -1.7, 2.425)
        for t in range(44): box((.022, .022, .95), (-3.3 + t * .18, -1.35, 1.85), dark, bev=0)
if idea == 'terrasse':
    exec(compile(defs, 'defs', 'exec')); exec(compile(outside, 'out', 'exec')); exec(compile(area_def, 'a', 'exec')); exec(compile(seat, 'seat', 'exec'))
    boards(-5, 5, -1, 4.1, 0)
    for x in [i * .16 - 4.8 for i in range(61)]: box((.025, .025, .85), (x, 4, .45), dark, bev=0)
    box((10, .08, .05), (0, 4, .9), wood)
    for x in (-3.4, 0, 3.4): box((.09, .09, 3.2), (x, 4.03, 1.6), darkv)
    for k in range(-1, 1):
        pts = [(3.4 * k + 3.4 * i / 14, 4, 2.62 - .36 * math.sin(math.pi * i / 14)) for i in range(15)]; tube(pts, .006, dark)
        for i, p in enumerate(pts[1:-1]): ball(.034, (p[0], p[1], p[2] - .05), bulb, (1, 1, 1.25), 2)
    for x in (-2.6, -1.5, 1.4, 2.5):
        box((.7, .2, .18), (x, 3.86, .83), terra)
        plant((x - .15, 3.86, .9), .3, 16, .2, .05, leafs, .8); plant((x + .15, 3.86, .9), .3, 16, .2, .05, leafs, .8)
        for i in range(12): ball(.035, (x + R.uniform(-.33, .33), 3.8 + R.uniform(-.08, .06), 1.12 + R.uniform(-.06, .16)), R.choice([mustard, mat('bl', '#c5563f', .8), mat('bl2', '#efd9c2', .8)]), sub=2, rough=.3)
    boards(-2.6, 2.6, .1, 1.75, .75)
    MINE = (-.06, 1.3, .75); cup(MINE, 1.3, -.35); candle((.62, 1.58, .75), .045, .09)
    box((.24, .17, .035), (-.72, 1.42, .768), books[2], (0, 0, .3), .004); box((.22, .16, .03), (-.72, 1.42, .802), books[1], (0, 0, .05), .004)
    armchair(-1.5, 2.6, -2.3 + math.pi, velvet); armchair(1.55, 2.6, 2.3 + math.pi, leather)
    area((1, -1.5, 2.8), (-.2, 1, -.6), 2.5, pick(30, 45, 26), pick((1, .93, .82), (1, .68, .5), (1, .72, .45)))
    aim((0, -.2, 1.42), (0, 4, .53), 22, 2.2, 6)
    if P: [point((x, 3.7, 2.5), pick(0, 9, 22), (1, .66, .34), .1) for x in (-1.7, 1.7)]

if idea == 'kamin':
    exec(compile(defs, 'defs', 'exec')); exec(compile(outside, 'out', 'exec')); exec(compile(area_def, 'a', 'exec')); exec(compile(seat, 'seat', 'exec'))
    box((.1, 9, 4.6), (-3.6, 1.5, 2.2), green, bev=0); box((.1, 9, 4.6), (3.6, 1.5, 2.2), green, bev=0); box((8, .1, 4.6), (0, -2.6, 2.2), green, bev=0)
    y = 3.4; box((9, 7, .1), (0, .5, -.05), floor, bev=0); box((9, 7, .1), (0, .5, 2.95), wall, bev=0)
    def wp(x0, x1, z0, z1, m=green): box((x1 - x0, .2, z1 - z0), ((x0 + x1) / 2, y + .1, (z0 + z1) / 2), m, bev=0)
    wp(-4, -2.55, 0, 3); wp(-2.55, -1.6, 0, .95); wp(-2.55, -1.6, 2.4, 3); wp(-1.6, 4, 0, 3)
    for x in (-2.55, -2.075, -1.6): box((.07, .12, 1.5), (x, y - .02, 1.68), darkv)
    for z in (.95, 1.85, 2.4): box((1.02, .12, .07), (-2.075, y - .02, z), dark)
    box((1.2, .3, .05), (-2.075, y - .1, .9), wood)
    # fireplace of rough bricks
    br = [mat(f'br{i}', c, .95, color2=c2, scale=14, bump=.4) for i, (c, c2) in enumerate((('#9c5a42', '#8a4b36'), ('#a8674b', '#965740'), ('#8b4e3b', '#7a4231')))]
    cx = -.45; fy = y - .28; box((1.5, .3, 1.2), (cx, y - .1, .6), mat('mortar', '#6d5546', .95), bev=0)
    for r_ in range(15):
        z = .04 + r_ * .08
        for k in range(9):
            x = cx - .75 + (k + (.5 if r_ % 2 else 0)) * .18
            if x > cx + .72 or (abs(x + .02 - cx) < .47 and z < .78): continue
            box((.17, .1, .07), (x + .03, fy + R.uniform(-.006, .006), z), R.choice(br), bev=.008)
    black = mat('soot', '#1a1210', .95); box((.94, .06, .76), (cx, fy + .03, .4), black, bev=0)
    box((1.8, .42, .07), (cx, fy - .02, 1.26), wood); box((1.8, .5, .05), (cx, fy - .22, .02), br[2])
    for i, (dx, a) in enumerate(((-.16, .15), (.14, -.2), (0, .05))): lathe([(0, -.26), (.055, -.26), (.06, 0), (.052, .26), (0, .26)], (cx + dx * .5, fy - .15 - .05 * i, .12 + .09 * (i == 2)), mat('log', '#4a2f20', .95, color2='#6b4630', scale=10, bump=.4), 14, (0, math.pi / 2, a))
    f1, f2, f3 = flat('f1', '#ff4400', 1.1), flat('f2', '#ff7a08', 1.6), flat('f3', '#ffb428', 2.2)
    for m, n_, h, yy in ((f1, 9, .42, -.1), (f2, 7, .31, -.16), (f3, 5, .19, -.21)):
        for i in range(n_):
            t = (i - (n_ - 1) / 2) / n_; L = h * (1 - 1.5 * abs(t)) * R.uniform(.8, 1.15); me = leaf_mesh(L, L * .24, R.uniform(-.2, .2), .1); add(me, m, 'fl', (cx + t * .62, fy + yy, .16), (math.pi / 2, R.uniform(-.25, .25), 0), True)
    point((cx, fy - .32, .35), 60, (1, .45, .14), .12); point((cx, fy - .8, .7), 12, (1, .5, .2), .2)
    for x in (cx - .72, cx - .58, cx + .7): candle((x, fy - .05, 1.297), .035, R.uniform(.07, .1))
    lathe([(0, 0), (.06, 0), (.08, .13), (.07, .13), (.05, .1), (0, .1)], (cx + .4, fy, 1.296), glaze); trail((cx + .4, fy - .03, 1.43), 10, .4, leafs)
    box((.62, .03, .48), (cx - .05, y - .03, 1.75), wood); box((.54, .04, .4), (cx - .05, y - .035, 1.75), mat('pic', '#7da0a5', .8, color2='#d7a45c', scale=3, stretch=(1, 1, 5)), bev=0)
    # shelf with a few books that show how far you are
    shelf(.72, 2.6, y - .15, [.35, .75, 1.15, 1.55, 1.95, 2.35])
    for x in (.7, 2.62): box((.04, .3, 2.4), (x, y - .15, 1.2), darkv)
    lathe([(0, .012), (1.25, .012), (1.27, .004)], (.1, 2.05, 0), mat('rug', '#a8573c', 1, color2='#c98a4e', scale=5), 72); lathe([(.95, .0135), (1.05, .0135)], (.1, 2.05, 0), paper, 72)
    armchair(1.02, 2.25, .75, leather)
    on = lambda M, q: setattr(q, 'matrix_world', M @ q.matrix_basis)
    bl = Matrix.Translation((.98, 2.0, .51)) @ Matrix.Rotation(-.75, 4, 'Z')
    lathe([(0, .5), (.24, .5), (.25, .515), (.24, .53), (0, .53)], (.33, 1.95, 0), wood); lathe([(.025, 0), (.025, .5)], (.33, 1.95, 0), brass, 16)
    cup((.27, 1.88, .53), 1.15, -.3); stack(.42, 2.04, .53, 2, 4)
    lathe([(0, .02), (.15, .01), (.15, 0)], (1.75, 2.75, 0), brass); tube([(1.75, 2.75, 0), (1.75, 2.75, 1), (1.75, 2.75, 1.5)], .012, brass); lathe([(.12, .24), (.2, 0)], (1.75, 2.75, 1.45), mat('sh', '#f3d9a6', .8, emit=1), 40); point((1.75, 2.75, 1.52), 22)
    basket = mat('basket', '#a87a45', .95, color2='#8a6034', scale=30, bump=.4); lathe([(0, 0), (.17, 0), (.21, .26), (.19, .26), (.16, .02)], (-1.55, 2.75, 0), basket)
    for i in range(6): lathe([(0, -.2), (.045, -.2), (.045, .2), (0, .2)], (-1.62 + .035 * i, 2.72 + .03 * (i % 3), .24 + .03 * (i % 2)), mat('log2', '#6b4630', .95), 12, (.3 * (i % 3 - 1), .35 * (i % 2 * 2 - 1), 0))
    cushion((.5, .5, .2), (-.75, 1.75, .1), velvet, (0, 0, .3))
    area((.3, -1.2, 2.5), (0, 1, -.6), 2, pick(95, 60, 42), pick((1, .93, .82), (1, .72, .55), (1, .74, .52)))
    if P < 2: area((-2.3, 2.6, 1.9), (.8, -.7, -.5), .9, pick(60, 26, 0), pick((.93, .97, 1), (1, .55, .5), (1, 1, 1)))
    aim((.1, -.55, 1.3), (.08, 3.2, .88), 23, 2.9, 6)
    SPOTS['panes'] = [[(a, y - .05, z0), (b, y - .05, z0), (b, y - .05, z1), (a, y - .05, z1)] for a, b in ((-2.51, -2.11), (-2.04, -1.64)) for z0, z1 in ((.99, 1.81), (1.89, 2.36))]; SPOTS['fire'] = (cx, fy - .1, .32)

if idea == 'tisch':
    exec(compile(defs, 'defs', 'exec')); exec(compile(outside, 'out', 'exec')); exec(compile(area_def, 'a', 'exec')); exec(compile(seat, 'seat', 'exec'))
    y = 2.1; T = .75; boards(-2, 2, .1, 1.95, T)
    def wp(x0, x1, z0, z1): box((x1 - x0, .15, z1 - z0), ((x0 + x1) / 2, y + .08, (z0 + z1) / 2), wall, bev=0)
    wp(-3, -.95, 0, 3); wp(.95, 3, 0, 3); wp(-.95, .95, 0, .95); wp(-.95, .95, 2.4, 3)
    for x in (-.95, 0, .95): box((.06, .1, 1.5), (x, y - .01, 1.67), darkv)
    for z in (.95, 1.95, 2.4): box((1.95, .1, .06), (0, y - .01, z), dark)
    box((2.1, .22, .04), (0, y - .1, .93), wood)
    curt = mat('curt', '#e9d6b2', .95, sub=.2)
    for s_ in (-1, 1):
        for i in range(7): lathe([(.035, 0), (.045, .8), (.035, 1.7)], (s_ * (1.0 + i * .055), y - .14 + .02 * (i % 2), .8), curt, 16)
    tube([(-1.5, y - .14, 2.5), (0, y - .14, 2.5), (1.5, y - .14, 2.5)], .012, brass)
    # the plant that grows with the habits, and its little scale
    lathe([(0, 0), (.075, 0), (.1, .15), (.108, .15), (.108, .175), (.09, .175), (.085, .14), (0, .14)], (-.82, 1.35, T), terra); st_ = int(part[1]) if part[:1] == 'p' else 0
    random.seed(11); plant((-.82, 1.35, T + .13), (.12, .2, .28, .36, .43)[st_], (5, 10, 15, 20, 26)[st_], (.13, .17, .2, .22, .24)[st_], .06, leafs, .8)
    for i in range(6 if st_ == 4 else 2 if st_ == 3 else 0):
        q = Vector((-.82 + math.cos(i * 1.9) * .11, 1.27 + math.sin(i * 1.9) * .08, T + .47 + .035 * i)); ball(.013, q, mustard, sub=2)
        for k in range(7): add(leaf_mesh(.04, .012, .1), mat('pt', '#f2ddc0', .7), 'p', q, (.2, 0, k * .9), True)
    # water: three quarters are done
    def clear(name, tint, k):
        m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; n.clear()
        t, g, mx_, f, ou = n.new('ShaderNodeBsdfTransparent'), n.new('ShaderNodeBsdfGlossy'), n.new('ShaderNodeMixShader'), n.new('ShaderNodeLayerWeight'), n.new('ShaderNodeOutputMaterial')
        t.inputs[0].default_value = rgb(tint); g.inputs['Roughness'].default_value = .05; f.inputs[0].default_value = k
        l.new(f.outputs['Facing'], mx_.inputs[0]); l.new(t.outputs[0], mx_.inputs[1]); l.new(g.outputs[0], mx_.inputs[2]); l.new(mx_.outputs[0], ou.inputs[0]); return m
    gl, wt = clear('gl', '#f1f7f6', .3), clear('wt', '#7cc8de', .1)
    G = (-.4, 1.16, T); lathe([(0, 0), (.04, 0), (.05, .17), (.0475, .17), (.038, .01), (0, .01)], G, gl, 64)
    if part == 'w': lathe([(0, .012), (.0372, .012), (.0452, .145), (0, .145)], G, wt, 64)
    # sketchbook with a drawing of the lake
    M = Matrix.Translation((-.06, .98, T)) @ Matrix.Rotation(.1, 4, 'Z'); put = lambda q: setattr(q, 'matrix_world', M @ q.matrix_basis)
    put(box((.42, .3, .014), (0, 0, .007), books[7], bev=.003)); put(box((.405, .285, .006), (0, 0, .017), paper, bev=.001))
    pen = mat('pen', '#4a4a52', .9)
    line = lambda ps, r_=.0011: put(tube([(a_, b_, .0215) for a_, b_ in ps], r_, pen))
    line([(-.17, .0), (-.1, .06), (-.05, .02), (.02, .1), (.08, .03), (.12, .05), (.17, .0)]); line([(-.17, -.02), (0, -.022), (.17, -.02)]); line([(-.02, -.05), (.03, -.065), (.08, -.05)]); line([(.03, -.05), (.03, .0), (.03, .03)]); line([(.03, .028), (.05, -.01), (.07, -.042)])
    for i in range(6): line([(-.15 + .02 * i, -.05 - .012 * i), (-.11 + .03 * i, -.052 - .012 * i), (-.07 + .03 * i, -.05 - .012 * i)], .0007)
    for i, c in enumerate((1, 0, 2)): lathe([(0, 0), (.0045, .014), (.0045, .16), (0, .16)], (.16 + .02 * i, .93 + .02 * i, T + .03), books[c], 8, (math.pi / 2, 0, .5 + .15 * i))
    # chess
    cb = Matrix.Translation((.56, 1.18, T)) @ Matrix.Rotation(-.28, 4, 'Z'); lt, dk = mat('lt', '#e8cf9f', .4), mat('dk', '#7a4527', .4); q = box((.46, .46, .025), (0, 0, .0125), dark); q.matrix_world = cb @ q.matrix_basis
    for i in range(8):
        for j in range(8): q = box((.05, .05, .004), (-.175 + i * .05, -.175 + j * .05, .0265), (dk, lt)[(i + j) % 2], bev=0); q.matrix_world = cb @ q.matrix_basis
    pw, pb = mat('pw', '#f1e2c2', .35), mat('pb', '#3b241a', .35)
    base = [(0, 0), (.017, 0), (.017, .006), (.01, .014), (.007, .03)]
    prof = {'p': base + [(.006, .034), (.011, .04), (.0105, .048), (0, .053)], 'r': base + [(.008, .05), (.013, .054), (.013, .066), (.008, .066), (0, .062)], 'b': base + [(.006, .05), (.011, .056), (.008, .07), (0, .08)], 'q': base + [(.007, .06), (.013, .078), (.008, .08), (.004, .084), (0, .09)], 'k': base + [(.008, .064), (.013, .084), (.006, .088), (.003, .1), (0, .102)]}
    for i, c in enumerate('rbbqkbbr'):
        for m, j, f in ((pw, 0, c), (pw, 1, 'p'), (pb, 7, c), (pb, 6, 'p')):
            jj = {(pw, 1, 4): 3, (pb, 6, 4): 4, (pw, 1, 3): 2, (pb, 6, 2): 5}.get((m, j, i), j); q = lathe(prof[f], (-.175 + i * .05, -.175 + jj * .05, .0285), m, 20); q.matrix_world = cb @ q.matrix_basis
    zt = stack(-1.0, 1.04, T, 3, 3); cup((.2, 1.5, T), 1.15, -.3)
    lathe([(0, 0), (.08, 0), (.08, .015), (0, .02)], (1.05, 1.62, T), brass); tube([(1.05, 1.62, T), (1.07, 1.62, T + .28), (.9, 1.56, T + .47)], .008, brass); lathe([(.02, .08), (.035, .07), (.095, 0), (.09, 0), (.03, .065)], (.88, 1.55, T + .4), green, 40, (.15, .3, 0)); ball(.025, (.88, 1.55, T + .42), bulb, sub=2)
    area((-.5, -1, 2.3), (.2, 1, -.7), 2, pick(26, 20, 15), pick((1, .92, .8), (1, .74, .58), (1, .74, .5)))
    if P: point((.87, 1.52, T + .39), pick(0, 5, 8), (1, .7, .4), .03)
    box((.1, 9, 4.6), (-3.6, 1.5, 2.2), wall, bev=0); box((.1, 9, 4.6), (3.6, 1.5, 2.2), wall, bev=0); box((8, .1, 4.6), (0, -2.6, 2.2), wall, bev=0)
    S.cycles.max_bounces = 16; S.cycles.transmission_bounces = 16; S.cycles.transparent_max_bounces = 16; S.view_settings.exposure = pick(.1, .2, .45)
    aim((0, -.25, 1.42), (0, 1.5, .98), 23, 1.6, 7)
    SPOTS['panes'] = [[(a, y - .04, z0), (b, y - .04, z0), (b, y - .04, z1), (a, y - .04, z1)] for a, b in ((-.92, -.03), (.03, .92)) for z0, z1 in ((.98, 1.92), (1.98, 2.37))]
    SPOTS['water'] = [(G[0], G[1], T + .012), (G[0], G[1], T + .145)]; SPOTS['glass'] = [(G[0] + a, G[1] + b, T + c) for a in (-.075, .075) for b in (-.05, .05) for c in (-.02, .19)]; SPOTS['plant'] = [(-.82 + a, 1.35 + b, T + c) for a in (-.37, .33) for b in (-.1, .1) for c in (.1, .8)]; SPOTS['books'] = [(-1.0 + a, 1.04 + b, T + c) for a in (-.15, .15) for b in (-.1, .1) for c in (0, .13)]

if idea == 'bib':
    exec(compile(defs, 'defs', 'exec')); exec(compile(outside, 'out', 'exec')); exec(compile(area_def, 'a', 'exec')); exec(compile(seat, 'seat', 'exec'))
    box((.1, 9, 4.6), (-3.6, 1.5, 2.2), green, bev=0); box((.1, 9, 4.6), (3.6, 1.5, 2.2), green, bev=0); box((8, .1, 4.6), (0, -2.6, 2.2), green, bev=0)
    y = 6; box((9, 11, .1), (0, 2, -.05), floor, bev=0); box((9, 11, .1), (0, 2, 4.35), dark, bev=0)
    def wp(x0, x1, z0, z1): box((x1 - x0, .2, z1 - z0), ((x0 + x1) / 2, y + .1, (z0 + z1) / 2), green, bev=0)
    wp(-4, -.8, 0, 4.4); wp(.8, 4, 0, 4.4); wp(-.8, .8, 0, 1.2)
    # a round arch above the window
    v = []; fc = []
    for i in range(25): t = math.pi * i / 24; v += [(-.8 * math.cos(t), y, 2.8 + .8 * math.sin(t)), (-.8 * math.cos(t), y, 4.4)]
    for i in range(24): fc.append((2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1))
    me = bpy.data.meshes.new('arch'); me.from_pydata(v, [], fc); me.update(); add(me, green)
    tube([(-.8, y - .04, 1.2), (-.8, y - .04, 2.4), (-.8, y - .04, 2.8)], .035, dark); tube([(.8, y - .04, 1.2), (.8, y - .04, 2.4), (.8, y - .04, 2.8)], .035, dark); tube([(-.8 * math.cos(math.pi * i / 16), y - .04, 2.8 + .8 * math.sin(math.pi * i / 16)) for i in range(17)], .035, dark)
    for x in (-.27, .27): box((.03, .05, 2.4), (x, y - .03, 2.35), darkv, bev=0)
    for z in (1.2, 1.75, 2.3, 2.8): box((1.65, .06, .04), (0, y - .03, z), dark, bev=0)
    zs = [.12 + .4 * i for i in range(10)]
    for s_ in (-1, 1):
        shelf(-2.9, 2.9, 0, zs, a=Matrix.Translation((s_ * 2.35, 2.9, 0)) @ Matrix.Rotation(-s_ * math.pi / 2, 4, 'Z'), h=(.22, .33))
        for yy in (0, 1.45, 2.9, 4.35, 5.8): box((.32, .06, 4.1), (s_ * 2.33, yy, 2), darkv)
        shelf(.95 if s_ > 0 else -2.15, 2.15 if s_ > 0 else -.95, y - .15, zs, h=(.22, .33)); box((.05, .32, 4.1), (s_ * .93, y - .16, 2), darkv)
    # a ladder
    for dx in (-.0, .42): tube([(1.45, 3.2 + dx, 0), (1.8, 3.2 + dx, 1.6), (2.15, 3.2 + dx, 3.2)], .02, wood)
    for i in range(9): tube([(1.5 + .073 * i, 3.2, .25 + .33 * i), (1.5 + .073 * i, 3.4, .25 + .33 * i), (1.5 + .073 * i, 3.62, .25 + .33 * i)], .014, wood)
    T = .75; boards(-1.15, 1.15, .1, 4.3, T)
    def banker(x, yy):
        lathe([(0, 0), (.08, 0), (.075, .02), (.012, .03), (.012, .27), (0, .27)], (x, yy, T), brass, 32)
        g = mat('bank', '#2f8a5c', .25, emit=.5, sub=.1); v = []; fc = []
        for i in range(13):
            t = math.pi * i / 12; v += [(x + s2 * .15, yy + .075 * math.cos(t), T + .27 + .065 * math.sin(t)) for s2 in (-1, 1)]
        for i in range(12): fc.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
        me = bpy.data.meshes.new('b'); me.from_pydata(v, [], fc); me.update(); add(me, g, smooth=True); box((.26, .02, .02), (x, yy, T + .29), bulb, bev=0); point((x, yy, T + .245), 5, (1, .75, .42), .04)
    for yy in (1.75, 2.9, 4.0): banker(-.72, yy); banker(.72, yy)
    pendant(0, 4.4, 2.6, .24)
    area((0, -1.4, 3), (0, 1, -.6), 2.4, pick(120, 80, 50), pick((1, .92, .8), (1, .74, .56), (1, .76, .54)))
    if P < 2: area((0, 5.6, 2.6), (0, -1, -.35), 1.2, pick(120, 60, 0), pick((.95, .98, 1), (1, .55, .5), (1, 1, 1)))
    aim((0, -.3, 1.5), (0, 5, .98), 21, 3, 6)
    SPOTS['panes'] = [[(-.76, y - .05, 1.24), (.76, y - .05, 1.24), (.76, y - .05, 2.8)] + [(.76 * math.cos(math.pi * i / 8), y - .05, 2.8 + .76 * math.sin(math.pi * i / 8)) for i in range(1, 8)] + [(-.76, y - .05, 2.8)]]

if idea == 'pinn':
    exec(compile(defs, 'defs', 'exec')); exec(compile(outside, 'out', 'exec')); exec(compile(area_def, 'a', 'exec')); exec(compile(seat, 'seat', 'exec'))
    y = 2; box((8, .1, 4), (0, y + .05, 1.5), green, bev=0); box((8, 6, .1), (0, -.5, -.05), floor, bev=0)
    cork = mat('cork', '#c39a63', .95, color2='#a97d48', scale=60, bump=.5); box((2.7, .03, 1.02), (0, y - .015, 1.62), cork, bev=0)
    for x in (-1.37, 1.37): box((.06, .06, 1.12), (x, y - .03, 1.62), darkv)
    for z in (1.09, 2.15): box((2.8, .06, .06), (0, y - .03, z), dark)
    pp = [mat(f'pp{i}', c, .9) for i, c in enumerate(('#f6ecd6', '#f3cf86', '#bcd3b4', '#efb79c', '#b9cfdc'))]
    pinm = [mat(f'pin{i}', c, .25, spec=.6) for i, c in enumerate(('#b8402c', '#2f6b57', '#d9982f', '#34506e'))]; tk = mat('tk', '#3a2a20', .9); tk2 = mat('tk2', '#a3402b', .9)
    T = .8; box((5, .75, .05), (0, 1.55, T), wood)
    crumple = lambda p, r_: ball(r_, p, R.choice(pp), (1, 1, .9), 3, .34)
    basket = mat('basket', '#a87a45', .95, color2='#7f5830', scale=34, bump=.5); lathe([(0, 0), (.12, 0), (.155, .24), (.145, .24), (.11, .01), (0, .01)], (1.12, 1.42, T + .025), basket)
    for i in range(11): crumple((1.12 + R.uniform(-.09, .09), 1.42 + R.uniform(-.09, .09), T + .2 + R.uniform(0, .11)), R.uniform(.04, .055))
    crumple((.8, 1.36, T + .065), .045); crumple((.7, 1.22, T + .06), .038); SPOTS['board'] = [(-1.33, y - .04, 1.13), (1.33, y - .04, 2.11)]; SPOTS['basket'] = (1.12, 1.42, T + .27)
    lathe([(0, 0), (.045, 0), (.05, .12), (.046, .12), (.042, .01), (0, .01)], (-1.0, 1.55, T + .025), glaze)
    for i in range(6): a = i * 1.05; lathe([(0, 0), (.005, 0), (.005, .19), (0, .205)], (-1.0 + .02 * math.cos(a), 1.55 + .02 * math.sin(a), T + .05), books[i], 8, (.16 * math.sin(a), .16 * math.cos(a), 0))
    cup((-.62, 1.42, T + .025), 1.2, -.3); stack(-.2, 1.6, T + .025, 2, 6)
    lathe([(0, 0), (.06, 0), (.08, .12), (.07, .12), (0, .1)], (.3, 1.65, T + .025), terra); plant((.3, 1.65, T + .12), .16, 14, .13, .035, leafs, .8)
    area((-1.6, -.4, 2.7), (.7, 1, -.5), .9, pick(62, 40, 34), pick((1, .87, .68), (1, .7, .5), (1, .68, .4))); area((1.4, -1, 1.6), (-.5, 1, 0), 2, pick(14, 6, 3), pick((.9, .95, 1), (1, .7, .6), (.8, .8, 1)))
    box((.1, 7, 4), (-4, -.5, 2), wall, bev=0); box((.1, 7, 4), (4, -.5, 2), wall, bev=0); box((8, .1, 4), (0, -3.5, 2), wall, bev=0); box((8, 7, .1), (0, -.5, 3.6), wall, bev=0)
    aim((0, -.62, 1.55), (0, 2, 1.45), 27, 2.6, 8)

if idea in ('stack', 'ball'):
    # cut out like the cups in scene.py: only the thing itself and its shadow
    exec(compile(defs, 'defs', 'exec')); exec(compile(area_def, 'a', 'exec')); exec(compile(seat, 'seat', 'exec')); ASPECT = 1
    me = bpy.data.meshes.new('pl'); me.from_pydata([(-2, -2, 0), (2, -2, 0), (2, 2, 0), (-2, 2, 0)], [], [(0, 1, 2, 3)]); g = add(me, wood); g.is_shadow_catcher = idea == 'stack'
    if idea == 'stack': stack(0, 0, 0, int(part), 5)
    else: bpy.data.objects.remove(g); ball(.1, (0, 0, .16), paper, (1, 1, .9), 3, .34)
    area((-.7, .4, .9), (.7, -.4, -.8), .5, 14, (1, .9, .74)); area((.9, -.9, 1), (-.7, .7, -.75), 1.2, 12, (1, .84, .66))
    cam.dof.use_dof = False; aim((0, -1.6, .62), (0, 0, .16), 100); S.render.film_transparent = True; S.render.image_settings.color_mode = 'RGBA'; S.view_settings.exposure = .3

S.render.resolution_y = round(int(W_) / ASPECT)
from bpy_extras.object_utils import world_to_camera_view as wv
bpy.context.view_layer.update()
pj = lambda p: (lambda v: [round(v.x * 100, 2), round((1 - v.y) * 100, 2)])(wv(S, o, Vector(p)))
flat_ = lambda v: pj(v) if isinstance(v, tuple) else [flat_(x) for x in v]
if idea in ('oben', 'terrasse'): SPOTS['cup'] = (MINE[0], MINE[1], MINE[2] + .1)
if idea == 'terrasse': SPOTS['panes'] = [[(-9, 3.9, .98), (9, 3.9, .98), (9, 3.9, 6), (-9, 3.9, 6)]]
if idea == 'oben': SPOTS['panes'] = [[(wx0 + k * (wx1 - wx0) / 3 + .05, Y - .06, z0), (wx0 + (k + 1) * (wx1 - wx0) / 3 - .05, Y - .06, z0), (wx0 + (k + 1) * (wx1 - wx0) / 3 - .05, Y - .06, z1), (wx0 + k * (wx1 - wx0) / 3 + .05, Y - .06, z1)] for k in range(3) for z0, z1 in ((wz0 + .05, 2.38), (2.46, wz1 - .04))]
spots = {k: flat_(v) for k, v in SPOTS.items()}
if part and idea == 'tisch':
    c = spots['plant' if part[0] == 'p' else 'glass']; x0, x1, y0, y1 = max(0, min(p[0] for p in c)), max(p[0] for p in c), max(0, min(p[1] for p in c)), min(100, max(p[1] for p in c)); spots['crop'] = [x0, y0, x1, y1]
    rr = S.render; rr.use_border = rr.use_crop_to_border = True; rr.border_min_x, rr.border_max_x, rr.border_min_y, rr.border_max_y = x0 / 100, x1 / 100, 1 - y1 / 100, 1 - y0 / 100
json.dump(spots, open(out_[:-4] + '.json', 'w'))
S.render.filepath = out_
bpy.ops.render.render(write_still=True)
