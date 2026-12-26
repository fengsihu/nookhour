"""Native app icon extraction should produce valid PNGs."""
from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from PIL import Image  # noqa: E402

import icons  # noqa: E402


@unittest.skipUnless(os.name == "nt", "Windows-only icon extraction")
class IconExtractionTests(unittest.TestCase):
    def test_explorer_icon_is_cached_as_png(self) -> None:
        explorer = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "explorer.exe"
        self.assertTrue(explorer.is_file())
        with tempfile.TemporaryDirectory() as tmp:
            path = icons.icon_for(str(explorer), Path(tmp))
            self.assertIsNotNone(path)
            with Image.open(path) as image:
                self.assertEqual(image.format, "PNG")
                self.assertEqual(image.size, (64, 64))
            self.assertIsNotNone(icons.icon_for(str(explorer), Path(tmp)))


if __name__ == "__main__":
    unittest.main()
