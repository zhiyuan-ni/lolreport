"""Decode both destinations in the fictional exports from check_sharing.cjs."""

import sys
from pathlib import Path

import zxingcpp
from PIL import Image


def check_exports(folder):
    posters = [f"{theme}-{scale}x" for theme in ("hero", "honors", "stats", "print", "profile")
               for scale in (1, 2)]
    images = posters + ["front", "back", "vault", "duo", "links", "studio"]
    websites = {"en": "https://lolreport.pro/", "zh": "https://lolreport.pro/?lang=zh"}
    for language, website in websites.items():
        expected = {website, "https://github.com/zhiyuan-ni/lolreport"}
        for label in images:
            path = folder / f"{language}-{label}.png"
            with Image.open(path) as image:
                codes = zxingcpp.read_barcodes(image, formats=zxingcpp.BarcodeFormat.QRCode)
                destinations = {code.text for code in codes}
            if destinations != expected:
                raise ValueError(f"{path.name} has unexpected QR destinations: {destinations}")
    print(f"Verified both project links in {len(websites) * len(images)} images.")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Provide the output folder from check_sharing.cjs")
    check_exports(Path(sys.argv[1]))
