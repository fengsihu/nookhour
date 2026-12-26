"""修复上一轮 i18n 补丁留下的坏 JSON，并补全 web/i18n.js 的两个翻译项。幂等。"""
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


def fix_translations_json() -> None:
    p = ROOT / "i18n_translations.json"
    t = p.read_text(encoding="utf-8").rstrip()
    # 去掉最后对象闭合前的多余逗号（上一轮补丁遗留）
    if t.endswith("}"):
        core = t[:-1].rstrip()
        if core.endswith(","):
            core = core[:-1].rstrip()
        t = core + "\n}\n"
    data = json.loads(t)  # 校验
    p.write_text(t, encoding="utf-8")  # 写回
    missing = [k for k in ENTRIES if k not in data]
    print(f"i18n_translations.json: 有效，共 {len(data)} 键；缺失 {missing}")


def fix_i18n_js() -> None:
    p = ROOT / "web" / "i18n.js"
    t = p.read_text(encoding="utf-8")
    if f'"{LABEL}":' in t:
        print("web/i18n.js: 已包含，跳过")
        return
    a = t.index("const TRANSLATIONS")
    b = t.index("const STORAGE_KEY")
    seg = t[a:b]
    assert seg.rstrip().endswith("};"), "TRANSLATIONS 结尾异常"
    insert = seg.rfind("};")
    addition = "".join(
        f',{json.dumps(k, ensure_ascii=False)}:{{'
        f'"en":{json.dumps(v["en"], ensure_ascii=False)},'
        f'"ja":{json.dumps(v["ja"], ensure_ascii=False)}}}'
        for k, v in ENTRIES.items()
    )
    t = t[:a] + seg[:insert] + addition + seg[insert:] + t[b:]
    p.write_text(t, encoding="utf-8")
    print("web/i18n.js: 已补 2 条")


if __name__ == "__main__":
    fix_translations_json()
    fix_i18n_js()
