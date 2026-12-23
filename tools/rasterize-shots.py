#!/usr/bin/env python3
"""Rasterize recorded draw commands (record-shots.mjs) to screenshots/*.jpg.

No browser was available in the build environment, so the game's own
render() output is rasterized here with PIL; the same states open in
a browser via ?shot=grid|race|drift|finish.
"""
import colorsys
import json
import pathlib
import re

from PIL import Image, ImageChops, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
FONTS = {
    False: "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    True: "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
}


def parse_color(c, alpha=1.0):
    if c.startswith("#"):
        h = c[1:]
        if len(h) == 3:
            h = "".join(ch * 2 for ch in h)
        return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4)) + (int(255 * alpha),)
    m = re.match(r"rgba?\(([^)]+)\)", c)
    if m:
        parts = [float(p) for p in m.group(1).split(",")]
        a = parts[3] if len(parts) > 3 else 1.0
        return tuple(int(p) for p in parts[:3]) + (int(255 * a * alpha),)
    m = re.match(r"hsla?\(([^)]+)\)", c)
    if m:
        parts = [p.strip() for p in m.group(1).split(",")]
        h = float(parts[0]) / 360
        s = float(parts[1].rstrip("%")) / 100
        lightness = float(parts[2].rstrip("%")) / 100
        a = float(parts[3]) if len(parts) > 3 else 1.0
        r, g, b = colorsys.hls_to_rgb(h, lightness, s)
        return (int(r * 255), int(g * 255), int(b * 255), int(255 * a * alpha))
    return (255, 0, 255, 255)


def gradient_fill(img, path, spec, alpha):
    """Fill polygons with a linear gradient, masked to the path."""
    stops = sorted((float(o), parse_color(c, alpha)) for o, c in spec["gradient"])
    x0, y0, x1, y1 = spec["x0"], spec["y0"], spec["x1"], spec["y1"]
    dx, dy = x1 - x0, y1 - y0
    denom = dx * dx + dy * dy or 1.0

    def color_at(px, py):
        t = max(0.0, min(1.0, ((px - x0) * dx + (py - y0) * dy) / denom))
        for (o1, c1), (o2, c2) in zip(stops, stops[1:]):
            if o1 <= t <= o2:
                f = 0 if o2 == o1 else (t - o1) / (o2 - o1)
                return tuple(int(c1[i] + (c2[i] - c1[i]) * f) for i in range(4))
        return stops[0][1] if t < stops[0][0] else stops[-1][1]

    mask = Image.new("L", img.size, 0)
    md = ImageDraw.Draw(mask)
    for sub in path:
        if len(sub) >= 3:
            md.polygon([(x, y) for x, y in sub], fill=255)
    bbox = mask.getbbox()
    if not bbox:
        return img
    grad = Image.new("RGBA", (bbox[2] - bbox[0], bbox[3] - bbox[1]))
    px = grad.load()
    for yy in range(grad.height):
        # Sample per row (gradients here are vertical or near enough).
        row = color_at(bbox[0] + grad.width / 2, bbox[1] + yy)
        for xx in range(grad.width):
            px[xx, yy] = color_at(bbox[0] + xx, bbox[1] + yy) if abs(dx) > abs(dy) else row
    overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
    overlay.paste(grad, (bbox[0], bbox[1]))
    # Keep the gradient's own alpha, clipped by the mask.
    overlay.putalpha(ImageChops.multiply(overlay.split()[3], mask))
    return Image.alpha_composite(img, overlay)


def render(cmds, out):
    img = Image.new("RGBA", (1280, 720), (25, 18, 51, 255))
    for cmd in cmds:
        color = cmd["color"]
        alpha = cmd.get("alpha", 1)
        if isinstance(color, dict):
            if cmd["op"] == "fill":
                img = gradient_fill(img, cmd["path"], color, alpha)
            continue
        rgba = parse_color(color, alpha)
        if rgba[3] >= 255:
            d = ImageDraw.Draw(img)
            target = img
        else:
            target = Image.new("RGBA", img.size, (0, 0, 0, 0))
            d = ImageDraw.Draw(target)
        if cmd["op"] == "fill":
            for sub in cmd["path"]:
                if len(sub) >= 3:
                    d.polygon([(x, y) for x, y in sub], fill=rgba)
                elif len(sub) == 2:
                    d.line(sub, fill=rgba, width=2)
        elif cmd["op"] == "stroke":
            w = max(1, round(cmd.get("width", 1)))
            for sub in cmd["path"]:
                if len(sub) >= 2:
                    d.line([(x, y) for x, y in sub], fill=rgba, width=w, joint="curve")
                    for x, y in (sub[0], sub[-1]):
                        r = w / 2
                        d.ellipse([x - r, y - r, x + r, y + r], fill=rgba)
        elif cmd["op"] == "text":
            s = cmd["s"]
            size = float(re.search(r"([\d.]+)px", cmd["font"]).group(1))
            weight = re.match(r"(\d+)", cmd["font"])
            bold = bool(weight) and int(weight.group(1)) >= 700
            font = ImageFont.truetype(FONTS[bold], int(round(size)))
            anchor = {"left": "lm", "center": "mm", "right": "rm"}.get(cmd["align"], "lm")
            d.text((cmd["x"], cmd["y"]), s, font=font, fill=rgba, anchor=anchor)
        if target is not img:
            img = Image.alpha_composite(img, target)
    img.convert("RGB").save(out, quality=86)
    print(out.name, img.size, out.stat().st_size, "bytes")


for name in ["1-grid", "2-race", "3-drift", "4-finish"]:
    cmds = json.loads((ROOT / "tools" / f"{name}.json").read_text())
    render(cmds, ROOT / "screenshots" / f"{name}.jpg")
