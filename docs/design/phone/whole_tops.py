"""31j: Kd's four new top pictures, made small for the phone (900 px on the long side, WebP).
The laurel-crowned woman is lifted off her white, as the old goddess was, and her foot (the picture's cut at her waist)
fades out so no hard line shows on the dark page.
  python whole_tops.py <the folder holding Kd's four PNGs> <apps/mobile/assets/pictures>
Needs Python's Pillow, numpy and cv2.
"""
import os, sys
import numpy as np
import cv2
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
LONG = 900


def small(im):
    w, h = im.size
    s = min(1.0, LONG / max(w, h))
    return im.resize((round(w * s), round(h * s)), Image.LANCZOS)


def save(im, name, q):
    """The best quality from q down that keeps the file under the app's 100 KB a picture (look.test.ts), with room."""
    path = os.path.join(out, name + ".webp")
    while True:
        im.save(path, "WEBP", quality=q, method=6)
        if os.path.getsize(path) <= 95 * 1024 or q <= 50:
            break
        q -= 2
    print(name, im.size, im.mode, "quality", q, os.path.getsize(path), "bytes")


for file, name in [("Translucent Runner Fitness Poster.png", "greenrunner"),
                   ("Connected Fitness Flow Diagram.png", "fitnessflow"),
                   ("Completing the Elder’s Balanced Dumbbell.png", "elder")]:
    full = os.path.join(src, file)
    print(file, os.path.getsize(full), "bytes")
    save(small(Image.open(full).convert("RGB")), name, 82)

# The woman: the white joined to the picture's edge is the background.
file = "Laurel-Crowned Woman in Classical Style.png"
full = os.path.join(src, file)
print(file, os.path.getsize(full), "bytes")
rgb = np.asarray(Image.open(full).convert("RGB")).astype(np.float64)
h, w, _ = rgb.shape
dist = 255 - rgb.min(axis=2)
near = (dist <= 20).astype(np.uint8)
n, lab = cv2.connectedComponents(near, connectivity=4)
edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])).tolist()) - {0}
bg = np.isin(lab, list(edge))
# White holes inside her outline (between curls): pure white areas of some size, not joined to the edge.
sizes = np.bincount(lab.ravel())
holes = [k for k in range(1, n) if k not in edge and sizes[k] >= 40 and dist[lab == k].mean() <= 6]
bg |= np.isin(lab, holes)
print("background share", round(bg.mean(), 3), "holes", len(holes))
# Along the outline (3 px inside), white is taken out of the colour ("colour to alpha" against white).
band = cv2.dilate(bg.astype(np.uint8), np.ones((7, 7), np.uint8)).astype(bool) & ~bg
alpha = np.ones((h, w))
alpha[bg] = 0
a_band = np.clip(dist[band] / 255 * 2.2, 0, 1)
alpha[band] = a_band
col = rgb.copy()
safe = np.maximum(a_band, 1e-3)[:, None]
col[band] = np.clip(255 - (255 - rgb[band]) / safe, 0, 255)
# Her foot is the picture's own cut: fade the last 12 % of rows out.
ramp = np.clip((h - 1 - np.arange(h)) / (h * 0.12), 0, 1)
alpha *= ramp[:, None]
rgba = np.dstack([col, alpha * 255]).round().astype(np.uint8)
im = Image.fromarray(rgba, "RGBA")
# Cut the empty margin round her, so the picture's box is her own.
box = im.getbbox()
print("kept box", box, "of", im.size)
im = im.crop(box)
save(small(im), "laurel", 86)
