"""
Generate crisp, supersampled visual assets and device-framed real website screenshots
for the Blanket Run PowerPoint presentation.
"""
import math
import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(OUT)
SHOTS = os.path.join(ROOT, "docs", "screenshots")
LIVE_SHOTS = os.path.join(OUT, "live_shots")
BRAND = os.path.join(OUT, "brand")
os.makedirs(os.path.join(OUT, "generated"), exist_ok=True)
GEN = os.path.join(OUT, "generated")

# Blanket Run palette (from packages/ui/src/tokens.css)
CREAM = (250, 246, 241, 255)
CREAM_WARM = (244, 237, 227, 255)
SURFACE = (255, 255, 255, 255)
ORANGE = (234, 123, 36, 255)
ORANGE_DARK = (138, 62, 5, 255)
ORANGE_SOFT = (247, 235, 223, 255)
AMBER = (248, 203, 70, 255)
SAGE = (59, 158, 92, 255)
SAGE_DARK = (35, 107, 59, 255)
SAGE_BG = (234, 245, 238, 255)
INK = (30, 27, 24, 255)
MUTED = (114, 106, 98, 255)
OUTLINE = (239, 232, 223, 255)
OUTLINE_STRONG = (217, 207, 195, 255)
RED = (186, 26, 26, 255)
RED_BG = (255, 237, 234, 255)
BLUE_RIVER = (196, 222, 240, 255)
BLUE_INFO = (30, 91, 140, 255)

FONT_REG = r"C:\Windows\Fonts\segoeui.ttf"
FONT_BOLD = r"C:\Windows\Fonts\segoeuib.ttf"
FONT_SEMI = r"C:\Windows\Fonts\seguisb.ttf"
FONT_MONO = r"C:\Windows\Fonts\consola.ttf"


def font(size, weight="reg"):
    path = {"reg": FONT_REG, "bold": FONT_BOLD, "semi": FONT_SEMI, "mono": FONT_MONO}.get(weight, FONT_REG)
    if not os.path.exists(path):
        path = FONT_BOLD if weight in ("bold", "semi") else FONT_REG
    return ImageFont.truetype(path, size)


def haversine_km(lat1, lng1, lat2, lng2):
    R = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlng = math.radians(lng2 - lng1)
    a = (
        math.sin(dlat / 2) ** 2
        + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlng / 2) ** 2
    )
    return 2 * R * math.asin(math.sqrt(a))


def rounded_mask(size, radius):
    w, h = size
    # 2x supersampled mask for silky smooth corners
    m = Image.new("L", (w * 2, h * 2), 0)
    d = ImageDraw.Draw(m)
    d.rounded_rectangle([0, 0, w * 2 - 1, h * 2 - 1], radius=radius * 2, fill=255)
    return m.resize((w, h), Image.Resampling.LANCZOS)


def add_shadow(img, radius=24, offset=(0, 14), color=(30, 27, 24, 46)):
    pad = radius * 2 + max(abs(offset[0]), abs(offset[1]))
    w, h = img.size
    canvas = Image.new("RGBA", (w + pad * 2, h + pad * 2), (0, 0, 0, 0))
    alpha = img.split()[-1]
    sh = Image.new("RGBA", (w, h), color)
    sh.putalpha(alpha.point(lambda a: int(a * (color[3] / 255.0))))
    sh_layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    sh_layer.paste(sh, (pad + offset[0], pad + offset[1]))
    sh_layer = sh_layer.filter(ImageFilter.GaussianBlur(radius))
    canvas.alpha_composite(sh_layer)
    canvas.alpha_composite(img, (pad, pad))
    return canvas


