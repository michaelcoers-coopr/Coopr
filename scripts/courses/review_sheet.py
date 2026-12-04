"""Draw a review sheet from a supplied image and the points in a JSON file. No points are added."""
import hashlib
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw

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
    lines = [
        meta.get("title") or "Alignment review",
        "Result: pending. This sheet is not an approval.",
        "Feature fidelity: unreviewed. It is separate from the fit.",
        "Overlays stay off until independent checkpoints and a human review exist.",
        f"Points supplied: {len(points)}.",
    ]
    for point in points:
        lines.append(f"{point.get('name')} source={point.get('source', 'supplied')} independent={point.get('independent')}")
    if not points:
        lines.append("No independent checkpoints were supplied. None were invented.")
    height = plate.height + 24 + 18 * len(lines)
    canvas = Image.new("RGB", (max(plate.width, 640), height), (255, 255, 255))
    canvas.paste(plate, (0, 0))
    draw = ImageDraw.Draw(canvas)
    y = plate.height + 8
    for line in lines:
        draw.text((8, y), line, fill=(11, 31, 58))
        y += 18
    out.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out, format="PNG")
    digest = hashlib.sha256(out.read_bytes()).hexdigest()
    print(digest)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
