"""时隅统一应用目录：应用识别、显示名、分类、图标的单一数据来源。

此前显示名（tracker.FRIENDLY_NAMES）、分类（categories._PRESET_GROUPS）、
图标别名（web 前端）各存一套，容易漂移。本模块把它们合并为一处：

- 每个条目声明一个稳定 ``app_id``、默认显示名 ``display``、默认分类
  ``category``、图标类型 ``icon``（源自 web 图标的 letter/简图体系），
  以及一批进程别名 ``aliases``（可执行文件 stem，全小写、不带 .exe）。
- ``tracker.friendly_app``、``categories.resolve``、``app_identity`` 的
  内置映射都从这张表派生，保证三者永远一致。

改应用归属/显示名/分类只改这里一处。
"""
from __future__ import annotations

from dataclasses import dataclass

CATEGORY_KEYS = {"work", "communication", "learning", "entertainment", "other"}


@dataclass(frozen=True)
class AppEntry:
    app_id: str
    display: str
    category: str
    icon: str
    aliases: tuple[str, ...]
    extra_matchers: tuple[tuple[str, str, int], ...] = ()

    def __post_init__(self) -> None:
        if self.category not in CATEGORY_KEYS:
            raise ValueError(f"{self.app_id}: 未知分类 {self.category!r}")


