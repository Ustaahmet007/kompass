# Turns a render into a painting: an anisotropic Kuwahara filter gives brush strokes that follow the shapes, then the bristles of the brush and a little canvas.
import cv2, numpy as np, sys
src, out, R = sys.argv[1], sys.argv[2], float(sys.argv[3])
raw = cv2.imread(src, cv2.IMREAD_UNCHANGED).astype(np.float32) / 255
alpha = raw[..., 3] if raw.shape[2] == 4 else None
im = raw[..., :3]
H, W = im.shape[:2]
if len(sys.argv) > 4:
    # x,y,radius of a low sun as parts of the width: gold in the disc, and its glow over everything around it
    sx, sy, sr = (float(v) * W for v in sys.argv[4].split(','))
    Y_, X_ = np.mgrid[0:H, 0:W]; d = np.hypot(X_ - sx, Y_ - sy)[..., None] / sr
    lum = im.mean(2, keepdims=True); disc = np.clip((1.12 - d) / .1, 0, 1) * np.clip((lum - .55) / .15, 0, 1)
    im = im * (1 - disc) + np.array([.42, .80, 1.0]) * disc
    im = 1 - (1 - im) * (1 - np.array([.10, .30, .55]) * np.exp(-(d / 2.6) ** 1.3) * (1 - disc) * np.clip(lum * 2.2, .15, 1))
    im = im.astype(np.float32)
if alpha is not None: im = np.where(alpha[..., None] > .02, im, 0)
g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
gx, gy = cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1)
bl = lambda a, s: cv2.GaussianBlur(a, (0, 0), s)
E, F, G = bl(gx * gx, R * .9), bl(gx * gy, R * .9), bl(gy * gy, R * .9)
# along the edge, not across it; where nothing happens the strokes lie slightly slanted
ang = .5 * np.arctan2(2 * F, E - G) + np.pi / 2; coh = np.sqrt((E - G) ** 2 + 4 * F ** 2) / (E + G + 1e-5); weak = (E + G) < 2e-4
ang = np.where(weak, -.5, ang); c, s = np.cos(ang), np.sin(ang)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); long = R * (1 + 1.1 * coh); short = R / (1 + .8 * coh)
num, den = np.zeros_like(im), np.zeros((H, W, 1), np.float32)
for k in range(8):
    a0 = k * np.pi / 4; m = np.zeros_like(im); q = np.zeros_like(im); w = 0
    for rad in (.0, .3, .62, .95):
        for da in ((0,) if rad == 0 else (-.3, 0, .3)):
            u, v = rad * np.cos(a0 + da) * long, rad * np.sin(a0 + da) * short
            p = cv2.remap(im, (xx + u * c - v * s).astype(np.float32), (yy + u * s + v * c).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
            g_ = float(np.exp(-1.2 * rad * rad)); m += g_ * p; q += g_ * p * p; w += g_
    m /= w; q = np.abs(q / w - m * m).sum(2, keepdims=True); f = 1 / (1 + (255 * 1.6 * np.sqrt(q)) ** 5); num += f * m; den += f
o = num / np.maximum(den, 1e-25)
# bristles: noise smeared along the strokes, as light and shadow on thick paint
rng = np.random.default_rng(4); n = bl(rng.standard_normal((H, W)).astype(np.float32), .8); t = np.zeros_like(n)
for i in range(-7, 8): t += cv2.remap(n, (xx + i * R * .33 * c).astype(np.float32), (yy + i * R * .33 * s).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
t /= t.std(); relief = cv2.Sobel(t, cv2.CV_32F, 1, 1) ; relief /= relief.std()
o = o * (1 + .022 * t[..., None]) + .0035 * relief[..., None]
hsv = cv2.cvtColor(np.clip(o, 0, 1).astype(np.float32), cv2.COLOR_BGR2HSV); hsv[..., 1] = np.clip(hsv[..., 1] * 1.05, 0, 1); o = cv2.cvtColor(hsv, cv2.COLOR_HSV2BGR)
# where the paint is dark it is never quite black
o = o * .97 + np.array([.02, .017, .024]) * (1 - o)
o = np.clip(o, 0, 1)
if alpha is not None: o = np.dstack([o, alpha])
cv2.imwrite(out, (o * 255).round().astype(np.uint8))
