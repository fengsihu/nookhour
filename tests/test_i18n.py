"""Keep the user-facing HTML translation table complete."""
from __future__ import annotations

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from tools import check_i18n  # noqa: E402


class I18nTests(unittest.TestCase):
    def test_html_strings_have_all_languages(self) -> None:
        missing = check_i18n.audit()
        self.assertEqual(missing, [], f"missing translations: {missing}")


if __name__ == "__main__":
    unittest.main()
