"""应用目录收敛的等价性回归：确保 display/friendly/category/identity 三者一致。

金样是"每一处来源都指向同一个答案"——而非快照某个历史 bug。具体断言：

1. friendly_app 对目录表里每个别名都返回该条目的显示名；
2. categories.resolve 对目录表里每个别名都返回该条目的分类；
3. app_identity 产生的 registry matcher 与目录表一一对应；
4. "时隅"进程与 python 特判不受影响。
"""
from __future__ import annotations

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import app_catalog as catalog  # noqa: E402
import categories  # noqa: E402
from app_identity import BUILTIN_APPS  # noqa: E402
from tracker import friendly_app  # noqa: E402


class CatalogConvergenceTests(unittest.TestCase):
    def test_friendly_app_matches_catalog_display(self) -> None:
        for entry in catalog.APP_CATALOG:
            for alias in entry.aliases:
                got = friendly_app(f"C:\\Apps\\{alias}.exe", "")
                self.assertEqual(
                    got, entry.display, f"friendly_app({alias!r}) => {got!r}, 期望 {entry.display!r}"
                )

    def test_categories_resolve_matches_catalog_category(self) -> None:
        for entry in catalog.APP_CATALOG:
            for _alias in entry.aliases:
                got = categories.resolve(entry.display)
                self.assertEqual(
                    got, entry.category,
                    f"categories.resolve(display={entry.display!r}) => {got!r}, 期望 {entry.category!r}",
                )

    def test_identity_matchers_match_catalog(self) -> None:
        matchers_by_exe = {}
        for entry in BUILTIN_APPS:
            for kind, value, confidence in entry["matchers"]:
                if kind == "exe":
                    matchers_by_exe[value] = (entry["app_id"], entry["display_name"], confidence)
        for entry in catalog.APP_CATALOG:
            for alias in entry.aliases:
                exe = f"{alias}.exe"
                self.assertIn(exe, matchers_by_exe, f"identity 缺少别名 {alias!r}")
                app_id, display, confidence = matchers_by_exe[exe]
                self.assertEqual(app_id, entry.app_id)
                self.assertEqual(display, entry.display)
                self.assertEqual(confidence, 100)

    def test_catalog_aliases_are_normalized(self) -> None:
        # 别名必须是 stem（无 .exe、全小写、无空白包裹），否则各派生器会失配。
        for entry in catalog.APP_CATALOG:
            self.assertTrue(entry.category in catalog.CATEGORY_KEYS)
            for _alias in entry.aliases:
                self.assertFalse(_alias.endswith(".exe"), f"别名 {_alias!r} 不应带 .exe")
                self.assertEqual(_alias, _alias.casefold(), f"别名 {_alias!r} 应小写")
                self.assertEqual(_alias, _alias.strip(), f"别名 {_alias!r} 不应带空白")

    def test_nookhour_python_special_case_survives(self) -> None:
        self.assertEqual(
            friendly_app(r"C:\Python\python.exe", "时隅运行中"),
            "时隅",
        )


if __name__ == "__main__":
    unittest.main()
