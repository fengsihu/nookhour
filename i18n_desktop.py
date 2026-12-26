"""桌面壳（托盘/通知/窗口标题）文案的单一来源。

desktop.py 原来的三语三元组 ``_t(zh, en, ja)`` 改为委托本模块：静态文案
从 ``i18n_desktop.json`` 按中文原文查表，动态插值在调用处用 ``.replace``。
这样桌面文案与前端 i18n.js 一样有了统一的 JSON 源，改译文只改一处。
"""
from __future__ import annotations

import json
from pathlib import Path

_TABLE_PATH = Path(__file__).resolve().parent / "i18n_desktop.json"

with _TABLE_PATH.open(encoding="utf-8") as _fh:
    _table = json.load(_fh)


def translate(zh: str, en: str, ja: str, language: str) -> str:
    """按 language 返回译文；zh 原文能命中 JSON 表时优先用表值。

    zh 语言直接返回键本身（表里不存 zh），en/ja 优先取表值，缺项时回退到
    内联三元组，保证旧代码的调用永远可用。
    """
    if language == "zh":
        return zh
    entry = _table.get(zh)
    if entry is not None:
        return entry.get(language) or entry.get("en") or zh
    if language == "ja":
        return ja
    if language == "en":
        return en
    return zh


def keys() -> list[str]:
    """返回表中所有中文键（供测试校验覆盖完整性）。"""
    return [key for key in _table if key != "_comment"]
