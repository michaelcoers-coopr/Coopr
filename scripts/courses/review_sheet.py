"""Draw a review sheet. Markers and residuals come only from the JSON. No points are added."""
import hashlib
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

NAVY = (11, 31, 58)
LIME = (138, 201, 38)
RED = (200, 16, 46)
WHITE = (255, 255, 255)
try:
    FONT = ImageFont.load_default(size=18)
except TypeError:
    FONT = ImageFont.load_default()


def marker(draw: ImageDraw.ImageDraw, xy: tuple[float, float], color: tuple[int, int, int], independent: bool, bounds: tuple[int, int]) -> None:
    radius = 7
    x = min(max(xy[0], radius), bounds[0] - radius - 1)
    y = min(max(xy[1], radius), bounds[1] - radius - 1)
    r = radius
    if independent:
        draw.ellipse((x - r, y - r, x + r, y + r), outline=color, width=3)
    else:
        draw.rectangle((x - r, y - r, x + r, y + r), outline=color, width=3)
    draw.ellipse((x - 2, y - 2, x + 2, y + 2), fill=color)


def main() -> int:
    image_path = Path(sys.argv[1])
    out = Path(sys.argv[2])
    meta = json.loads(Path(sys.argv[3]).read_text())
    with Image.open(image_path) as source:
        plate = source.convert("RGB")
        scale = min(1, 480 / max(plate.size))
        if scale < 1:
            plate = plate.resize((max(1, round(plate.width * scale)), max(1, round(plate.height * scale))), Image.Resampling.LANCZOS)
    points = list(meta.get("points") or [])
    draw = ImageDraw.Draw(plate)
    for point in points:
        expected = point.get("expectedPx") or [0, 0]
        observed = point.get("observedPx") or expected
        color = LIME if point.get("pass") else RED
        independent = bool(point.get("independent"))
        marker(draw, (expected[0] * scale, expected[1] * scale), NAVY, independent, plate.size)
        marker(draw, (observed[0] * scale, observed[1] * scale), color, independent, plate.size)
    status = meta.get("status") or "pending"
    sha = meta.get("sha256") or "unknown"
    if status == "approved":
        banner = "VISUALLY APPROVED"
        banner_color = LIME
        status_line = f"Status: VISUALLY APPROVED. Bound to sha256 {sha}."
    elif status == "rejected":
        banner = "REJECTED"
        banner_color = RED
        status_line = f"Status: REJECTED. Bound to sha256 {sha}. The live plate is unchanged."
    else:
        banner = "PENDING - NOT APPROVED"
        banner_color = RED
        status_line = f"Status: PENDING - NOT APPROVED. Bound to sha256 {sha}. This sheet is not an approval."
    lines = [
        meta.get("title") or "Alignment review",
        status_line,
        "Feature fidelity is separate from the fit and stays unreviewed until a person records it.",
        "Square = fit point. Circle = independent hold-out.",
        "Navy = expected. Lime = observed pass. Red = observed fail.",
        f"Points supplied: {len(points)}.",
    ]
    for point in points:
        expected = point.get("expectedPx") or ["?", "?"]
        observed = point.get("observedPx") or ["?", "?"]
        residual = point.get("residualPx")
        residual_text = f"{residual:.2f}px" if isinstance(residual, (int, float)) else "n/a"
        expected = [round(value, 1) if isinstance(value, (int, float)) else value for value in expected]
        observed = [round(value, 1) if isinstance(value, (int, float)) else value for value in observed]
        kind = "hold-out" if point.get("independent") else "fit"
        verdict = "pass" if point.get("pass") else "fail"
        lines.append(
            f"{point.get('name')} {kind} expected {expected} observed {observed} residual {residual_text} {verdict}"
        )
    if meta.get("note"):
        lines.append(str(meta["note"]))
    elif not points:
        lines.append("No checkpoints were supplied. None were invented. Overlays stay off.")
    width = max(plate.width, 720)
    # Measure actual glyph widths, including uninterrupted asset hashes.
    wrapped = []
    measure = ImageDraw.Draw(Image.new("RGB", (1, 1)))
    for line in lines:
        current = ""
        for char in str(line):
            if current and measure.textlength(current + char, font=FONT) > width - 16:
                wrapped.append(current)
                current = ""
            current += char
        wrapped.append(current)
    bbox = FONT.getbbox("Agjp")
    line_height = max(22, bbox[3] - min(0, bbox[1]) + 6)
    height = plate.height + 28 + line_height * len(wrapped)
    canvas = Image.new("RGB", (width, height), WHITE)
    canvas.paste(plate, (0, 0))
    ink = ImageDraw.Draw(canvas)
    ink.rectangle((canvas.width - 280, 8, canvas.width - 8, 36), fill=banner_color)
    ink.text((canvas.width - 270, 14), banner[:28], fill=NAVY if status == "approved" else WHITE, font=FONT)
    y = plate.height + 8
    for line in wrapped:
        ink.text((8, y), line, fill=NAVY, font=FONT)
        y += line_height
    out.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out, format="PNG")
    print(hashlib.sha256(out.read_bytes()).hexdigest())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
