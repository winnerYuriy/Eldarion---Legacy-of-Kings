"""Готує картинки мальованого села: вирізає біле тло й тінь на ньому, зберігає WebP.

Використання: python tools/cutout-buildings.py <вхідна папка> <вихідна папка> <ключ>=<файл> [...]
Ключ village_bg — тло: обрізається до 16:9 без вирізання. Решта — будівлі й ділянки:
обрізаються по фігурі, ширина до 384 px (ширина ромба землі = ширина картинки).

Земля навколо споруди розчиняється в прозорість, щоб будівля зливалася з тлом села, а не
стояла на окремій плитці. Контури споруд — tools/building-structures.json, у пікселях
готової картинки: `solid` — багатокутники, що лишаються непрозорими; `slab` — товщина бічної
грані плитки, яка зникає зовсім; `fade` — своя ширина розчинення; `white` — прибрати білі просвіти між жердинами.
"""

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

WIDTH = 384
BG_WIDTH = 1792
BG_DISTANCE = 26  # наскільки піксель може відрізнятися від тла
HOLE_DISTANCE = 9
HOLE_MIN_AREA = 20  # менші білі плями — відблиски
SHADOW_CHROMA = 12  # тінь на тлі — світло-сіра, без кольору
FADE = 46  # ширина смуги, на якій земля розчиняється
GROUND_ALPHA = 0.9
STRUCTURES = json.loads(Path(__file__).with_name('building-structures.json').read_text('utf-8'))
SHADOW_LIGHT = 178  # темніше — вже каміння, а не тінь


def background(image: Image.Image) -> Image.Image:
    w, h = image.size
    height = round(w * 9 / 16)
    top = (h - height) // 2
    cropped = image.crop((0, top, w, top + height))
    return cropped.resize((BG_WIDTH, BG_WIDTH * 9 // 16), Image.LANCZOS)


def cutout(image: Image.Image) -> Image.Image:
    rgb = np.asarray(image.convert('RGB')).astype(np.int16)
    border = np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]])
    distance = np.sqrt(((rgb - np.median(border, axis=0)) ** 2).sum(axis=2))
    chroma = rgb.max(axis=2) - rgb.min(axis=2)
    empty = (distance < BG_DISTANCE) | ((chroma < SHADOW_CHROMA) & (rgb.min(axis=2) > SHADOW_LIGHT))

    # Лише те, що з'єднане з краєм кадру: світлі стіни й камені всередині лишаються.
    labels, _ = ndimage.label(empty)
    edge = np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))
    solid = ~np.isin(labels, edge[edge > 0])

    # Просвіти всередині (вікна, стійка зі списами) — чисто біле тло, а не кремова стіна.
    holes, count = ndimage.label(solid & (distance < HOLE_DISTANCE))
    if count:
        areas = ndimage.sum(holes > 0, holes, range(1, count + 1))
        big = np.flatnonzero(areas >= HOLE_MIN_AREA) + 1
        solid &= ~ndimage.binary_dilation(np.isin(holes, big), iterations=1)

    # Найбільша фігура; один піксель з краю знімається, щоб не лишалося білої облямівки.
    parts, count = ndimage.label(solid)
    if count > 1:
        sizes = ndimage.sum(solid, parts, range(1, count + 1))
        solid = parts == (int(np.argmax(sizes)) + 1)
    solid = ndimage.binary_erosion(solid, iterations=1)
    alpha = ndimage.gaussian_filter(solid.astype(np.float32), 0.7) * 255

    ys, xs = np.where(alpha > 100)
    result = Image.fromarray(np.dstack([rgb.astype(np.uint8), alpha.astype(np.uint8)]), 'RGBA')
    result = result.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    width = min(WIDTH, result.width)
    return result.resize((width, round(result.height * width / result.width)), Image.LANCZOS)


def blend(image: Image.Image, key: str) -> Image.Image:
    """Розчиняє землю навколо споруди; сама споруда лишається чіткою."""
    spec = STRUCTURES.get(key)
    if spec is None:
        raise SystemExit(f'{key}: немає контуру в building-structures.json')
    pixels = np.asarray(image).astype(np.float32).copy()
    alpha = pixels[..., 3] / 255
    if spec.get('white'):
        rgb = pixels[..., :3]
        gap = (rgb.min(axis=2) > 205) & (rgb.max(axis=2) - rgb.min(axis=2) < 22)
        alpha[ndimage.binary_dilation(gap, iterations=1)] = 0

    # Відстань до краю плитки; нерівний край — від плавного шуму, щоб не читалася форма ромба.
    padded = np.pad(np.asarray(image)[..., 3] > 100, 1)
    inside = ndimage.distance_transform_edt(padded)[1:-1, 1:-1]
    noise = ndimage.gaussian_filter(np.random.default_rng(7).standard_normal(inside.shape), 9)
    noise *= 9 / noise.std() / 2
    t = np.clip((inside - spec['slab'] - 3 + noise * np.clip(inside / 30, 0, 1)) / spec.get('fade', FADE), 0, 1)
    ground = t * t * (3 - 2 * t) * GROUND_ALPHA

    mask = Image.new('L', image.size, 0)
    for polygon in spec['solid']:
        ImageDraw.Draw(mask).polygon([tuple(point) for point in polygon], fill=255)
    solid = np.asarray(mask.filter(ImageFilter.GaussianBlur(1.6))).astype(np.float32) / 255
    pixels[..., 3] = alpha * np.maximum(solid, ground) * 255
    return Image.fromarray(pixels.astype(np.uint8), 'RGBA')


def main() -> None:
    src, out, *pairs = sys.argv[1:]
    Path(out).mkdir(parents=True, exist_ok=True)
    for pair in pairs:
        key, name = pair.split('=', 1)
        image = Image.open(Path(src) / name)
        result = background(image.convert('RGB')) if key == 'village_bg' else blend(cutout(image), key)
        target = Path(out) / f'{key}.webp'
        result.save(target, 'WEBP', quality=84, method=6)
        print(target, result.size, target.stat().st_size // 1024, 'KB')


main()
