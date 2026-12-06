"""Génère images/og-share.jpg et images/logo-icon.jpg depuis le brandmark du site (même marque que le header)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
CREAM, TEAL, GOLD = (247, 241, 232), (36, 83, 122), (191, 145, 80)
TAG = "BRODERIE · MACHINES À COUDRE · FORMATION · CONSEIL"


def fonts():
    serif = next(
        (
            p
            for p in (
                r"C:\Windows\Fonts\georgiab.ttf",
                r"C:\Windows\Fonts\georgia.ttf",
                r"C:\Windows\Fonts\timesbd.ttf",
            )
            if Path(p).exists()
        ),
        None,
    )
    if not serif:
        raise SystemExit("Police serif introuvable (Georgia).")
    sans = r"C:\Windows\Fonts\arial.ttf"
    return serif, sans


def cubic(p0, c1, c2, p1, n=48):
    pts = []
    for i in range(n + 1):
        t = i / n
        x = (1 - t) ** 3 * p0[0] + 3 * (1 - t) ** 2 * t * c1[0] + 3 * (1 - t) * t**2 * c2[0] + t**3 * p1[0]
        y = (1 - t) ** 3 * p0[1] + 3 * (1 - t) ** 2 * t * c1[1] + 3 * (1 - t) * t**2 * c2[1] + t**3 * p1[1]
        pts.append((x, y))
    return pts


def draw_brandmark(d, ox, oy, scale, serif, sans, sizes):
    d_size, rest_size, tag_size, stroke, needle = sizes
    font_d = ImageFont.truetype(serif, d_size)
    font_rest = ImageFont.truetype(serif, rest_size)
    font_tag = ImageFont.truetype(sans, tag_size)

    def S(x, y):
        return ox + x * scale, oy + y * scale

    flourish = cubic((8, 92), (60, 112), (150, 78), (250, 90)) + cubic(
        (250, 90), (350, 102), (330, 96), (342, 84)
    )
    d.line([S(x, y) for x, y in flourish], fill=GOLD, width=max(3, int(2.2 * scale)))
    d.line([S(26, 100), S(74, 12)], fill=GOLD, width=max(3, int(3 * scale)))
    ex, ey = S(70, 19)
    r = max(3, int(3 * scale))
    d.ellipse([ex - r, ey - r * 2, ex + r, ey + r * 2], outline=GOLD, width=max(2, int(1.4 * scale)))

    # SVG baseline ~ y=76 for text; Pillow uses top-left — offset empirically
    d.text((S(22, 76)[0], S(22, 76)[1] - d_size * 0.92), "D", font=font_d, fill=TEAL)
    d.text((S(84, 76)[0], S(84, 76)[1] - rest_size * 0.92), "anélyz", font=font_rest, fill=TEAL)
    tw = d.textlength(TAG, font=font_tag)
    tx, ty = S(190, 113)
    d.text((tx - tw / 2, ty - tag_size * 0.85), TAG, font=font_tag, fill=TEAL)


def main():
    serif, sans = fonts()

    og = Image.new("RGB", (1200, 630), CREAM)
    d = ImageDraw.Draw(og)
    d.rectangle([0, 0, 28, 630], fill=TEAL)
    d.rectangle([1172, 0, 1200, 630], fill=TEAL)
    scale = 2.05
    draw_brandmark(d, (1200 - 380 * scale) / 2, (630 - 118 * scale) / 2 - 8, scale, serif, sans, (168, 128, 22, 5, 6))
    out_og = ROOT / "images" / "og-share.jpg"
    og.save(out_og, "JPEG", quality=92, optimize=True)
    print("wrote", out_og, out_og.stat().st_size)

    icon = Image.new("RGB", (512, 512), CREAM)
    di = ImageDraw.Draw(icon)
    scale_i = 1.15
    draw_brandmark(di, 36, 185, scale_i, serif, sans, (94, 72, 12, 3, 4))
    out_icon = ROOT / "images" / "logo-icon.jpg"
    icon.save(out_icon, "JPEG", quality=90, optimize=True)
    print("wrote", out_icon, out_icon.stat().st_size)


if __name__ == "__main__":
    main()
