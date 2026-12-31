"""Generate opaque maskable icons and iOS launch images from the existing Orbita icon."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1] / "client" / "public"
BG = (7, 9, 13, 255)

# (CSS width, CSS height, pixel ratio), portrait.
SCREENS = [
    (320, 568, 2), (375, 667, 2), (414, 736, 3),
    (375, 812, 3), (414, 896, 2), (414, 896, 3),
    (390, 844, 3), (428, 926, 3), (393, 852, 3),
    (430, 932, 3), (402, 874, 3), (440, 956, 3),
    (420, 912, 3),
]


def opaque(image: Image.Image) -> Image.Image:
    bg = Image.new("RGBA", image.size, BG)
    bg.alpha_composite(image.convert("RGBA"))
    return bg.convert("RGB")


def font(size: int):
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "DejaVuSans-Bold.ttf",
    ]
    for c in candidates:
        try:
            return ImageFont.truetype(c, size)
        except OSError:
            pass
    import subprocess
    p = subprocess.check_output(["fc-match", "-f", "%{file}", "DejaVu Sans:bold"]).decode()
    return ImageFont.truetype(p, size)


def main():
    icon_dir = ROOT / "icons"
    mask = opaque(Image.open(icon_dir / "icon-maskable-512.png"))
    mask.save(icon_dir / "icon-maskable-512.png", optimize=True)
    mask.resize((192, 192), Image.Resampling.LANCZOS).save(icon_dir / "icon-maskable-192.png", optimize=True)
    opaque(Image.open(ROOT / "apple-touch-icon.png")).save(ROOT / "apple-touch-icon.png", optimize=True)

    splash = ROOT / "splash"
    splash.mkdir(exist_ok=True)
    logo = Image.open(icon_dir / "icon-512.png").convert("RGBA")
    links = []
    for w, h, dpr in SCREENS:
        for orientation in ("portrait", "landscape"):
            pw, ph = (w * dpr, h * dpr) if orientation == "portrait" else (h * dpr, w * dpr)
            image = Image.new("RGBA", (pw, ph), BG)
            size = int(min(pw, ph) * 0.30)
            scaled = logo.resize((size, size), Image.Resampling.LANCZOS)
            top = int(ph / 2 - size * 0.65)
            image.alpha_composite(scaled, ((pw - size) // 2, top))
            draw = ImageDraw.Draw(image)
            draw.text((pw / 2, top + size + 22 * dpr), "Орбита", font=font(30 * dpr),
                      fill=(232, 241, 246, 255), anchor="mt")
            name = f"splash-{pw}x{ph}.png"
            image.convert("RGB").quantize(colors=64).save(splash / name, optimize=True)
            media = (f"(device-width: {w}px) and (device-height: {h}px) and "
                     f"(-webkit-device-pixel-ratio: {dpr}) and (orientation: {orientation})")
            links.append(f'    <link rel="apple-touch-startup-image" media="{media}" href="./splash/{name}" />')
    index = ROOT.parent / "index.html"
    html = index.read_text()
    start, end = "    <!-- ios-splash:start -->", "    <!-- ios-splash:end -->"
    block = "\n".join([start, *links, end])
    if start in html:
        html = html[:html.index(start)] + block + html[html.index(end) + len(end):]
    else:
        html = html.replace("    <title>", block + "\n    <title>")
    index.write_text(html)
    print(f"Wrote icons and {len(links)} splash screens")


if __name__ == "__main__":
    main()
