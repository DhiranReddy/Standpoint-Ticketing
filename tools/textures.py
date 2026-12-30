"""Draws one tiling detail texture: red = carpet pile, green = woven fabric, blue = timber grain.

    python tools/textures.py web/public/venues/detail.webp
"""
import sys

import cv2
import numpy as np

N = 512
rng = np.random.default_rng(5)


def noise(sx, sy):
    """Tiling noise with a feature size of about sx by sy pixels."""
    f = np.fft.fft2(rng.standard_normal((N, N)))
    x = np.fft.fftfreq(N)
    g = np.exp(-2 * (np.pi ** 2) * ((x[None] * sx) ** 2 + (x[:, None] * sy) ** 2))
    n = np.fft.ifft2(f * g).real
    return n / n.std()


y, x = np.mgrid[0:N, 0:N]
carpet = 0.5 + 0.13 * noise(1.1, 1.1) + 0.06 * noise(6, 6) + 0.03 * noise(40, 40)
thread = 0.5 + 0.5 * np.sin(2 * np.pi * x / 8) * np.sin(2 * np.pi * y / 8)
fabric = 0.5 + 0.16 * (thread - 0.5) + 0.06 * noise(0.8, 3) + 0.06 * noise(3, 0.8) + 0.03 * noise(30, 30)
warp = 9 * noise(30, 90)
rings = np.sin(2 * np.pi * (x + warp) / 64) * 0.5 + np.sin(2 * np.pi * (x + warp * 1.6) / 25.6) * 0.3
wood = 0.5 + 0.13 * rings + 0.07 * noise(0.8, 26) + 0.05 * noise(14, 60)
out = np.stack([wood, fabric, carpet], -1)
cv2.imwrite(sys.argv[1], np.clip(out * 255, 0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 88])
