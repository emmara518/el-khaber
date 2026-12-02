#!/usr/bin/env python3
"""EL-KHABIR web font pipeline (one-time asset transform; outputs are committed).

Converts the bundled OFL TTFs to WOFF2 for the web build and subsets the
Ionicons icon font to the glyphs the app actually uses.

Rules (perf-remediation sprint 2026-12-02):
- Text fonts: pure TTF->WOFF2 format conversion via fontTools' table-preserving
  repack (TTFont.save(flavor='woff2')). NO subsetting: every glyph, every
  layout feature and every cmap entry is preserved byte-for-byte semantics —
  only the compression container changes. numGlyphs is identical before/after.
- Ionicons: the full font (432 KB) ships ~700 glyphs but the app uses exactly
  two (logo-google, logo-facebook on the auth screens). A subset keeps those
  two glyphs + .notdef for both native (TTF) and web (WOFF2).
- ArefRuqaa-Regular is removed entirely: `typography.displayRegular` has zero
  usages (grep-verified).
- TTFs stay in the repo for the native builds (expo-font cannot load WOFF2 on
  iOS/Android); WOFF2 is referenced only by `src/ui/fonts.ts` (web).

Run:  python scripts/convert-fonts.py   (requires fonttools + brotli)
"""

import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
FONTS = ROOT / "src" / "assets" / "fonts"

# Ionicons subset: the only glyphs the app renders (see
# src/ui/social-icons.tsx). Codepoints from the @expo/vector-icons glyphmap.
IONICONS_CODEPOINTS = ["ECEE", "ECF6"]  # logo-facebook, logo-google
IONICONS_OPTIONS = [
    "--unicodes=" + ",".join(IONICONS_CODEPOINTS),
    "--notdef-glyph",
    "--notdef-outline",
    "--glyph-names",
    "--layout-features=*",
    "--name-IDs=*",
]


def num_glyphs(path: Path) -> int:
    with TTFont(str(path)) as font:
        return font["maxp"].numGlyphs


def convert_woff2(src: Path) -> Path:
    """Pure TTF->WOFF2 repack: no subsetting, all tables preserved."""
    dest = src.with_suffix(".woff2")
    before = num_glyphs(src)
    with TTFont(str(src)) as font:
        font.flavor = "woff2"
        font.save(str(dest))
    if num_glyphs(dest) != before:
        sys.exit(f"format conversion changed glyph count for {src}")
    kb_src = src.stat().st_size / 1024
    kb_dest = dest.stat().st_size / 1024
    print(
        f"{src.name:>40s} -> {dest.name:<40s} {kb_src:7.1f} KB -> {kb_dest:6.1f} KB "
        f"({100 - 100 * kb_dest / kb_src:4.1f}% smaller)"
    )
    return dest


def subset_ionicons(src: Path, dest: Path, flavor: str | None) -> None:
    args = [str(src), *IONICONS_OPTIONS, f"--output-file={dest}"]
    if flavor:
        args.append(f"--flavor={flavor}")
    result = subset.main(args)
    if result not in (0, None):
        sys.exit(f"pyftsubset failed for {src}")


def main() -> None:
    text_fonts = [
        "Alexandria/Alexandria-Regular.ttf",
        "Alexandria/Alexandria-Medium.ttf",
        "Alexandria/Alexandria-SemiBold.ttf",
        "Alexandria/Alexandria-Bold.ttf",
        "Alexandria/Alexandria-ExtraBold.ttf",
        "ArefRuqaa/ArefRuqaa-Bold.ttf",
        "icons/Feather.ttf",
    ]

    for rel in text_fonts:
        convert_woff2(FONTS / rel)

    ionicons = FONTS / "icons/Ionicons.ttf"
    subset_ionicons(ionicons, FONTS / "icons/Ionicons-subset.woff2", "woff2")
    subset_ionicons(ionicons, FONTS / "icons/Ionicons-subset.ttf", None)

    print("\nGlyph coverage (numGlyphs):")
    for rel in text_fonts:
        src = FONTS / rel
        dest = src.with_suffix(".woff2")
        marker = "OK" if num_glyphs(src) == num_glyphs(dest) else "MISMATCH"
        print(f"  {rel:<44s} {num_glyphs(src):5d} -> {num_glyphs(dest):5d}  [{marker}]")
    print(f"  {'icons/Ionicons.ttf (full):':<44s} {num_glyphs(ionicons):5d} -> replaced by subset:")
    for name in ("Ionicons-subset.woff2", "Ionicons-subset.ttf"):
        dest = FONTS / "icons" / name
        print(f"  {name:<44s} {num_glyphs(dest):5d}  (2 brand glyphs + .notdef)")


if __name__ == "__main__":
    main()
