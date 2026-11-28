import tempfile
import unittest
from pathlib import Path

from PIL import Image

from render import FONT, parse, render

OPEN = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40">'
RECT = '<rect width="80" height="40" fill="red"/>'

class RendererTests(unittest.TestCase):
    def test_rejects_unsafe_or_dynamic_inputs(self):
        cases = [
            '<script/>', '<rect onload="x"/>', '<animate/>', '<foreignObject/>',
            '<image href="data:image/png;base64,AA=="/>', '<use href="file:///unrelated"/>',
            '<use href="https://example.invalid/icon"/>', '<g xml:base="outside/"/>',
            '<style>@import "external.css";</style>', '<style>.a{fill:url(other.svg)}</style>',
            r'<style>.a{fill:u\72l(other.svg)}</style>', '<path style="animation: spin 1s"/>',
            '<style>rect:hover{fill:red}</style>', '<rect fill="url(//host/paint)"/>',
            '<style><title/>@import "other";</style>', '<path cursor="url(foo)"/>',
        ]
        for body in cases:
            with self.subTest(body=body), self.assertRaises(ValueError):
                parse((OPEN + body + '</svg>').encode())
        for prefix in ['<!DOCTYPE svg>', '<?xml-stylesheet href="external.css"?>']:
            with self.subTest(prefix=prefix), self.assertRaises(ValueError):
                parse((prefix + OPEN + RECT + '</svg>').encode())
        with self.assertRaises(Exception):
            parse(b'<svg')

    def test_local_paint_css_and_references(self):
        parse((OPEN + '<defs><linearGradient id="g"/><path id="p"/></defs>'
               '<style>.a{fill:url("#g");stroke:rgb(1,2,3)}</style>'
               '<use href="#p" class="a"/></svg>').encode())

    @unittest.skipUnless(FONT.exists(), "reference font unavailable")
    def test_real_pixels_padding_blank_and_symlinks(self):
        with tempfile.TemporaryDirectory() as td:
            source, dest = Path(td)/"art.svg", Path(td)/"art.png"
            source.write_text(OPEN + RECT + '</svg>')
            render(source, dest)
            with Image.open(dest) as img:
                self.assertEqual(img.size, (960, 720))
                self.assertEqual(img.getpixel((480, 119)), (255, 255, 255))
                self.assertEqual(img.getpixel((480, 120)), (255, 0, 0))
                self.assertEqual(img.getpixel((480, 599)), (255, 0, 0))
                self.assertEqual(img.getpixel((480, 600)), (255, 255, 255))
            for body in ['', '<rect width="80" height="40" fill="white"/>']:
                source.write_text(OPEN + body + '</svg>')
                with self.assertRaisesRegex(ValueError, "no visible content"):
                    render(source, dest)
            link = Path(td)/"alias.svg"
            link.symlink_to(source)
            with self.assertRaises(OSError):
                render(link, dest)

if __name__ == "__main__":
    unittest.main()
