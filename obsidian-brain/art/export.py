# Puts the paintings and the cut-out cups where Brain bundles them from. usage: export.py <folder with g-*.png and gc*.png> <src/cafe>
import json, os, sys
import numpy as np
from PIL import Image
src, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True)
for p in ('tag', 'abend', 'nacht'): Image.open(f'{src}/g-{p}.png').convert('RGB').save(f'{out}/{p}.webp', quality=74, method=6)
sizes = []
for i in range(4):
    im = Image.open(f'{src}/gc{i}.png'); a = np.asarray(im)[..., 3].astype(float) / 255
    # the faint far end of the shadow is let go
    a = np.clip((a - .06) / .94, 0, 1); ys, xs = np.where(a > .02); x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    solid = np.where((a > .9).any(1))[0]; y1 = min(y1, solid.max() + 26)
    # and nowhere does the shadow end in a line
    h, w = a.shape; Y, X = np.mgrid[0:h, 0:w]; soft = np.clip(np.minimum(np.minimum(X - x0, x1 - 1 - X) / 60, (y1 - 1 - Y) / 26), 0, 1)
    a = np.where(a > .9, a, a * soft * soft * (3 - 2 * soft))
    d = np.dstack([np.asarray(im)[..., :3], (a * 255).round().astype(np.uint8)])[y0:y1, x0:x1]
    Image.fromarray(d.astype(np.uint8), 'RGBA').save(f'{out}/cup{i}.webp', quality=82, method=6)
    sizes.append({'w': int(x1 - x0), 'h': int(y1 - y0), 'x': int(im.width // 2 - x0), 'top': 22 + i * 6})
json.dump(sizes, open(f'{out}/cups.json', 'w')); print(sizes)
