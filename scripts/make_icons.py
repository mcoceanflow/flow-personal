"""Draws Flow's app icons: the word "flow" with a wave beneath it, white on blue.

Usage: python scripts/make_icons.py assets [path/to/font.ttf]
Default font is Segoe UI Semibold on Windows. On other machines pass Selawik Semibold
(Microsoft's open look-alike of Segoe UI), which is what the committed icons used.
App icons are native, so new icons only reach the phone with a new TestFlight build.
"""
import math, sys
from PIL import Image, ImageDraw, ImageFont

OUT = sys.argv[1]
FONT = sys.argv[2] if len(sys.argv) > 2 else "C:/Windows/Fonts/seguisb.ttf"
BLUE = (0x0E, 0xA5, 0xE9)
WHITE = (255, 255, 255)
SS = 4  # supersample


def mark(size, content_scale, color, bg=None):
    """Draw the 'flow' wordmark with a wave beneath it, centered."""
    S = size * SS
    img = Image.new("RGBA", (S, S), bg + (255,) if bg else (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    box = S * content_scale  # width the mark may occupy

    font = ImageFont.truetype(FONT, int(box * 0.40))
    l, t, r, b = d.textbbox((0, 0), "flow", font=font)
    tw, th = r - l, b - t
    wave_gap = th * 0.22
    amp = th * 0.10
    stroke = max(1, int(th * 0.11))
    total_h = th + wave_gap + amp * 2 + stroke
    top = (S - total_h) / 2
    x = (S - tw) / 2 - l
    d.text((x, top - t), "flow", font=font, fill=color + (255,))

    # wave
    cy = top + th + wave_gap + amp
    x0, x1 = (S - tw) / 2 + tw * 0.04, (S + tw) / 2 - tw * 0.04
    n = 2000
    rr = stroke / 2
    for i in range(n + 1):
        px = x0 + (x1 - x0) * i / n
        py = cy + amp * math.sin(2 * math.pi * 1.5 * i / n)
        d.ellipse((px - rr, py - rr, px + rr, py + rr), fill=color + (255,))
    return img.resize((size, size), Image.LANCZOS)


# iOS / main icon: opaque, full bleed
mark(1024, 0.78, WHITE, BLUE).convert("RGB").save(f"{OUT}/icon.png")
# Android adaptive: content inside the ~66% safe zone
mark(1024, 0.56, WHITE).save(f"{OUT}/android-icon-foreground.png")
Image.new("RGB", (1024, 1024), BLUE).save(f"{OUT}/android-icon-background.png")
mark(1024, 0.56, WHITE).save(f"{OUT}/android-icon-monochrome.png")
# Splash screen: white mark on transparent, shown on blue (app.json, expo-splash-screen)
mark(1024, 0.92, WHITE).save(f"{OUT}/splash-icon.png")
# Web favicon
mark(48, 0.86, WHITE, BLUE).convert("RGB").save(f"{OUT}/favicon.png")
print("ok")
