"""Application categories shared by analytics, API and the dashboard."""
from __future__ import annotations

import re
from collections.abc import Iterable
from typing import Any

CATEGORIES: list[dict[str, str]] = [
    {"key": "work", "label": "工作", "color": "#4F7666"},
    {"key": "communication", "label": "沟通", "color": "#6C8EBF"},
    {"key": "learning", "label": "学习", "color": "#C4A24F"},
    {"key": "entertainment", "label": "娱乐", "color": "#C77972"},
    {"key": "other", "label": "其他", "color": "#7B858A"},
]
CATEGORY_BY_KEY = {item["key"]: item for item in CATEGORIES}
CATEGORY_KEYS = set(CATEGORY_BY_KEY)

# Built-in presets for common Windows software and their executable aliases.
# A user override in settings.json always wins over these defaults.
_PRESET_GROUPS: dict[str, tuple[str, ...]] = {
    "work": (
        # Microsoft Office and document editors
        "Microsoft Word", "Word", "WINWORD", "WINWORD.EXE",
        "Microsoft Excel", "Excel", "EXCEL.EXE",
        "Microsoft PowerPoint", "PowerPoint", "POWERPNT.EXE",
        "Microsoft OneNote", "OneNote", "ONENOTE.EXE",
        "Microsoft Visio", "Visio", "Microsoft Project", "Project",
        "WordPad", "写字板", "记事本", "Notepad", "Notepad++",
        "WPS Office", "WPS", "WPS 文字", "WPS文字", "WPS 表格", "WPS表格",
        "WPS 演示", "WPS演示", "WPS PDF",
        "LibreOffice", "LibreOffice Writer", "LibreOffice Calc", "LibreOffice Impress",
        "Typora", "MarkText", "Markdown",
        # Development and engineering
        "Visual Studio Code", "VS Code", "VSCode", "Code", "Code.exe",
        "Visual Studio", "devenv.exe", "IntelliJ IDEA", "IntelliJ", "PyCharm",
        "WebStorm", "PhpStorm", "CLion", "GoLand", "Rider", "Android Studio",
        "Xcode", "Sublime Text", "Vim", "Neovim", "Emacs",
        "Windows Terminal", "PowerShell", "pwsh", "Command Prompt", "cmd",
        "Git Bash", "WSL", "Ubuntu", "Docker Desktop", "Docker",
        "Postman", "Insomnia", "DBeaver", "MySQL Workbench", "Navicat",
        "GitHub Desktop", "GitKraken", "SourceTree", "Git",
        "Cursor", "ChatGPT", "Claude", "DeepSeek", "Deepseek harness",
        "GitHub Copilot", "Copilot", "Ollama", "LM Studio",
        "MATLAB", "RStudio", "Anaconda", "Jupyter", "Jupyter Notebook",
        "Spyder", "Eclipse", "NetBeans", "Arduino IDE", "Unity", "Unreal Engine", "Godot",
        # Design, image, video and audio production
        "Figma", "Adobe Photoshop", "Photoshop", "Adobe Illustrator", "Illustrator",
        "Adobe InDesign", "InDesign", "Adobe XD", "Adobe Premiere Pro", "Premiere Pro",
        "Adobe After Effects", "After Effects", "Adobe Lightroom", "Lightroom",
        "Adobe Audition", "Audition", "Audacity", "DaVinci Resolve", "Blender",
        "AutoCAD", "SolidWorks", "SketchUp", "CLIP STUDIO PAINT", "CLIP STUDIO",
        "Paintman", "RETAS STUDIO",
        "Paint.NET", "GIMP", "Canva", "剪映", "CapCut", "OBS Studio", "Bandicam",
        "Snipaste", "Xmind", "MindMaster", "亿图图示",
        # Productivity / project management
        "Notion", "Evernote", "印象笔记", "Todoist", "TickTick", "滴答清单",
        "Microsoft To Do", "To Do", "Trello", "Asana", "Monday.com",
        "向日葵", "ToDesk", "TeamViewer", "AnyDesk",
    ),
    "communication": (
        "微信", "WeChat", "Weixin", "WeChat.exe", "Weixin.exe",
        "QQ", "TIM", "腾讯QQ", "QQ.exe", "QQ邮箱",
        "钉钉", "DingTalk", "DingTalk.exe",
        "飞书", "Feishu", "Lark", "Feishu.exe", "Lark.exe",
        "企业微信", "WeCom", "WeCom.exe", "WeChat Work",
        "Microsoft Teams", "Teams", "Teams.exe", "ms-teams",
        "Slack", "Discord", "Telegram", "WhatsApp", "Skype",
        "Zoom", "Zoom Workplace", "腾讯会议", "Tencent Meeting", "VooV Meeting",
        "Webex", "飞书会议", "钉钉会议",
        "Outlook", "Microsoft Outlook", "OUTLOOK.EXE", "Foxmail", "Thunderbird",
        "网易邮箱大师", "Mail", "邮件",
        "阿里旺旺", "旺旺", "企业QQ",
    ),
    "learning": (
        "Anki", "Obsidian", "Logseq", "Joplin", "Roam Research",
        "Zotero", "Mendeley", "EndNote", "Calibre", "Kindle",
        "Adobe Acrobat Reader", "Adobe Acrobat", "Acrobat Reader", "Acrobat",
        "Foxit Reader", "Foxit PDF Reader", "SumatraPDF", "PDF Reader", "PDF",
        "Duolingo", "Coursera", "Udemy", "Khan Academy", "edX",
        "学习强国", "中国大学MOOC", "MOOC", "网易公开课", "腾讯课堂",
        "微信读书", "得到", "知乎", "Notability", "GoodNotes", "作业",
    ),
    "entertainment": (
        "网易云音乐", "NetEase Cloud Music", "CloudMusic", "QQ音乐", "QQ Music",
        "酷狗音乐", "KuGou", "酷我音乐", "Kuwo", "Spotify", "Apple Music", "iTunes",
        "VLC", "VLC media player", "PotPlayer", "MPC-HC", "暴风影音", "KMPlayer",
        "哔哩哔哩", "Bilibili", "B站", "爱奇艺", "iQIYI", "优酷", "Youku",
        "腾讯视频", "Tencent Video", "抖音", "Douyin", "TikTok", "快手", "Kuaishou",
        "小红书", "Xiaohongshu", "YouTube", "Netflix", "Disney+", "微博", "Weibo",
        "Steam", "Steam.exe", "Epic Games Launcher", "Epic Games", "EpicGamesLauncher",
        "WeGame", "Battle.net", "Ubisoft Connect", "EA app", "Origin",
        "Genshin Impact", "原神", "崩坏：星穹铁道", "Honkai: Star Rail",
        "League of Legends", "英雄联盟", "LeagueClient", "VALORANT", "无畏契约",
        "Counter-Strike 2", "CS2", "DOTA 2", "DOTA2", "PUBG", "绝地求生",
        "Minecraft", "我的世界", "Roblox", "Fortnite", "Among Us",
    ),
    "other": (
        "Microsoft Edge", "Edge", "msedge.exe", "Google Chrome", "Chrome", "chrome.exe",
        "Mozilla Firefox", "Firefox", "firefox.exe", "Brave", "Opera", "Vivaldi", "Arc",
        "Safari", "360浏览器", "360安全浏览器", "QQ浏览器", "搜狗浏览器", "夸克浏览器",
        "文件资源管理器", "File Explorer", "Explorer", "explorer.exe", "Windows Explorer",
        "设置", "Settings", "Windows Settings", "任务管理器", "Task Manager",
        "控制面板", "Control Panel", "Windows Security", "Windows 安全中心",
        "计算器", "Calculator", "截图工具", "Snipping Tool", "画图", "Paint",
        "Everything", "PowerToys", "安装程序",
    ),
}

