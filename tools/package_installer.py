"""构建时隅安装包：同步 payload -> 编译 Inno Setup -> 输出 SHA256。

用法：
    python tools/package_installer.py            # 完整流程（含前端构建）
    python tools/package_installer.py --no-build # 跳过前端构建

注意：installer_build/payload/runtime 是打包用的 Python 运行时，脚本不会改动它，
也不会删除 payload 里未知的文件（例如 使用说明.txt）。
"""
from __future__ import annotations

import hashlib
import os
import shutil
import subprocess
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "installer_build"
PAYLOAD = BUILD / "payload"
OUTPUT_DIR = ROOT / "安装包"
ISS = ROOT / "installer" / "Nookhour.iss"
def _find_iscc() -> Path:
    """Inno Setup 编译器的位置：环境变量 ISCC > 常见安装目录 > PATH。"""
    override = os.environ.get("ISCC")
    if override and Path(override).exists():
        return Path(override)
    candidates = [
        Path(os.environ.get("LOCALAPPDATA", "")) / "Programs" / "Inno Setup 6" / "ISCC.exe",
        Path(r"C:\Program Files (x86)\Inno Setup 6\ISCC.exe"),
        Path(r"C:\Program Files\Inno Setup 6\ISCC.exe"),
    ]
    for candidate in candidates:
        if candidate.exists():
            return candidate
    found = shutil.which("ISCC") or shutil.which("iscc")
    if found:
        return Path(found)
    return candidates[1]


ISCC = _find_iscc()
VERSION = "1.6.0"

WEB_RUNTIME = [
    "app.js",
    "styles.css",
    "i18n.js",
    "index.html",
    "favicon.svg",
    "manifest.webmanifest",
    "boot.wav",
    "boot-hg.wav",
]
DOCS = [
    "LICENSE",
    "PRIVACY.md",
    "README.md",
    "COMPATIBILITY.md",
    "THIRD_PARTY_NOTICES.md",
    "RELEASING.md",
]


def log(message: str) -> None:
    print(message, flush=True)


def build_web() -> None:
    log("[1/4] 构建前端 …")
    result = subprocess.run(
        ["node", "build.mjs"], cwd=ROOT / "web", capture_output=False, check=False
    )
    if result.returncode != 0:
        raise SystemExit("前端构建失败")
    for name in ("app.js", "styles.css"):
        size = (ROOT / "web" / name).stat().st_size
        log(f"      web/{name}  {size / 1024:.1f} KB")


def copy_if_changed(src: Path, dest: Path) -> bool:
    if (
        dest.exists()
        and dest.stat().st_size == src.stat().st_size
        and src.read_bytes() == dest.read_bytes()
    ):
        return False
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, dest)
    return True


def sync_payload() -> list[str]:
    log("[2/4] 同步 payload …")
    changed: list[str] = []
    sources: list[Path] = []
    sources.extend(sorted(p for p in ROOT.glob("*.py") if p.is_file()))
    sources.extend(sorted(ROOT.glob("i18n_*.json")))
    for name in DOCS + ["requirements.txt", "timetrace.ico", "icon.png"]:
        path = ROOT / name
        if path.exists():
            sources.append(path)
    for path in sources:
        if copy_if_changed(path, PAYLOAD / path.name):
            changed.append(path.name)
    for name in WEB_RUNTIME:
        src = ROOT / "web" / name
        if not src.exists():
            raise SystemExit(f"缺少前端产物 web/{name}")
        if copy_if_changed(src, PAYLOAD / "web" / name):
            changed.append(f"web/{name}")
    for folder in ("native", "licenses"):
        for src in sorted((ROOT / folder).rglob("*")):
            if not src.is_file() or "__pycache__" in src.parts:
                continue
            dest = PAYLOAD / folder / src.relative_to(ROOT / folder)
            if copy_if_changed(src, dest):
                changed.append(f"{folder}/{src.relative_to(ROOT / folder)}")
    # 清掉已经不存在于源码的旧 .py，避免安装包带上废弃模块
    for stale in sorted(PAYLOAD.glob("*.py")):
        if not (ROOT / stale.name).exists():
            stale.unlink()
            changed.append(f"-{stale.name}")
    # 运行过 payload 里的代码会留下 __pycache__（含 runtime 里的），别打进安装包
    removed = 0
    for cache in sorted(PAYLOAD.rglob("__pycache__")):
        shutil.rmtree(cache, ignore_errors=True)
        removed += 1
    if removed:
        changed.append(f"-__pycache__×{removed}")
    log(f"      更新 {len(changed)} 个文件")
    for name in changed[:40]:
        log(f"        {name}")
    return changed


