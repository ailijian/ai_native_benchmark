"""Validate a static SVG and render it on a white 960 × 720 exhibition canvas."""
import argparse
import hashlib
import io
import json
import os
import re
import stat
import sys
import tempfile
from pathlib import Path
from xml.parsers import expat

import resvg_py
import tinycss2
from defusedxml import ElementTree
from PIL import Image, ImageChops

SVG = "{http://www.w3.org/2000/svg}"
XLINK = "{http://www.w3.org/1999/xlink}"
XML = "{http://www.w3.org/XML/1998/namespace}"
ELEMENTS = set("""
svg g defs title desc style path rect circle ellipse line polyline polygon text
tspan textPath use symbol linearGradient radialGradient stop pattern clipPath
mask marker filter feGaussianBlur feOffset feMerge feMergeNode feComposite
feBlend feFlood feColorMatrix feComponentTransfer feFuncR feFuncG feFuncB
feFuncA feTurbulence feDisplacementMap feDropShadow feMorphology
""".split())
PROPERTIES = set("""
fill fill-opacity fill-rule stroke stroke-width stroke-linecap stroke-linejoin
stroke-dasharray stroke-dashoffset stroke-miterlimit stroke-opacity opacity
color color-interpolation color-interpolation-filters font font-family font-size
font-style font-weight letter-spacing word-spacing text-anchor dominant-baseline
alignment-baseline paint-order vector-effect clip-path clip-rule mask filter
marker-start marker-mid marker-end stop-color stop-opacity flood-color flood-opacity
display visibility transform transform-origin shape-rendering text-rendering
""".split())
ATTRIBUTES = set("""
id class role version viewBox preserveAspectRatio x y x1 y1 x2 y2 dx dy
width height d points cx cy r rx ry fx fy fr pathLength offset
gradientUnits gradientTransform spreadMethod patternUnits patternContentUnits
patternTransform clipPathUnits maskUnits maskContentUnits markerUnits
markerWidth markerHeight refX refY orient textLength lengthAdjust rotate
startOffset method spacing filterUnits primitiveUnits in in2 result stdDeviation
operator k1 k2 k3 k4 mode type values tableValues slope intercept amplitude
exponent seed stitchTiles numOctaves baseFrequency scale xChannelSelector
yChannelSelector radius edgeMode color-rendering focusable enable-background
""".split())
CANVAS = (960, 720)
MAX_BYTES = 2 * 1024 * 1024
FONT = Path("/System/Library/Fonts/Supplemental/Arial.ttf")


def reject(reason):
    raise ValueError(reason)


def fragment(value):
    if not re.fullmatch(r"#[\w.:-]+", value):
        reject("resource reference outside a local fragment")


def tokens_safe(tokens):
    for token in tokens:
        if token.type == "url":
            fragment(token.value)
        elif token.type == "function":
            if token.lower_name == "url":
                args = [a for a in token.arguments if a.type != "whitespace"]
                if len(args) != 1 or args[0].type != "string":
                    reject("invalid resource reference")
                fragment(args[0].value)
            elif token.lower_name in {"rgb", "rgba", "hsl", "hsla", "matrix", "translate",
                                     "scale", "rotate", "skewx", "skewy", "translatex", "translatey"}:
                tokens_safe(token.arguments)
            else:
                reject("function outside the static profile")
        elif token.type in {"error", "at-keyword"}:
            reject("unsupported CSS token")
        elif hasattr(token, "content"):
            tokens_safe(token.content)


def declarations(css):
    for decl in tinycss2.parse_declaration_list(css, skip_whitespace=True, skip_comments=True):
        if decl.type != "declaration" or decl.lower_name not in PROPERTIES:
            reject("property outside the static CSS profile")
        tokens_safe(decl.value)


def parse(raw):
    # Processing instructions and DTDs are outside the public static profile.
    parser = expat.ParserCreate()
    parser.ProcessingInstructionHandler = lambda *args: reject("processing instruction")
    parser.StartDoctypeDeclHandler = lambda *args: reject("doctype")
    parser.Parse(raw, True)
    root = ElementTree.fromstring(raw, forbid_dtd=True)
    if root.tag != SVG + "svg":
        reject("missing SVG root")
    for node in root.iter():
        if not node.tag.startswith(SVG) or node.tag[len(SVG):] not in ELEMENTS:
            reject("element outside the static vector profile")
        if node.tag == SVG + "style":
            if len(node):
                reject("child element in stylesheet")
            for rule in tinycss2.parse_stylesheet(node.text or "", skip_comments=True, skip_whitespace=True):
                if rule.type != "qualified-rule":
                    reject("unsupported stylesheet rule")
                # Dynamic selectors change meaning in a browser.
                if any(t.type == "literal" and t.value == ":" for t in rule.prelude):
                    reject("dynamic selector")
                tokens_safe(rule.prelude)
                declarations(rule.content)
        for key, value in node.attrib.items():
            if key in ("href", XLINK + "href"):
                fragment(value)
            elif key in (XML + "space", XML + "lang"):
                continue
            elif key.startswith("{") or key.lower().startswith("on"):
                reject("foreign or event attribute")
            elif key == "style":
                declarations(value)
            elif key.lower() in {"base", "src", "tabindex", "cursor"}:
                reject("unsupported attribute")
            elif key in PROPERTIES:
                tokens_safe(tinycss2.parse_component_value_list(value))
            elif key not in ATTRIBUTES and not key.startswith(("aria-", "data-")):
                reject("attribute outside the static vector profile: " + key)
    return raw.decode("utf-8-sig")


def render(source, target, font=FONT):
    with os.fdopen(os.open(source, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as f:
        if not stat.S_ISREG(os.fstat(f.fileno()).st_mode):
            reject("input must be a regular file")
        raw = f.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        reject("input exceeds the renderer safety limit")
    svg = parse(raw)
    if not font.is_file():
        raise FileNotFoundError("reference font unavailable")
    png = resvg_py.svg_to_bytes(svg_string=svg, width=CANVAS[0], height=CANVAS[1],
                                skip_system_fonts=True, font_files=[str(font)], font_family="Arial")
    with Image.open(io.BytesIO(png)) as raster:
        if raster.width > CANVAS[0] or raster.height > CANVAS[1]:
            reject("renderer exceeded its viewport")
        canvas = Image.new("RGB", CANVAS, "white")
        rgba = raster.convert("RGBA")
        canvas.paste(rgba, ((CANVAS[0]-raster.width)//2, (CANVAS[1]-raster.height)//2), rgba)
    if ImageChops.difference(canvas, Image.new("RGB", CANVAS, "white")).getbbox() is None:
        reject("no visible content on the exhibition background")
    with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as f:
        temp = Path(f.name)
    try:
        canvas.save(temp, format="PNG")
        temp.replace(target)
    finally:
        temp.unlink(missing_ok=True)
    return {"svg_sha256": hashlib.sha256(raw).hexdigest(),
            "png_sha256": hashlib.sha256(target.read_bytes()).hexdigest(),
            "font_sha256": hashlib.sha256(font.read_bytes()).hexdigest(), "canvas": list(CANVAS)}


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("svg", type=Path)
    ap.add_argument("png", type=Path)
    ap.add_argument("--font", type=Path, default=FONT)
    args = ap.parse_args()
    try:
        print(json.dumps(render(args.svg, args.png, args.font)))
    except Exception as exc:
        print(f"{type(exc).__name__}: {exc}", file=sys.stderr)
        sys.exit(1)
