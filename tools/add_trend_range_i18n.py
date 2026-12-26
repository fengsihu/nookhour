"""为「专注与趋势」的时间范围切换补三语文案（只补缺失项，幂等）。"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

ENTRIES = {
    "15 天": {"en": "15 days", "ja": "15 日"},
    "1 个月": {"en": "1 month", "ja": "1 か月"},
    "3 个月": {"en": "3 months", "ja": "3 か月"},
    "6 个月": {"en": "6 months", "ja": "6 か月"},
    "趋势时间范围": {"en": "Trend range", "ja": "トレンド期間"},
    "分类趋势": {"en": "Category trend", "ja": "カテゴリ別トレンド"},
}


def patch_json() -> None:
    path = ROOT / "i18n_translations.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    added = [key for key in ENTRIES if key not in data]
    for key in added:
        data[key] = ENTRIES[key]
    if added:
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"i18n_translations.json: 新增 {len(added)} 条")


def patch_i18n_js() -> None:
    path = ROOT / "web" / "i18n.js"
    text = path.read_text(encoding="utf-8")
    missing = [key for key in ENTRIES if f'"{key}":' not in text]
    if not missing:
        print("web/i18n.js: 无需补充")
        return
    start = text.index("const TRANSLATIONS")
    stop = text.index("const STORAGE_KEY")
    segment = text[start:stop]
    insert_at = segment.rfind("};")
    assert insert_at > 0, "TRANSLATIONS 结尾异常"
    addition = "".join(
        f',{json.dumps(key, ensure_ascii=False)}:{{'
        f'"en":{json.dumps(ENTRIES[key]["en"], ensure_ascii=False)},'
        f'"ja":{json.dumps(ENTRIES[key]["ja"], ensure_ascii=False)}}}'
        for key in missing
    )
    text = text[:start] + segment[:insert_at] + addition + segment[insert_at:] + text[stop:]
    path.write_text(text, encoding="utf-8")
    print(f"web/i18n.js: 新增 {len(missing)} 条")


if __name__ == "__main__":
    patch_json()
    patch_i18n_js()
