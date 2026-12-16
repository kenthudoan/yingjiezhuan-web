#!/usr/bin/env python3
"""Audit actual Unicode cmap, not browser font fallback. pip install fonttools brotli."""
from pathlib import Path
import argparse
import json
import unicodedata
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("--report", type=Path)
args = parser.parse_args()
required = {unicodedata.normalize("NFC", base + tone)
            for base in "aăâeêioôơuưyAĂÂEÊIOÔƠUƯY"
            for tone in ("", "\u0301", "\u0300", "\u0309", "\u0303", "\u0323")} | {"đ", "Đ"}
nfd = set("".join(unicodedata.normalize("NFD", c) for c in required))
assert len(required) == 146
results = []
for name, strict in (("fusion-pixel-12px-zh_hans.woff2", False), ("vt323/VT323-Regular.ttf", True)):
    font = TTFont(ROOT / "public/assets/font" / name)
    cmap = font.getBestCmap()
    def missing(chars):
        return [f"U+{ord(c):04X} {c}" for c in sorted(chars)
                if ord(c) not in cmap or cmap[ord(c)] == ".notdef"]
    a, b = missing(required), missing(nfd)
    results.append(dict(file=name, required=len(required), present=len(required)-len(a),
                        missing_nfc=a, missing_nfd=b, required_for_vi=strict))
report = json.dumps(results, ensure_ascii=False, indent=2)
print(report)
if args.report:
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(report + "\n", encoding="utf-8")
raise SystemExit(1 if any(x["required_for_vi"] and (x["missing_nfc"] or x["missing_nfd"]) for x in results) else 0)
