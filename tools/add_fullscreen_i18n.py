"""一次性脚本：为“全屏应用不判离开”设置项补三语文案。

同时更新三处：
  1. i18n_translations.json —— check_i18n / test_i18n 的数据源
  2. i18n_source.json        —— HTML 文案清单（保持同步）
  3. web/i18n.js             —— 运行时内嵌的 TRANSLATIONS 对象
"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LABEL = "全屏应用不判离开"
DETAIL = "看电影、演示或全屏游戏时，即使长时间不碰键鼠也继续计时；关闭后按上面的离开判定处理。"

ENTRIES = {
    LABEL: {
        "en": "Fullscreen apps don't count as away",
        "ja": "全画面アプリは離席扱いにしない",
    },
    DETAIL: {
        "en": "Keep counting while watching a movie, presenting, or playing a fullscreen game, even without keyboard or mouse input. Turn this off to use the away detection above.",
        "ja": "映画・プレゼン・全画面ゲームの間は、キーボードやマウスを長時間操作しなくても記録を続けます。オフにすると上の離席判定に従います。",
    },
}


def patch_translations_json() -> None:
    path = ROOT / "i18n_translations.json"
    text = path.read_text(encoding="utf-8")
    # 已经打过补丁就跳过（幂等）
    if f'"{LABEL}"' in text:
        print("i18n_translations.json: 已存在，跳过")
        return
    block = ""
    for key, value in ENTRIES.items():
        block += (
            f'  {json.dumps(key, ensure_ascii=False)}: {{\n'
            f'    "en": {json.dumps(value["en"], ensure_ascii=False)},\n'
            f'    "ja": {json.dumps(value["ja"], ensure_ascii=False)}\n'
            f"  }},\n"
        )
    marker = text.rstrip()
    assert marker.endswith("}"), "translations json 结构异常"
    body = marker[:-1].rstrip()
    if not body.endswith(","):
        body += ","
    path.write_text(body + "\n" + block + "}\n", encoding="utf-8")
    print("i18n_translations.json: 已补 2 条")


def patch_source_json() -> None:
    path = ROOT / "i18n_source.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    html_text = data.get("html_text", [])
    added = 0
    for key in ENTRIES:
        if key not in html_text:
            html_text.append(key)
            added += 1
    data["html_text"] = html_text
    path.write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"i18n_source.json: 新增 {added} 条")


def patch_i18n_js() -> None:
    path = ROOT / "web" / "i18n.js"
    text = path.read_text(encoding="utf-8")
    if f'"{LABEL}":' in text:
        print("web/i18n.js: 已存在，跳过")
        return
    tail = '"カスタム起動音を追加"}};'
    assert tail in text, "i18n.js 的 TRANSLATIONS 结尾未找到预期锚点"
    addition = "".join(
        f',{json.dumps(key, ensure_ascii=False)}:{{'
        f'"en":{json.dumps(value["en"], ensure_ascii=False)},'
        f'"ja":{json.dumps(value["ja"], ensure_ascii=False)}}}'
        for key, value in ENTRIES.items()
    )
    text = text.replace(tail, '"カスタム起動音を追加"' + addition + "};", 1)
    path.write_text(text, encoding="utf-8")
    print("web/i18n.js: 已补 2 条")


if __name__ == "__main__":
    patch_translations_json()
    patch_source_json()
    patch_i18n_js()