def compile_installer() -> Path:
    log("[3/4] 编译安装包 …")
    if not ISCC.exists():
        raise SystemExit(f"找不到 Inno Setup 编译器：{ISCC}")
    result = subprocess.run([str(ISCC), str(ISS)], check=False)
    if result.returncode != 0:
        raise SystemExit("Inno Setup 编译失败")
    setup = OUTPUT_DIR / f"Nookhour-Setup-{VERSION}.exe"
    if not setup.exists():
        raise SystemExit(f"编译结束但没有产物：{setup}")
    return setup


def sha256_of(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest().upper()


CHANGES_NEW = [
    "英文名由 Timenook 改为 Nookhour，中文名「时隅」不变",
    "窗口标题、托盘提示、通知、导出文件名、安装包名同步更新",
    "兼容保留：X-Timenook 请求头、timenook.* 偏好键、TimeTrace 自启值、timetrace.db 均不改名",
    "安装目录默认改为 %LOCALAPPDATA%\\Programs\\Nookhour；已安装用户继续用原目录，数据原地保留",
    "应用记录使用稳定 app_id：同一个软件换过显示名也只算一条，改名只改显示、不动历史",
    "应用时长表支持按 app_id 合并与批量删除，默认折叠前 8 个可展开",
    "新增 15 天 / 1 个月 / 3 个月 / 6 个月 四档趋势范围切换，选择会记住",
    "修复面板并发启动时请求被拒绝导致「趋势数据读取失败」，失败后可点击重试",
]


def write_notes(setup: Path, digest: str) -> None:
    log("[4/4] 写入安装包说明 …")
    size_mb = setup.stat().st_size / (1024 * 1024)
    lines = [
        f"时隅 Nookhour 安装包 {VERSION}",
        "=" * 28,
        "",
        f"安装包：{setup}",
        f"大小：{size_mb:.2f} MB",
        f"SHA256：{digest}",
        f"构建日期：{date.today().isoformat()}",
        "",
        f"本次更新（{VERSION}）：",
    ]
    lines += [f"- {item}" for item in CHANGES_NEW]
    lines += [
        "",
        "安装包包含：",
        "- 应用分类、专注占比、分类环图与可切换范围的趋势图",
        "- 自定义应用颜色、图标样式和自定义图标",
        "- 数据库 v4 稳定 app_id、日级汇总与历史自动迁移",
        "- 单实例互斥、WebView2 检测、启动动画/音效开关",
        "- 隐私说明、许可证、第三方许可说明和兼容性文档",
        "",
        "安装后占用：约 49.5 MB（已精简运行库）",
        "安装位置：%LOCALAPPDATA%\\Programs\\Nookhour",
        "数据位置：%LOCALAPPDATA%\\Programs\\Nookhour\\data",
        "自动备份：...\\data\\backups（保留最近 7 份）",
        "",
        "同版本运行安装包会提示并直接启动时隅；检测到旧版本会覆盖升级并保留数据；检测到更高版本会阻止降级。",
        "从 1.5.1 升级时会自动把数据库升级到 v4（新增 app_id 并回填），行为与历史都会保留。",
        "旧版「时迹」升级时会沿用原来的应用目录和数据，记录不会丢。",
        "卸载时会询问是否保留使用记录、设置、分类规则和自定义背景。",
        "",
        "注意：",
        "1. 安装包未做受信任代码签名，首次运行可能出现 SmartScreen，选择“更多信息”→“仍要运行”。",
        "2. 需要 Microsoft Edge WebView2（Windows 11 和多数新版 Windows 10 自带）。",
        "3. 安装包不包含你的使用记录、背景或设置，朋友得到的是全新数据。",
        "4. 仅支持 Windows 10/11 x64；ARM64 未提供原生安装包。",
        "5. 数据库/日志内部文件名仍为 timetrace.*，仅用于兼容旧数据。",
        "",
    ]
    (OUTPUT_DIR / "安装包说明.txt").write_text("\n".join(lines), encoding="utf-8")


def main() -> None:
    if "--no-build" not in sys.argv:
        build_web()
    else:
        log("[1/4] 跳过前端构建")
    sync_payload()
    setup = compile_installer()
    digest = sha256_of(setup)
    write_notes(setup, digest)
    size_mb = setup.stat().st_size / (1024 * 1024)
    log("")
    log(f"完成：{setup}")
    log(f"大小：{size_mb:.2f} MB")
    log(f"SHA256：{digest}")


if __name__ == "__main__":
    main()