def make_shield_logo(out_path, size=512):
    S = 2
    W = size * S
    im = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Soft warm rounded tile
    d.rounded_rectangle([int(0.05 * W), int(0.05 * W), int(0.95 * W), int(0.95 * W)], radius=int(0.24 * W), fill=ORANGE_SOFT, outline=(245, 207, 168, 255), width=int(0.025 * W))
    # Shield polygon
    cx, cy = W // 2, W // 2
    pts = [
        (cx, int(0.21 * W)),
        (int(0.74 * W), int(0.32 * W)),
        (int(0.70 * W), int(0.60 * W)),
        (cx, int(0.80 * W)),
        (int(0.30 * W), int(0.60 * W)),
        (int(0.26 * W), int(0.32 * W)),
    ]
    d.polygon(pts, fill=ORANGE)
    # Smooth inner shield
    inner = [
        (cx, int(0.29 * W)),
        (int(0.65 * W), int(0.38 * W)),
        (int(0.62 * W), int(0.57 * W)),
        (cx, int(0.72 * W)),
        (int(0.38 * W), int(0.57 * W)),
        (int(0.35 * W), int(0.38 * W)),
    ]
    d.polygon(inner, fill=SURFACE)
    # Warm center dot
    r = int(0.08 * W)
    d.ellipse([cx - r, int(0.49 * W) - r, cx + r, int(0.49 * W) + r], fill=ORANGE)
    im.resize((size, size), Image.Resampling.LANCZOS).save(out_path)


def make_hero_card(src_path, out_path, target_w=1200, target_h=820, radius=38):
    src = Image.open(src_path).convert("RGBA")
    # Cover crop focusing slightly right-of-center on the volunteer & van
    sw, sh = src.size
    target_ratio = target_w / target_h
    src_ratio = sw / sh
    if src_ratio > target_ratio:
        new_w = int(sh * target_ratio)
        left = int((sw - new_w) * 0.56)
        src = src.crop((left, 0, left + new_w, sh))
    else:
        new_h = int(sw / target_ratio)
        top = int((sh - new_h) * 0.35)
        src = src.crop((0, top, sw, top + new_h))
    src = src.resize((target_w, target_h), Image.Resampling.LANCZOS)

    # Subtle bottom dark gradient overlay for polish
    grad = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    gd = ImageDraw.Draw(grad)
    y0 = int(target_h * 0.62)
    for y in range(y0, target_h):
        t = max(0.0, (y - y0) / (target_h - y0))
        a = int(125 * (t ** 1.6))
        gd.line([(0, y), (target_w, y)], fill=(24, 20, 17, a))
    src.alpha_composite(grad)

    # Border ring
    card = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    card.paste(src, (0, 0), rounded_mask((target_w, target_h), radius))
    d = ImageDraw.Draw(card)
    d.rounded_rectangle([1, 1, target_w - 2, target_h - 2], radius=radius, outline=(255, 255, 255, 190), width=4)

    # Floating "LIVE" pill badge top-left
    pill_w, pill_h = 250, 56
    px, py = 30, 28
    d.rounded_rectangle([px, py, px + pill_w, py + pill_h], radius=28, fill=(255, 255, 255, 240))
    d.ellipse([px + 20, py + 20, px + 36, py + 36], fill=SAGE)
    d.text((px + 48, py + 13), "DELHI NCR  ·  LIVE", font=font(20, "bold"), fill=INK)

    # Subtle bottom caption badge
    cap_y = target_h - 92
    d.text((34, cap_y), "4 Relief Hubs  ·  6 Night Shelters  ·  1 Shared Table", font=font(24, "semi"), fill=(255, 250, 244, 245))
    d.text((34, cap_y + 34), "Real-time atomic dispatch built on AWS Amplify Gen 2 & DynamoDB", font=font(18, "reg"), fill=(255, 238, 220, 225))

    final = add_shadow(card, radius=22, offset=(0, 14), color=(30, 27, 24, 52))
    final.save(out_path)


