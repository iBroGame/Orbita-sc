"""Draw the Orbita app icons. Self-contained, no external assets."""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1] / "client" / "public" / "icons"
BG = (7, 9, 13, 255)
AMBER = (240, 180, 41, 255)
CYAN = (94, 224, 255, 255)
INK = (16, 21, 28, 255)


def draw(size: int, maskable: bool) -> Image.Image:
    image = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    pad = int(size * (0.16 if maskable else 0.08))
    radius = int(size * 0.22)
    draw.rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=BG)
    inset = pad
    draw.rounded_rectangle((inset, inset, size - 1 - inset, size - 1 - inset), radius=int(radius * 0.8), fill=INK)
    cx = cy = size / 2
    radius_ring = size * (0.24 if maskable else 0.28)
    width = max(2, int(size * 0.035))
    draw.ellipse(
        (cx - radius_ring, cy - radius_ring, cx + radius_ring, cy + radius_ring),
        outline=AMBER,
        width=width,
    )
    core = size * 0.045
    draw.ellipse((cx - core, cy - core, cx + core, cy + core), fill=CYAN)
    # Satellite sitting on the upper-right of the ring.
    sx = cx + radius_ring * 0.72
    sy = cy - radius_ring * 0.7
    sat = size * 0.055
    draw.ellipse((sx - sat, sy - sat, sx + sat, sy + sat), fill=AMBER)
    return image


def main() -> None:
    ROOT.mkdir(parents=True, exist_ok=True)
    draw(192, False).save(ROOT / "icon-192.png")
    draw(512, False).save(ROOT / "icon-512.png")
    draw(512, True).save(ROOT / "icon-maskable-512.png")
    print(f"Wrote icons to {ROOT}")


if __name__ == "__main__":
    main()
