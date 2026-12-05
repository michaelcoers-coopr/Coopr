"""Write a delivery JPEG and a thumbnail from an immutable master. Skip work when the recipe matches."""
import hashlib
import json
import shutil
import sys
from pathlib import Path

from PIL import Image

RECIPE = "pillow-jpeg-q80-box1080x1920@2"
THUMB_RECIPE = "pillow-jpeg-q70-max270@1"


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def fit_box(image: Image.Image, box_w: int = 1080, box_h: int = 1920) -> tuple[Image.Image, float]:
    """Fit inside 1080x1920. Never upscale. Do not shrink a plate that already fits."""
    image = image.convert("RGB")
    scale = min(1.0, box_w / image.width, box_h / image.height)
    if scale == 1:
        return image, 1.0
    size = (max(1, round(image.width * scale)), max(1, round(image.height * scale)))
    return image.resize(size, Image.Resampling.LANCZOS), scale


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
            if sha256(delivery) != previous.get("deliverySha256") or sha256(thumb) != previous.get("thumbSha256"):
                print("Cached derivative checksum mismatch; restore verified files before optimizing.", file=sys.stderr)
                return 2
            if delivery.stat().st_size > max_bytes:
                print(f"Cached derivative exceeds {max_bytes} bytes.", file=sys.stderr)
                return 2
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
        is_jpeg = source.format == "JPEG"
        plate, scale = fit_box(source)
        small, _thumb_scale = fit_box(source, 270, 480)
    if scale == 1 and is_jpeg:
        shutil.copyfile(master, delivery)
    else:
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
        "scale": scale,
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
