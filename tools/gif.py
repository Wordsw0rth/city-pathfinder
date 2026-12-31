"""Turns the frames of tools/film.mjs into a GIF: python tools/gif.py FRAMES_DIR OUT.gif [fps]. Needs Pillow, NumPy and ffmpeg.

A pixel changes only once the change can be seen, which keeps the file small although the whole map glows and fades."""
import glob, os, subprocess, sys, tempfile
import numpy as np
from PIL import Image
src, out, fps = sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else "15"
with tempfile.TemporaryDirectory() as d:
    last = None
    frames = sorted(glob.glob(os.path.join(src, "[0-9]*.png")))
    for i, f in enumerate(frames):
        a = np.asarray(Image.open(f).convert("RGB")).astype(np.int16)
        # every twelfth frame, and at the end, small differences are caught up with, a stripe at a time
        if last is not None:
            limit = np.full(a.shape[:2], 16); limit[np.arange(a.shape[0]) // 8 % 12 == i % 12] = 7
            if i == len(frames) - 1: limit[:] = 3
            a = np.where((np.abs(a - last).max(axis=2) > limit)[..., None], a, last)
        last = a
        Image.fromarray(a.astype(np.uint8)).save(os.path.join(d, f"{i:04d}.png"), compress_level=1)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", fps, "-i", os.path.join(d, "%04d.png"), "-vf", "split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=none:diff_mode=rectangle", "-loop", "0", out], check=True)
print(round(os.path.getsize(out) / 1e6, 1), "MB")