def make_phone_frame(img, out_path, target_screen_w=540):
    """Wrap a PIL image (mobile screenshot) in a sleek matte-espresso phone frame."""
    sw, sh = img.size
    scale = target_screen_w / sw
    nw, nh = target_screen_w, int(sh * scale)
    screen = img.convert("RGBA").resize((nw, nh), Image.Resampling.LANCZOS)

    bezel = 16
    top_notch_h = 28
    fw = nw + bezel * 2
    fh = nh + bezel * 2 + 8
    radius = 44
    screen_r = 32

    frame = Image.new("RGBA", (fw, fh), (0, 0, 0, 0))
    d = ImageDraw.Draw(frame)
    # Outer chassis
    d.rounded_rectangle([0, 0, fw - 1, fh - 1], radius=radius, fill=(32, 29, 26, 255), outline=(72, 66, 60, 255), width=3)
    # Screen cutout
    masked = Image.new("RGBA", (nw, nh), (0, 0, 0, 0))
    masked.paste(screen, (0, 0), rounded_mask((nw, nh), screen_r))
    frame.alpha_composite(masked, (bezel, bezel + 4))
    # Subtle inner edge
    d.rounded_rectangle([bezel, bezel + 4, bezel + nw - 1, bezel + 4 + nh - 1], radius=screen_r, outline=(0, 0, 0, 40), width=1)
    # Compact pill speaker/camera notch centered over top bezel
    pw, ph = 86, 14
    d.rounded_rectangle([fw // 2 - pw // 2, bezel + 10, fw // 2 + pw // 2, bezel + 10 + ph], radius=7, fill=(24, 21, 19, 235))
    # Bottom home indicator bar
    bw = 118
    d.rounded_rectangle([fw // 2 - bw // 2, fh - bezel - 6, fw // 2 + bw // 2, fh - bezel - 2], radius=2, fill=(30, 27, 24, 85))

    final = add_shadow(frame, radius=20, offset=(0, 12), color=(30, 27, 24, 52))
    final.save(out_path)


def make_browser_frame(img, out_path, url="main.d2c6lmokmarfkc.amplifyapp.com", target_w=1380):
    """Wrap a desktop screenshot in a crisp warm macOS-style browser frame."""
    sw, sh = img.size
    bar_h = 52
    scale = target_w / sw
    nw, nh = target_w, int(sh * scale)
    screen = img.convert("RGBA").resize((nw, nh), Image.Resampling.LANCZOS)

    fw = nw
    fh = nh + bar_h
    radius = 20

    win = Image.new("RGBA", (fw, fh), (0, 0, 0, 0))
    body = Image.new("RGBA", (fw, fh), SURFACE)
    d = ImageDraw.Draw(body)
    # Title bar
    d.rectangle([0, 0, fw, bar_h], fill=(244, 239, 232, 255))
    d.line([(0, bar_h - 1), (fw, bar_h - 1)], fill=OUTLINE_STRONG, width=2)
    # Traffic light dots
    for i, c in enumerate([(232, 108, 97, 255), (244, 191, 79, 255), (97, 197, 84, 255)]):
        cx = 26 + i * 24
        d.ellipse([cx - 7, bar_h // 2 - 7, cx + 7, bar_h // 2 + 7], fill=c)
    # Address pill
    ax1, ax2 = 160, fw - 160
    d.rounded_rectangle([ax1, 10, ax2, bar_h - 10], radius=12, fill=SURFACE, outline=OUTLINE, width=2)
    # Lock dot + URL
    d.ellipse([ax1 + 16, bar_h // 2 - 5, ax1 + 26, bar_h // 2 + 5], fill=SAGE)
    uf = font(18, "reg")
    bbox = d.textbbox((0, 0), url, font=uf)
    tw = bbox[2] - bbox[0]
    d.text(((ax1 + ax2) // 2 - tw // 2 + 8, bar_h // 2 - 12), url, font=uf, fill=MUTED)
    # Paste screenshot
    body.paste(screen, (0, bar_h))

    win.paste(body, (0, 0), rounded_mask((fw, fh), radius))
    wd = ImageDraw.Draw(win)
    wd.rounded_rectangle([1, 1, fw - 2, fh - 2], radius=radius, outline=OUTLINE_STRONG, width=2)

    final = add_shadow(win, radius=22, offset=(0, 14), color=(30, 27, 24, 48))
    final.save(out_path)


def make_delhi_ncr_map(out_path):
    """Render a crisp, editorial Delhi NCR relief-network map using REAL fixture lat/lng."""
    S = 2
    W, H = 1280 * S, 860 * S
    im = Image.new("RGBA", (W, H), CREAM_WARM)
    d = ImageDraw.Draw(im)

    # Outer card surface background
    d.rounded_rectangle([0, 0, W - 1, H - 1], radius=36 * S, fill=(252, 248, 242, 255), outline=OUTLINE_STRONG, width=3 * S)

    # Real coordinates from packages/fixtures/src/hubs.ts and shelters.ts
    hubs = [
        ("H-DWARKA-12", "Dwarka Sec 12", 28.5921, 77.0460, "310 blankets · 4 jackets"),
        ("H-ROHINI-7", "Rohini Sec 7", 28.7041, 77.1025, "22 blankets · 7 jackets"),
        ("H-OKHLA-3", "Okhla Phase 3", 28.5355, 77.2730, "180 blankets · 30 in transit"),
        ("H-NOIDA-62", "Noida Sec 62", 28.6274, 77.3716, "55 sleeping bags bundled"),
    ]
    shelters = [
        ("S-KAPASHERA", "Kapashera", 28.5200, 77.0620, "NORMAL · 20 sleeping bags"),
        ("S-YAMUNA-PUSHTA", "Yamuna Pushta", 28.6670, 77.2290, "CRITICAL · 80 blankets"),
        ("S-SEELAMPUR", "Seelampur", 28.6700, 77.2680, "PARTIAL · 30 in van"),
        ("S-NIZAMUDDIN", "Nizamuddin", 28.5918, 77.2432, "AMENDED · 40 in van"),
        ("S-SARAI-KALE", "Sarai Kale Khan", 28.5885, 77.2585, "HIGH · 25 jackets"),
        ("S-MAYUR-VIHAR", "Mayur Vihar Ph 1", 28.6050, 77.2910, "CRITICAL · infant blankets"),
    ]

    # Coordinate bounds with generous padding
    lat_min, lat_max = 28.485, 28.745
    lng_min, lng_max = 76.995, 77.430
    pad_l, pad_r, pad_t, pad_b = 70 * S, 70 * S, 96 * S, 78 * S

    def proj(lat, lng):
        x = pad_l + (lng - lng_min) / (lng_max - lng_min) * (W - pad_l - pad_r)
        y = pad_t + (lat_max - lat) / (lat_max - lat_min) * (H - pad_t - pad_b)
        return (x, y)

    # Subtle latitude/longitude grid lines
    for i in range(1, 6):
        gx = pad_l + i * (W - pad_l - pad_r) / 6
        d.line([(gx, pad_t), (gx, H - pad_b)], fill=(236, 229, 219, 255), width=2)
    for j in range(1, 5):
        gy = pad_t + j * (H - pad_t - pad_b) / 5
        d.line([(pad_l, gy), (W - pad_r, gy)], fill=(236, 229, 219, 255), width=2)

    # Stylized Outer Ring Road ellipse around central Delhi
    c1 = proj(28.69, 77.11)
    c2 = proj(28.525, 77.305)
    d.ellipse([c1[0], c1[1], c2[0], c2[1]], outline=(228, 219, 206, 255), width=5 * S)

    # Stylized Yamuna River path (approx real coordinates flowing N -> S)
    yamuna = [
        (28.748, 77.212), (28.710, 77.224), (28.678, 77.232),
        (28.645, 77.246), (28.615, 77.262), (28.582, 77.284),
        (28.545, 77.310), (28.505, 77.338), (28.482, 77.350),
    ]
    ypts = [proj(la, lo) for la, lo in yamuna]
    d.line(ypts, fill=(182, 214, 236, 255), width=22 * S, joint="curve")
    d.line(ypts, fill=(210, 232, 246, 255), width=10 * S, joint="curve")
    # River label
    rx, ry = proj(28.718, 77.236)
    d.text((rx, ry), "Yamuna River", font=font(18 * S, "semi"), fill=(76, 128, 166, 255))

    # Draw dashed route connections between hubs & relevant shelters
    hub_map = {h[0]: h for h in hubs}
    sh_map = {s[0]: s for s in shelters}
    routes = [
        ("H-DWARKA-12", "S-YAMUNA-PUSHTA", ORANGE, True),
        ("H-OKHLA-3", "S-SEELAMPUR", SAGE, True),
        ("H-DWARKA-12", "S-NIZAMUDDIN", ORANGE, False),
        ("H-NOIDA-62", "S-MAYUR-VIHAR", MUTED, False),
        ("H-NOIDA-62", "S-KAPASHERA", (150, 140, 130, 255), False),
        ("H-ROHINI-7", "S-YAMUNA-PUSHTA", MUTED, False),
        ("H-OKHLA-3", "S-SARAI-KALE", SAGE, False),
    ]

    def draw_dashed(p1, p2, color, width, dash=14 * S, gap=10 * S):
        x1, y1 = p1
        x2, y2 = p2
        dist = math.hypot(x2 - x1, y2 - y1)
        steps = max(1, int(dist / (dash + gap)))
        for k in range(steps + 1):
            t0 = min(1.0, k * (dash + gap) / dist)
            t1 = min(1.0, (k * (dash + gap) + dash) / dist)
            d.line(
                [(x1 + (x2 - x1) * t0, y1 + (y2 - y1) * t0), (x1 + (x2 - x1) * t1, y1 + (y2 - y1) * t1)],
                fill=color,
                width=width,
            )

    for hid, sid, col, label_it in routes:
        h = hub_map[hid]
        s = sh_map[sid]
        p1, p2 = proj(h[2], h[3]), proj(s[2], s[3])
        draw_dashed(p1, p2, (col[0], col[1], col[2], 175), 4 * S if label_it else 3 * S)
        if label_it:
            km = haversine_km(h[2], h[3], s[2], s[3])
            t_lbl = 0.76 if hid == "H-OKHLA-3" else 0.50
            mx = p1[0] + (p2[0] - p1[0]) * t_lbl
            my = p1[1] + (p2[1] - p1[1]) * t_lbl
            lbl = f"{km:.1f} km"
            lf = font(17 * S, "bold")
            bb = d.textbbox((0, 0), lbl, font=lf)
            tw, th = bb[2] - bb[0], bb[3] - bb[1]
            d.rounded_rectangle(
                [mx - tw / 2 - 10 * S, my - th / 2 - 6 * S, mx + tw / 2 + 10 * S, my + th / 2 + 8 * S],
                radius=12 * S,
                fill=(255, 255, 255, 240),
                outline=(col[0], col[1], col[2], 160),
                width=2 * S,
            )
            d.text((mx - tw / 2, my - th / 2 - 2 * S), lbl, font=lf, fill=INK)

    # Custom label placement offsets to guarantee zero overlap
    hub_offsets = {
        "H-DWARKA-12": (-10 * S, -80 * S, "left"),
        "H-ROHINI-7": (26 * S, -34 * S, "left"),
        "H-OKHLA-3": (24 * S, 18 * S, "left"),
        "H-NOIDA-62": (18 * S, -82 * S, "right"),
    }
    sh_offsets = {
        "S-KAPASHERA": (22 * S, -14 * S, "left"),
        "S-YAMUNA-PUSHTA": (-20 * S, -60 * S, "right"),
        "S-SEELAMPUR": (22 * S, -50 * S, "left"),
        "S-NIZAMUDDIN": (-22 * S, -40 * S, "right"),
        "S-SARAI-KALE": (-20 * S, 20 * S, "right"),
        "S-MAYUR-VIHAR": (20 * S, 16 * S, "left"),
    }

    # Draw shelters
    for sid, name, lat, lng, note in shelters:
        x, y = proj(lat, lng)
        is_crit = "CRITICAL" in note
        is_amend = "AMENDED" in note
        col = RED if is_crit else (ORANGE if is_amend else SAGE)
        r = 12 * S
        d.ellipse([x - r - 6 * S, y - r - 6 * S, x + r + 6 * S, y + r + 6 * S], fill=(col[0], col[1], col[2], 45))
        d.ellipse([x - r, y - r, x + r, y + r], fill=col, outline=SURFACE, width=4 * S)
        ox, oy, align = sh_offsets[sid]
        nf = font(18 * S, "bold")
        sf = font(14 * S, "reg")
        bb = d.textbbox((0, 0), name, font=nf)
        bb2 = d.textbbox((0, 0), note, font=sf)
        bw = max(bb[2] - bb[0], bb2[2] - bb2[0]) + 22 * S
        bh = 52 * S
        bx = x + ox if align == "left" else x + ox - bw
        by = y + oy
        d.rounded_rectangle([bx, by, bx + bw, by + bh], radius=12 * S, fill=(255, 255, 255, 240), outline=OUTLINE_STRONG, width=2 * S)
        d.text((bx + 11 * S, by + 6 * S), name, font=nf, fill=INK)
        d.text((bx + 11 * S, by + 29 * S), note, font=sf, fill=col)

    # Draw hubs (bigger orange squares/diamonds with white ring)
    for hid, name, lat, lng, note in hubs:
        x, y = proj(lat, lng)
        r = 17 * S
        d.rounded_rectangle([x - r - 6 * S, y - r - 6 * S, x + r + 6 * S, y + r + 6 * S], radius=12 * S, fill=(234, 123, 36, 52))
        d.rounded_rectangle([x - r, y - r, x + r, y + r], radius=9 * S, fill=ORANGE, outline=SURFACE, width=4 * S)
        d.text((x - 7 * S, y - 12 * S), "H", font=font(18 * S, "bold"), fill=SURFACE)
        ox, oy, align = hub_offsets[hid]
        nf = font(20 * S, "bold")
        sf = font(15 * S, "semi")
        bb = d.textbbox((0, 0), name, font=nf)
        bb2 = d.textbbox((0, 0), note, font=sf)
        bw = max(bb[2] - bb[0], bb2[2] - bb2[0]) + 24 * S
        bh = 56 * S
        bx = x + ox if align == "left" else x + ox - bw
        by = y + oy
        d.rounded_rectangle([bx, by, bx + bw, by + bh], radius=12 * S, fill=INK, outline=ORANGE, width=2 * S)
        d.text((bx + 12 * S, by + 6 * S), name, font=nf, fill=SURFACE)
        d.text((bx + 12 * S, by + 31 * S), note, font=sf, fill=AMBER)

    # Header bar
    d.text((40 * S, 24 * S), "DELHI NCR RELIEF NETWORK", font=font(24 * S, "bold"), fill=INK)
    d.text((40 * S, 54 * S), "Real hub & shelter coordinates from packages/fixtures · straight-line haversine distances", font=font(17 * S, "reg"), fill=MUTED)

    # Legend pill at bottom
    ly = H - 56 * S
    d.rounded_rectangle([36 * S, ly - 10 * S, W - 36 * S, ly + 36 * S], radius=22 * S, fill=SURFACE, outline=OUTLINE, width=2 * S)
    items = [
        (ORANGE, "sq", "Collection Hub (4)"),
        (RED, "dot", "Critical Shelter"),
        (ORANGE, "dot", "Amended Mid-Route"),
        (SAGE, "dot", "Partial / Normal Shelter"),
    ]
    lx = 62 * S
    for col, kind, text in items:
        if kind == "sq":
            d.rounded_rectangle([lx, ly + 3 * S, lx + 20 * S, ly + 23 * S], radius=5 * S, fill=col)
        else:
            d.ellipse([lx, ly + 3 * S, lx + 20 * S, ly + 23 * S], fill=col)
        d.text((lx + 29 * S, ly + 1 * S), text, font=font(17 * S, "semi"), fill=INK)
        lx += int((len(text) * 10.5 + 75) * S)

    # Resize down to crisp 1x
    im.resize((W // S, H // S), Image.Resampling.LANCZOS).save(out_path)


def main():
    print("1) Generating shield logo...")
    make_shield_logo(os.path.join(GEN, "shield_logo.png"))

    print("2) Generating hero relief van card...")
    make_hero_card(os.path.join(BRAND, "hero-relief-van.png"), os.path.join(GEN, "hero_card.png"))

    print("3) Generating Delhi NCR real-coordinate map...")
    make_delhi_ncr_map(os.path.join(GEN, "map_delhi_ncr.png"))

    print("4) Framing committed repo screenshots...")
    # Hub stock (desktop)
    hub_stock = Image.open(os.path.join(SHOTS, "hub-stock.png"))
    make_browser_frame(hub_stock, os.path.join(GEN, "browser_hub_stock.png"), "main.d2c6lmokmarfkc.amplifyapp.com/hub", target_w=1380)

    # Amendment card (phone)
    amend = Image.open(os.path.join(SHOTS, "amendment-card.png"))
    make_phone_frame(amend, os.path.join(GEN, "phone_amendment.png"), target_screen_w=520)

    # Split the very tall board-race-loser.png (780x3116) into two crisp phone-viewport crops!
    loser = Image.open(os.path.join(SHOTS, "board-race-loser.png"))
    lw, lh = loser.size
    # Top view: header + tabs + Available now + Lost Claim Card + B-CONTEST-1
    top_crop = loser.crop((0, 0, lw, min(lh, 1690)))
    make_phone_frame(top_crop, os.path.join(GEN, "phone_race_loser_top.png"), target_screen_w=500)

    # Bottom view: stitch clean top brand header + B-2M9 ("Take 40") + B-9QF + B-6XJ
    header_strip = loser.crop((0, 0, lw, 148))
    spacer = Image.new("RGBA", (lw, 18), CREAM)
    lower_strip = loser.crop((0, 1940, lw, lh))
    combo = Image.new("RGBA", (lw, header_strip.height + spacer.height + lower_strip.height), CREAM)
    combo.paste(header_strip, (0, 0))
    combo.paste(spacer, (0, header_strip.height))
    combo.paste(lower_strip, (0, header_strip.height + spacer.height))
    make_phone_frame(combo, os.path.join(GEN, "phone_take_40.png"), target_screen_w=500)

    # Frame any live_shots captured from the real site!
    live_map = [
        ("auth-desktop.png", "browser", "main.d2c6lmokmarfkc.amplifyapp.com", "browser_auth.png", 1360),
        ("auth-phone.png", "phone", "", "phone_auth.png", 460),
        ("hub-intake.png", "browser", "main.d2c6lmokmarfkc.amplifyapp.com/hub", "browser_hub_intake.png", 1320),
        ("hub-bundles.png", "browser", "main.d2c6lmokmarfkc.amplifyapp.com/hub", "browser_hub_bundles.png", 1320),
        ("hub-activity.png", "browser", "main.d2c6lmokmarfkc.amplifyapp.com/hub", "browser_hub_activity.png", 1320),
        ("shelter-desktop.png", "browser", "main.d2c6lmokmarfkc.amplifyapp.com/shelter", "browser_shelter.png", 1320),
        ("volunteer-board-desktop.png", "browser", "main.d2c6lmokmarfkc.amplifyapp.com/volunteer", "browser_volunteer_board.png", 1320),
        ("volunteer-board-phone.png", "phone", "", "phone_volunteer_board.png", 500),
    ]
    if os.path.isdir(LIVE_SHOTS):
        for fname, kind, url, out_name, tw in live_map:
            p = os.path.join(LIVE_SHOTS, fname)
            if os.path.exists(p):
                print(f"5) Framing live screenshot {fname} -> {out_name}")
                im = Image.open(p)
                if kind == "browser":
                    make_browser_frame(im, os.path.join(GEN, out_name), url, target_w=tw)
                else:
                    # Cap ultra-tall mobile fullPage crops to ~1700px so text stays large & crisp
                    if im.height > 1750:
                        im = im.crop((0, 0, im.width, 1750))
                    make_phone_frame(im, os.path.join(GEN, out_name), target_screen_w=tw)

    print("All assets generated in", GEN)


if __name__ == "__main__":
    main()
