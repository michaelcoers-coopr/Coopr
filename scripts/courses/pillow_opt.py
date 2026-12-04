"""Write a delivery JPEG and a thumbnail from an immutable master. Skip work when the recipe matches."""
import hashlib
import json
import sys
from pathlib import Path

from PIL import Image

RECIPE = "pillow-jpeg-q80-max1080@1"
THUMB_RECIPE = "pillow-jpeg-q70-max270@1"


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def bounded(image: Image.Image, longest: int) -> Image.Image:
    image = image.convert("RGB")
    scale = min(1, longest / max(image.size))
    if scale == 1:
        return image
    size = (max(1, round(image.width * scale)), max(1, round(image.height * scale)))
    return image.resize(size, Image.Resampling.LANCZOS)


def main() -> int:
    master = Path(sys.argv[1])
    delivery = Path(sys.argv[2])
    thumb = Path(sys.argv[3])
    report_path = Path(sys.argv[4])
    max_bytes = int(sys.argv[5])
    master_sha = sha256(master)
    sidecar = delivery.with_suffix(delivery.suffix + ".recipe.json")
    if sidecar.exists() and delivery.exists() and thumb.exists():
        previous = json.loads(sidecar.read_text())
        if previous.get("masterSha256") == master_sha and previous.get("recipe") == RECIPE:
            with Image.open(delivery) as existing:
                width, height = existing.size
            report_path.write_text(json.dumps({
                "recipe": RECIPE,
                "regenerated": [],
                "masterSha256": master_sha,
                "deliverySha256": sha256(delivery),
                "width": width,
                "height": height,
                "visualScore": None,
                "visualThreshold": 90,
                "autoApproved": False,
            }))
            return 0
    delivery.parent.mkdir(parents=True, exist_ok=True)
    thumb.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(master) as source:
        plate = bounded(source, 1080)
        small = bounded(source, 270)
    plate.save(delivery, format="JPEG", quality=80, subsampling=2)
    small.save(thumb, format="JPEG", quality=70, subsampling=2)
    width, height = plate.size
    if delivery.stat().st_size > max_bytes:
        delivery.unlink(missing_ok=True)
        thumb.unlink(missing_ok=True)
        print(f"derivative {delivery.stat().st_size if delivery.exists() else 'removed'} exceeds {max_bytes}", file=sys.stderr)
        return 2
    sidecar.write_text(json.dumps({
        "recipe": RECIPE,
        "thumbRecipe": THUMB_RECIPE,
        "masterSha256": master_sha,
        "deliverySha256": sha256(delivery),
        "thumbSha256": sha256(thumb),
        "deliveryBytes": delivery.stat().st_size,
        "thumbBytes": thumb.stat().st_size,
        "width": width,
        "height": height,
    }, indent=2) + "\n")
    report_path.write_text(json.dumps({
        "recipe": RECIPE,
        "regenerated": [str(delivery), str(thumb)],
        "masterSha256": master_sha,
        "deliverySha256": sha256(delivery),
        "thumbSha256": sha256(thumb),
        "width": width,
        "height": height,
        "visualScore": None,
        "visualThreshold": 90,
        "autoApproved": False,
    }, indent=2) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
