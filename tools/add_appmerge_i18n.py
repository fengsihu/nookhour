"""为「应用时长与合并」页面补三语文案（只补缺失项，幂等）。"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

ENTRIES = {
    "应用时长": {"en": "App usage", "ja": "アプリ使用時間"},
    "应用时长与合并": {"en": "App usage and merging", "ja": "アプリ使用時間と統合"},
    "同一个软件如果因为改过识别方式被记成多个名字，可以在下面选中它们合并成一条；合并会改写历史记录，操作前自动备份数据库。": {
        "en": "If the same app was recorded under several names after you changed how it is recognized, select them below and merge them into one. Merging rewrites history; the database is backed up first.",
        "ja": "認識方法を変えたことで同じアプリが複数の名前で記録されている場合、下で選んで1つに統合できます。統合は履歴を書き換えます（実行前にデータベースを自動バックアップ）。",
    },
    "刷新": {"en": "Refresh", "ja": "更新"},
    "合并所选": {"en": "Merge selected", "ja": "選択を統合"},
    "合并到": {"en": "Merge into", "ja": "統合先"},
    "或输入新名称": {"en": "or type a new name", "ja": "または新しい名前を入力"},
    "先勾选要合并的应用": {"en": "Select the apps to merge first", "ja": "まず統合するアプリを選択してください"},
    "总时长": {"en": "Total", "ja": "合計"},
    "今年": {"en": "This year", "ja": "今年"},
    "本月": {"en": "This month", "ja": "今月"},
    "本周": {"en": "This week", "ja": "今週"},
    "片段": {"en": "Segments", "ja": "セグメント"},
    "最近进程": {"en": "Latest process", "ja": "最近のプロセス"},
    "正在统计应用时长…": {"en": "Counting app usage…", "ja": "アプリ使用時間を集計中…"},
    "应用": {"en": "App", "ja": "アプリ"},
}


def patch_json() -> None:
    path = ROOT / "i18n_translations.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    added = [key for key in ENTRIES if key not in data]
    for key in added:
        data[key] = ENTRIES[key]
    if added:
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"i18n_translations.json: 新增 {len(added)} 条，共 {len(data)} 键")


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
