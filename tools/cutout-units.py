"""Вирізає фон і тінь зі згенерованих зображень юнітів і зберігає WebP для гри.

Використання: python tools/cutout-units.py <вхідна папка> <вихідна папка> <id> [<id> ...]
Вхід: <id>.jpg або <id>.png на рівному світлому тлі (якщо є обидва — новіший). Вихід: <id>.webp з прозорим фоном,
обрізаний по фігурі, висотою до 384 px (ART_INVENTORY.md §5).
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

MAX_HEIGHT = 384
BG_DISTANCE = 30  # наскільки піксель може відрізнятися від тла
SHADOW_CHROMA = 16  # тінь — сіра, без кольору
SHADOW_ZONE = 0.77  # тінь шукаємо лише в нижній частині кадру
INNER_MIN_AREA = 250  # менші світлі плями всередині фігури — це відблиски, а не тло


def cutout(src: Path) -> Image.Image:
    rgb = np.asarray(Image.open(src).convert('RGB')).astype(np.int16)
    h, w, _ = rgb.shape
    border = np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]])
    bg = np.median(border, axis=0)

    distance = np.sqrt(((rgb - bg) ** 2).sum(axis=2))
    chroma = rgb.max(axis=2) - rgb.min(axis=2)
    rows = np.arange(h)[:, None].repeat(w, axis=1)

    # Тло — схоже на колір рамки; тінь — сіра пляма в нижній частині, темніша за тло.
    candidate = distance < BG_DISTANCE
    # На теплому (бежевому) тлі й тінь тепла, тож межу кольору рахуємо від тла.
    shadow_chroma = max(SHADOW_CHROMA, int(bg.max() - bg.min()) + 10)
    shadow = (rows > h * SHADOW_ZONE) & (chroma < shadow_chroma) & (rgb.mean(axis=2) > 55)
    labels, _ = ndimage.label(candidate | shadow)
    edge_labels = np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))
    background = np.isin(labels, edge_labels[edge_labels > 0])
    # Тло, замкнене всередині фігури (між луком і тятивою, рукою й тулубом), — великі плями кольору тла.
    inner, inner_count = ndimage.label(candidate & ~background)
    if inner_count:
        sizes = ndimage.sum(np.ones_like(inner), inner, range(1, inner_count + 1))
        background |= np.isin(inner, [i + 1 for i, s in enumerate(sizes) if s >= INNER_MIN_AREA])

    # Фігура — найбільша зв'язна частина; дрібні клапті (підписи, сміття) відкидаємо.
    figure = ~background
    # Світлі залишки тіні між ногами, не з'єднані з краєм кадру.
    feet = rows > h * SHADOW_ZONE
    light = feet & (chroma < shadow_chroma) & (rgb.mean(axis=2) > 120)
    figure &= ~ndimage.binary_dilation(light, iterations=2) | (chroma > 40)
    parts, count = ndimage.label(figure)
    if count > 1:
        sizes = ndimage.sum(figure, parts, range(1, count + 1))
        keep = [i + 1 for i, s in enumerate(sizes) if s >= sizes.max() * 0.01]
        figure = np.isin(parts, keep)

    # М'який край: альфа на межі залежить від того, наскільки піксель далекий від тла.
    alpha = figure.astype(np.float32)
    edge = figure & ~ndimage.binary_erosion(figure, iterations=2)
    alpha[edge] = np.clip(distance[edge] / (BG_DISTANCE * 2.0), 0.35, 1.0)
    alpha = ndimage.gaussian_filter(alpha, 0.6) * figure

    rgba = np.dstack([rgb.astype(np.uint8), (alpha * 255).astype(np.uint8)])
    ys, xs = np.nonzero(figure)
    pad = 4
    box = (max(xs.min() - pad, 0), max(ys.min() - pad, 0), min(xs.max() + pad + 1, w), min(ys.max() + pad + 1, h))
    image = Image.fromarray(rgba, 'RGBA').crop(box)
    if image.height > MAX_HEIGHT:
        image = image.resize((round(image.width * MAX_HEIGHT / image.height), MAX_HEIGHT), Image.LANCZOS)
    return image


def main() -> None:
    src_dir, out_dir, *ids = sys.argv[1:]
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    for unit_id in ids:
        # Якщо є і .jpg, і .png (старий і новий варіант), береться новіший.
        found = [p for p in (Path(src_dir) / f'{unit_id}.jpg', Path(src_dir) / f'{unit_id}.png') if p.exists()]
        src = max(found, key=lambda p: p.stat().st_mtime) if found else None
        if src is None:
            raise SystemExit(f'немає файлу для {unit_id}')
        image = cutout(src)
        target = out / f'{unit_id}.webp'
        image.save(target, 'WEBP', quality=88, method=6)
        print(f'{unit_id}: {image.width}x{image.height}, {target.stat().st_size // 1024} кБ')


if __name__ == '__main__':
    main()