# 目录表：aliases 为进程名 stem（小写，不含 .exe），会同时喂给
# friendly_app 的精确匹配与 categories 的别名匹配。
APP_CATALOG: tuple[AppEntry, ...] = (
    # ---- 浏览器与系统 ----
    AppEntry("chrome", "Google Chrome", "other", "browser", ("chrome",)),
    AppEntry("edge", "Microsoft Edge", "other", "browser", ("msedge", "edge")),
    AppEntry("firefox", "Firefox", "other", "browser", ("firefox",)),
    AppEntry("brave", "Brave", "other", "browser", ("brave",)),
    AppEntry("quark", "夸克", "other", "browser", ("quark",)),
    AppEntry("explorer", "文件资源管理器", "other", "folder", ("explorer",)),
    AppEntry("searchapp", "Windows 搜索", "other", "system", ("searchapp",)),
    AppEntry("applicationframehost", "系统应用", "other", "system", ("applicationframehost",)),
    AppEntry("installer", "安装程序", "other", "system", ("unins000", "uninstall", "setup")),
    # ---- 开发与工具 ----
    AppEntry("vscode", "Visual Studio Code", "work", "code", ("code",)),
    AppEntry("vscode-insiders", "VS Code Insiders", "work", "code", ("code - insiders",)),
    AppEntry("visual-studio", "Visual Studio", "work", "code", ("devenv",)),
    AppEntry("intellij", "IntelliJ IDEA", "work", "code", ("idea64",)),
    AppEntry("pycharm", "PyCharm", "work", "code", ("pycharm64",)),
    AppEntry("webstorm", "WebStorm", "work", "code", ("webstorm64",)),
    AppEntry("sublime", "Sublime Text", "work", "code", ("sublime_text",)),
    AppEntry("notepad", "记事本", "work", "document", ("notepad",)),
    AppEntry("notepadpp", "Notepad++", "work", "code", ("notepad++",)),
    AppEntry("windowsterminal", "Windows Terminal", "work", "terminal", ("windowsterminal", "wt")),
    AppEntry("powershell", "PowerShell", "work", "terminal", ("powershell", "pwsh")),
    AppEntry("cmd", "命令提示符", "work", "terminal", ("cmd",)),
    # ---- 办公 ----
    AppEntry("word", "Microsoft Word", "work", "document", ("winword",)),
    AppEntry("excel", "Microsoft Excel", "work", "spreadsheet", ("excel",)),
    AppEntry("powerpoint", "Microsoft PowerPoint", "work", "slides", ("powerpnt",)),
    AppEntry("outlook", "Microsoft Outlook", "communication", "mail", ("outlook",)),
    AppEntry("onenote", "OneNote", "learning", "notes", ("onenote",)),
    AppEntry("wps", "WPS Office", "work", "document", ("wps",)),
    AppEntry("wps-slides", "WPS 演示", "work", "slides", ("wpp",)),
    AppEntry("wps-sheet", "WPS 表格", "work", "spreadsheet", ("et",)),
    # ---- 设计 / 音视频 ----
    AppEntry("adobe-acrobat", "Adobe Acrobat", "learning", "document", ("acrobat",)),
    AppEntry("adobe.xd", "Adobe XD", "work", "design", ("xd",), extra_matchers=(("package_family", "adobe.xd_pc75e8sa7ep4e", 100),)),
    AppEntry("photoshop", "Photoshop", "work", "design", ("photoshop",)),
    AppEntry("illustrator", "Illustrator", "work", "design", ("illustrator",)),
    AppEntry("figma", "Figma", "work", "design", ("figma",)),
    AppEntry("vlc", "VLC", "entertainment", "video", ("vlc",)),
    AppEntry("potplayer", "PotPlayer", "entertainment", "video", ("potplayermini64",)),
    AppEntry("obs", "OBS Studio", "work", "video", ("obs64",)),
    # ---- 通讯 ----
    AppEntry("wechat", "微信", "communication", "chat", ("wechat", "weixin")),
    AppEntry("qq", "QQ", "communication", "chat", ("qq",)),
    AppEntry("telegram", "Telegram", "communication", "chat", ("telegram",)),
    AppEntry("discord", "Discord", "communication", "chat", ("discord",)),
    AppEntry("dingtalk", "钉钉", "communication", "chat", ("dingtalk",)),
    AppEntry("feishu", "飞书", "communication", "chat", ("feishu", "lark")),
    AppEntry("wxwork", "企业微信", "communication", "chat", ("wxwork",)),
    AppEntry("zoom", "Zoom", "communication", "meeting", ("zoom",)),
    AppEntry("teams", "Microsoft Teams", "communication", "meeting", ("teams",)),
    AppEntry("slack", "Slack", "communication", "chat", ("slack",)),
    # ---- 娱乐 / 媒体 ----
    AppEntry("steam", "Steam", "entertainment", "game", ("steam", "steamwebhelper")),
    AppEntry("spotify", "Spotify", "entertainment", "music", ("spotify",)),
    AppEntry("bilibili", "哔哩哔哩", "entertainment", "video", ("bilibili",)),
    AppEntry("cloudmusic", "网易云音乐", "entertainment", "music", ("cloudmusic",)),
    AppEntry("qqmusic", "QQ 音乐", "entertainment", "music", ("qqmusic",)),
    # ---- 知识 / 其它 ----
    AppEntry("obsidian", "Obsidian", "learning", "notes", ("obsidian",)),
    AppEntry("typora", "Typora", "work", "document", ("typora",)),
    AppEntry("zotero", "Zotero", "learning", "notes", ("zotero",)),
    AppEntry("thunder", "迅雷", "other", "download", ("thunder",)),
    AppEntry("baidunetdisk", "百度网盘", "other", "cloud", ("baidunetdisk",)),
    AppEntry("aliyundrive", "阿里云盘", "other", "cloud", ("aliyundrive",)),
    # ---- 系统小工具 ----
    AppEntry("calc", "计算器", "other", "system", ("calc",)),
    AppEntry("mspaint", "画图", "other", "image", ("mspaint",)),
    AppEntry("snippingtool", "截图工具", "other", "image", ("snippingtool",)),
    AppEntry("taskmgr", "任务管理器", "other", "system", ("taskmgr",)),
)


# 派生索引：alias（小写 stem）→ 条目。重复别名以先出现的条目为准。
_ALIAS_INDEX: dict[str, AppEntry] = {}
for _entry in APP_CATALOG:
    for _alias in _entry.aliases:
        _ALIAS_INDEX.setdefault(_alias.casefold(), _entry)


def lookup_alias(alias: str) -> AppEntry | None:
    """按进程 stem（小写，可含空格如 ``code - insiders``）查目录项。"""
    return _ALIAS_INDEX.get((alias or "").strip().casefold())


def display_for_alias(alias: str) -> str | None:
    entry = lookup_alias(alias)
    return entry.display if entry else None


def category_for_alias(alias: str) -> str | None:
    entry = lookup_alias(alias)
    return entry.category if entry else None


def app_id_for_alias(alias: str) -> str | None:
    entry = lookup_alias(alias)
    return entry.app_id if entry else None
