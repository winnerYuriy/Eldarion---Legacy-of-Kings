"""Подовжує торгові ряди ринку: накладає копію яток уздовж ряду, смуги навісу збігаються.

Використання: python tools/extend-market.py <вхідна картинка> <вихідна картинка>
Далі результат іде в tools/cutout-buildings.py як звичайна картинка будівлі.
"""

import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

# Контури обох яток у пікселях вхідної картинки 1024 × 1024 (з невеликим запасом).
STALLS = [
    [(348, 468), (398, 413), (514, 479), (557, 500), (546, 514), (546, 602), (472, 638), (352, 576), (350, 486)],
    [(466, 402), (514, 356), (556, 352), (682, 420), (682, 438), (671, 446), (671, 532), (598, 568), (548, 540), (545, 490), (470, 452)],
]
STEP = (99, 57)  # три пари смуг навісу вздовж ряду
SEARCH = 8


def stall_mask(rgb: np.ndarray) -> np.ndarray:
    mask = Image.new('L', (rgb.shape[1], rgb.shape[0]), 0)
    for polygon in STALLS:
        ImageDraw.Draw(mask).polygon(polygon, fill=255)
    inside = np.asarray(mask) > 0
    # Пісок, його тінь і біле тло, що торкаються краю контуру, до ятки не належать.
    r, g, b = (rgb[..., i].astype(int) for i in range(3))
    sand = (r - b > 55) & (r - g > 18) & (r - g < 52) & (g > 115)
    white = rgb.min(axis=2) > 236
    labels, _ = ndimage.label((sand | white) & inside)
    rim = inside & ~ndimage.binary_erosion(inside, iterations=2)
    stalls = inside & ~np.isin(labels, np.setdiff1d(np.unique(labels[rim]), [0]))
    # Один піксель з краю знімається: там змішався колір тла.
    return ndimage.binary_erosion(stalls, iterations=1)


def shifted(array: np.ndarray, dx: int, dy: int) -> np.ndarray:
    return np.roll(array, (dy, dx), axis=(0, 1))


def best_step(rgb: np.ndarray, mask: np.ndarray) -> tuple[int, int]:
    """Зсув, за якого навіс копії найточніше продовжує навіс оригіналу."""
    roof = np.zeros(mask.shape, bool)
    roof[400:560, 340:530] = mask[400:560, 340:530]
    values = rgb.astype(np.float32)

    def error(step: tuple[int, int]) -> float:
        both = roof & shifted(roof, *step)
        return float(np.abs(values - shifted(values, *step))[both].mean()) if both.sum() > 200 else 1e9

    x, y = STEP
    steps = [(x + i, y + j) for i in range(-SEARCH, SEARCH + 1) for j in range(-SEARCH // 2, SEARCH // 2 + 1)]
    return min(steps, key=error)


def main() -> None:
    source, target = sys.argv[1:]
    rgb = np.asarray(Image.open(source).convert('RGB')).copy()
    mask = stall_mask(rgb)
    step = best_step(rgb, mask)
    soft = ndimage.gaussian_filter(shifted(mask, *step).astype(np.float32), 0.6)[..., None]
    result = shifted(rgb, *step) * soft + rgb * (1 - soft)
    Image.fromarray(result.astype(np.uint8)).save(target)
    print('зсув', step)


main()
