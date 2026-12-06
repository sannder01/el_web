"""Вырезает товар с белого фона -> PNG с прозрачностью. python tools/cutout.py in.jpg out.png"""
import sys
import numpy as np
from PIL import Image
from scipy import ndimage

src, dst = sys.argv[1], sys.argv[2]
im = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
d = 255 - im.min(axis=2)                       # насколько пиксель «не белый»
near_white = d < 14
lab, _ = ndimage.label(near_white)
border = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
bg = np.isin(lab, border[border > 0])           # фон = белое, связанное с краями
fg = ~bg
fg = ndimage.binary_fill_holes(fg)
# мягкий край: у границы альфа по «небелизне»
edge = fg & ~ndimage.binary_erosion(fg, iterations=2)
alpha = fg.astype(np.float32)
alpha[edge] = np.clip(d[edge] / 70, 0, 1)
alpha = ndimage.gaussian_filter(alpha, 0.6) * fg + 0 * bg
alpha = np.clip(alpha, 0, 1)
# убираем белую кайму: c = (c - 255*(1-a)) / a
a = alpha[..., None]
rgb = np.where(a > 0.02, (im - 255 * (1 - a)) / np.maximum(a, 0.02), 0)
rgb = np.clip(rgb, 0, 255)
# обрезаем пустые поля
ys, xs = np.where(alpha > 0.02)
y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
out = np.dstack([rgb, alpha * 255]).astype(np.uint8)[y0:y1, x0:x1]
Image.fromarray(out).save(dst, optimize=True)
print('saved', dst, out.shape)
