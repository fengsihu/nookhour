"""Check that user-facing HTML strings have zh/en/ja translations.

Run from the repository root:

    python tools/check_i18n.py

The check intentionally skips native language names (中文 / 日本語), which
should stay in their own language in the language picker.
"""
from __future__ import annotations

import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TRANSLATIONS = ROOT / "i18n_translations.json"
INDEX = ROOT / "web" / "index.html"
ALLOWLIST = {"中文", "日本語"}
REQUIRED_KEYS = {
    "关闭窗口时",
    "最小化到托盘",
    "直接退出",
    "每次询问",
    "撤销步数",
    "撤销上一步",
    "命令面板",
    "数据状态",
    "有未保存的修改",
    "占使用",
    "占全天",
    "动态效果",
    "界面入场动画",
    "启动动画动效",
    "图表绘制动画",
}
_CJK = re.compile(r"[\u4e00-\u9fff]")


class _TextCollector(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.values: list[str] = []
        self._skip = 0
        self._ignore_tags: list[bool] = []

    def _ignored(self) -> bool:
        return any(self._ignore_tags)

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        ignored = any(name == "data-i18n-ignore" for name, _ in attrs)
        self._ignore_tags.append(ignored)
        if tag in {"script", "style"}:
            self._skip += 1
        if self._ignored():
            return
        for name, value in attrs:
            if name in {"title", "placeholder", "aria-label", "alt"} and value:
                self.values.append(value.strip())

    def handle_endtag(self, tag: str) -> None:
        if tag in {"script", "style"} and self._skip:
            self._skip -= 1
        if self._ignore_tags:
            self._ignore_tags.pop()

    def handle_data(self, data: str) -> None:
        if not self._skip and not self._ignored():
            value = data.strip()
            if value:
                self.values.append(value)


def load_translations() -> dict[str, dict[str, str]]:
    return json.loads(TRANSLATIONS.read_text(encoding="utf-8"))


def html_strings() -> list[str]:
    parser = _TextCollector()
    parser.feed(INDEX.read_text(encoding="utf-8"))
    seen: dict[str, None] = {}
    for value in parser.values:
        if _CJK.search(value) and value not in ALLOWLIST:
            seen[value] = None
    return list(seen)


def audit() -> list[str]:
    translations = load_translations()
    missing = [value for value in html_strings() if value not in translations]
    missing.extend(key for key in REQUIRED_KEYS if key not in translations)
    return sorted(set(missing))


def main() -> int:
    missing = audit()
    if missing:
        print(f"Missing translations: {len(missing)}", file=sys.stderr)
        for value in missing:
            print(f"  {value}", file=sys.stderr)
        return 1
    print("i18n coverage OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