# Flatten groups into a public alias map. Keeping the canonical dict means older
# callers and tests can still inspect the built-in defaults.
DEFAULT_APP_CATEGORIES: dict[str, str] = {
    alias: category
    for category, aliases in _PRESET_GROUPS.items()
    for alias in aliases
}

# 统一目录：app_catalog 里声明的应用同样参与分类，且贯穿显示名/识别/分类，
# 避免三处漂移。目录表条目与 _PRESET_GROUPS 冲突时以目录表为准。
# 同时注入别名 stem 与显示名，使 resolve("msedge") 与 resolve("Microsoft Edge")
# 都命中同一分类。
try:
    import app_catalog as _catalog  # noqa: E402

    for _entry in _catalog.APP_CATALOG:
        for _alias in _entry.aliases:
            DEFAULT_APP_CATEGORIES[_alias] = _entry.category
        DEFAULT_APP_CATEGORIES[_entry.display] = _entry.category
except ImportError:  # pragma: no cover - 极早期环境兜底
    pass


def _normalize(value: str) -> str:
    text = str(value or "").strip().casefold()
    if text.endswith(".exe"):
        text = text[:-4]
    return re.sub(r"\s+", " ", text).strip()


_PRESET_LOOKUP = {_normalize(alias): category for alias, category in DEFAULT_APP_CATEGORIES.items()}
# Long aliases may carry version/year suffixes, e.g. "Adobe Photoshop 2024".
_SUBSTRING_PRESETS = sorted(
    ((alias, category) for alias, category in _PRESET_LOOKUP.items() if len(alias) >= 6),
    key=lambda item: len(item[0]),
    reverse=True,
)


def resolve(app: str, overrides: dict[str, str] | None = None) -> str:
    if overrides:
        # Exact override first, then a normalized override for case/executable variants.
        if app in overrides and overrides[app] in CATEGORY_KEYS:
            return overrides[app]
        normalized = _normalize(app)
        for name, category in overrides.items():
            if category in CATEGORY_KEYS and _normalize(name) == normalized:
                return category
    else:
        normalized = _normalize(app)

    if app in DEFAULT_APP_CATEGORIES and DEFAULT_APP_CATEGORIES[app] in CATEGORY_KEYS:
        return DEFAULT_APP_CATEGORIES[app]
    if normalized in _PRESET_LOOKUP:
        return _PRESET_LOOKUP[normalized]
    for alias, category in _SUBSTRING_PRESETS:
        if alias in normalized:
            return category
    return "other"


def summarize(apps: Iterable[dict[str, Any]], active_seconds: float) -> dict[str, Any]:
    totals = dict.fromkeys(CATEGORY_KEYS, 0.0)
    for app in apps:
        key = app.get("category") if app.get("category") in CATEGORY_KEYS else "other"
        totals[key] += max(0.0, float(app.get("seconds") or 0))
    total = max(0.0, float(active_seconds))
    rows = []
    for item in CATEGORIES:
        seconds = totals[item["key"]]
        rows.append(
            {
                **item,
                "seconds": round(seconds, 2),
                "percent": round((seconds / total * 100) if total else 0, 1),
            }
        )
    focused = totals["work"] + totals["learning"]
    ratio = round((focused / total * 100) if total else 0, 1)
    return {
        "categories": rows,
        "focus": {
            "productive_seconds": round(focused, 2),
            "ratio": ratio,
            "score": round(ratio),
        },
    }
