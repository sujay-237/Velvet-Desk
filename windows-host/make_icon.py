from pathlib import Path
from PIL import Image, ImageDraw


def build_ico(out_path: Path) -> None:
    """Create a 256x256 Botanical Blossom & Petrol-Jade crest .ico."""
    size = 256
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Outer Petal Ivory medallion with Blush Sakura & Dove Grey rim
    draw.ellipse((6, 6, 250, 250), fill="#F4F5F3", outline="#D5B5C1", width=8)
    # Inner Deep Aegean Petrol circle with Jade accent ring
    draw.ellipse((20, 20, 236, 236), fill="#254F5B", outline="#4E9B88", width=6)
    # Crisp Petal White calligraphic 'V'
    draw.line([(78, 80), (128, 186), (178, 80)], fill="#F4F5F3", width=18, joint="curve")
    # Jade stamen accent dot at crest top
    draw.ellipse((118, 42, 138, 62), fill="#4E9B88")
    img.save(
        out_path,
        format="ICO",
        sizes=[(256, 256), (128, 128), (64, 64), (32, 32), (16, 16)],
    )


if __name__ == "__main__":
    build_ico(Path(__file__).resolve().parent / "velvetdesk.ico")
