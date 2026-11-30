# -*- coding: utf-8 -*-
"""背景画像とアプリアイコンを作る（Pillow が必要: pip install pillow）。
実行: python tools/make_assets.py [背景の元写真]
- 背景: 元写真（夕日の海）を img/sunset-sea.webp にする。元写真を省くと背景は作り直さない。
- アイコン: 夕焼けの空の色（ネイビー → オレンジ）に、白い右肩上がりの棒と折れ線。
ROI Simulator の tools/make_icons.py を基に、色と図柄を変えた。
"""
import os
import sys
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ICONS = os.path.join(ROOT, "icons")
IMG = os.path.join(ROOT, "img")
os.makedirs(ICONS, exist_ok=True)
os.makedirs(IMG, exist_ok=True)

if len(sys.argv) > 1:
    src = Image.open(sys.argv[1]).convert("RGB")
    out = os.path.join(IMG, "sunset-sea.webp")
    src.save(out, "WEBP", quality=82, method=6)
    print("background", src.size, os.path.getsize(out), "bytes")

STOPS = [(0.00, (27, 54, 93)), (0.45, (60, 86, 132)), (0.78, (232, 137, 60)), (1.00, (246, 190, 110))]


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def gradient(size):
    img = Image.new("RGB", (size, size))
    d = ImageDraw.Draw(img)
    for y in range(size):
        t = y / (size - 1)
        for (t0, c0), (t1, c1) in zip(STOPS, STOPS[1:]):
            if t0 <= t <= t1:
                d.line([(0, y), (size, y)], fill=lerp(c0, c1, (t - t0) / max(t1 - t0, 1e-9)))
                break
    return img


def draw_mark(img, box):
    d = ImageDraw.Draw(img)
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    base = y0 + h * 0.86
    bw, gap = w * 0.14, w * 0.075
    heights = [0.22, 0.36, 0.30, 0.56]
    left = x0 + (w - (bw * 4 + gap * 3)) / 2
    tops = []
    for i, bh in enumerate(heights):
        bx = left + i * (bw + gap)
        d.rounded_rectangle([bx, base - h * bh, bx + bw, base], radius=bw * 0.18, fill=(255, 255, 255))
        tops.append((bx + bw / 2, base - h * bh - h * 0.12))
    lw = max(2, int(w * 0.035))
    d.line(tops, fill=(255, 255, 255), width=lw, joint="curve")
    r = lw * 1.3
    for (cx, cy) in tops:
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(255, 255, 255))


def icon(size, pad):
    s = 4
    big = gradient(size * s)
    p = size * s * pad
    draw_mark(big, (p, p, size * s - p, size * s - p))
    return big.resize((size, size), Image.LANCZOS)


def rounded(img, ratio=0.22):
    s = img.size[0]
    mask = Image.new("L", (s * 4, s * 4), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, s * 4 - 1, s * 4 - 1], radius=int(s * 4 * ratio), fill=255)
    mask = mask.resize((s, s), Image.LANCZOS)
    out = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


rounded(icon(192, 0.18)).save(os.path.join(ICONS, "icon-192.png"), optimize=True)
rounded(icon(512, 0.18)).save(os.path.join(ICONS, "icon-512.png"), optimize=True)
icon(512, 0.26).save(os.path.join(ICONS, "icon-maskable-512.png"), optimize=True)
icon(180, 0.16).save(os.path.join(ICONS, "apple-touch-icon.png"), optimize=True)
icon(32, 0.12).save(os.path.join(ICONS, "favicon-32.png"), optimize=True)
for f in sorted(os.listdir(ICONS)):
    print(f, os.path.getsize(os.path.join(ICONS, f)), "bytes")
