"""Convert exported original product photos to video-editor-friendly PNGs.

Requires Pillow. Original dimensions and alpha channels are preserved.
"""
from pathlib import Path
import json
from PIL import Image, ImageOps

root = Path(__file__).resolve().parents[1] / "ad-assets"
source = root / "clean-photos"
destination = root / "ad-photos-png"
destination.mkdir(parents=True, exist_ok=True)
manifest = json.loads((source / "manifest.json").read_text(encoding="utf-8"))
prepared = []
for item in manifest:
    original = source / item["file"]
    target = destination / (original.stem + ".png")
    with Image.open(original) as image:
        image = ImageOps.exif_transpose(image)
        if image.mode not in ("RGB", "RGBA"):
            image = image.convert("RGBA" if "transparency" in image.info else "RGB")
        options = {}
        if image.info.get("icc_profile"):
            options["icc_profile"] = image.info["icc_profile"]
        image.save(target, format="PNG", **options)
        prepared.append({"name": item["name"], "file": target.name,
                         "width": image.width, "height": image.height})
(destination / "manifest.json").write_text(
    json.dumps(prepared, indent=2) + "\n", encoding="utf-8")
print(f"Prepared {len(prepared)} PNGs in {destination}")
