"""生成站点自带封面图的响应式版本；不读取用户上传文件。"""
from pathlib import Path
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "frontend" / "public" / "images"
DESTINATION = SOURCE / "responsive"
DESTINATION.mkdir(exist_ok=True)

for name in ("mountain", "forest", "coast", "table", "city", "night"):
    with Image.open(SOURCE / f"{name}.jpg") as original:
        source = ImageOps.exif_transpose(original).convert("RGB")
        for width in (160, 320, 640, 960, 1280):
            actual = min(width, source.width)
            height = max(1, round(source.height * actual / source.width))
            resized = source.resize((actual, height), Image.Resampling.LANCZOS)
            resized.save(DESTINATION / f"{name}-{width}.jpg", quality=80, optimize=True, progressive=True)
        print(f"{name}: {source.width} x {source.height}")
