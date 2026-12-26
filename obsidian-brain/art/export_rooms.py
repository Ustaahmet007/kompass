# Paints the renders of rooms.py and puts them where Brain bundles them from. usage: export_rooms.py <folder with renders> <src/cafe>
import json, math, os, subprocess, sys
import numpy as np
from PIL import Image
src, out = sys.argv[1], sys.argv[2]; here = os.path.dirname(os.path.abspath(__file__)); Q = 72
def paint(a, b, r, *more): subprocess.run([sys.executable, f'{here}/paint.py', a, b, str(r), *more], check=True)
spots = {}
# the first seat comes from scene.py: its camera stands at (0, -.1, 1.3) and looks 13 degrees down
def seat(x, y, z):
    a = math.radians(13); dy, dz = y + .1, z - 1.3; d = dy * math.cos(a) - dz * math.sin(a); u = dy * math.sin(a) + dz * math.cos(a); f = 22 / 36
    return [round((.5 + f * x / d) * 100, 2), round((.5 - f * u / d * 1.5) * 100, 2)]
w = 3.1 / 3
spots['fenster'] = {'cup': [47.3, 57.2], 'panes': [[seat(-2.75 + k * w + .05, 4.54, z0), seat(-2.75 + (k + 1) * w - .05, 4.54, z0), seat(-2.75 + (k + 1) * w - .05, 4.54, z1), seat(-2.75 + k * w + .05, 4.54, z1)] for k in range(3) for z0, z1 in ((.9, 2.38), (2.46, 2.91))]}
for room, phases in {'terrasse': 3, 'oben': 3, 'kamin': 3, 'tisch': 3, 'bib': 3, 'pinn': 2}.items():
    for p in ('tag', 'nacht', 'abend')[:phases]:
        raw, done = f'{src}/{room}-{p}.png', f'{src}/{room}-{p}-g.png'; im = Image.open(raw).convert('RGB'); paint(raw, done, round(im.width / 257, 1))
        Image.open(done).convert('RGB').save(f'{out}/{room}-{p}.webp', quality=Q, method=6); spots[room] = json.load(open(f'{src}/{room}-{p}.json'))
        if room != 'tisch': continue
        for part in ('p1', 'p2', 'p3', 'p4', 'w'):
            # the changed piece goes back into the whole picture and is painted there, so the strokes around it stay the same
            c = json.load(open(f'{src}/{room}-{p}{part}.json'))['crop']; piece = Image.open(f'{src}/{room}-{p}{part}.png').convert('RGB'); x, y = round(c[0] / 100 * im.width), round(c[1] / 100 * im.height); m = 48
            whole = im.copy(); whole.paste(piece, (x, y)); box = (max(0, x - m), max(0, y - m), min(im.width, x + piece.width + m), min(im.height, y + piece.height + m)); whole.crop(box).save(f'{src}/t.png'); paint(f'{src}/t.png', f'{src}/t-g.png', round(im.width / 257, 1))
            a = np.asarray(Image.open(f'{src}/t-g.png').convert('RGB'))[y - box[1]:y - box[1] + piece.height, x - box[0]:x - box[0] + piece.width]; h, w_ = a.shape[:2]; Y, X = np.mgrid[0:h, 0:w_]
            left = np.full_like(X, 99) if x < 2 else X; top = np.full_like(Y, 99) if y < 2 else Y
            soft = np.clip(np.minimum(np.minimum(left, w_ - 1 - X), np.minimum(top, h - 1 - Y)) / 12, 0, 1)
            Image.fromarray(np.dstack([a, (soft * 255).astype(np.uint8)]).astype(np.uint8), 'RGBA').save(f'{out}/{room}-{p}-{part}.webp', quality=Q, method=6)
            spots['tisch' ].setdefault('parts', {}); PARTS = globals().setdefault('PARTS_', {}); PARTS['w' if part == 'w' else 'p'] = [round(v, 2) for v in (x / im.width * 100, y / im.height * 100, piece.width / im.width * 100, piece.height / im.height * 100)]
spots['tisch']['parts'] = PARTS_
# piles of books and a crumpled note, cut out
sizes = []
for n in list(range(1, 9)) + ['ball']:
    f = f'{src}/ball-tag' if n == 'ball' else f'{src}/stack-tag{n}'; paint(f + '.png', f + '-g.png', 2.4)
    im = np.asarray(Image.open(f + '-g.png').convert('RGBA')); a = np.clip((im[..., 3] / 255 - .07) / .93, 0, 1); ys, xs = np.where(a > .5 if n == 'ball' else a > .02); x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    h, w_ = a.shape; Y, X = np.mgrid[0:h, 0:w_]; soft = np.clip(np.minimum(np.minimum(X - x0, x1 - 1 - X) / 50, (y1 - 1 - Y) / 22), 0, 1); a = np.where(a > .9, a, a * soft * soft * (3 - 2 * soft))
    solid = np.where((a > .9).any(0))[0]; Image.fromarray(np.dstack([im[..., :3], (a * 255).astype(np.uint8)])[y0:y1, x0:x1].astype(np.uint8), 'RGBA').save(f'{out}/{"ball" if n == "ball" else f"stack{n}"}.webp', quality=78, method=6)
    if n != 'ball': sizes.append({'w': int(x1 - x0), 'h': int(y1 - y0), 'x': int((solid.min() + solid.max()) / 2 - x0)})
spots['stacks'] = sizes
json.dump(spots, open(f'{out}/spots.json', 'w'), separators=(',', ':')); print(json.dumps(spots)[:900])
