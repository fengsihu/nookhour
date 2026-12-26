"""时隅 Nookhour — a private, local Windows screen-time tracker.

Run:  python app.py
Demo: python app.py --demo
"""
from __future__ import annotations

import argparse
import json
import logging
import logging.handlers
import os
import socket
import sys
import threading
import time
import urllib.parse
import urllib.request
import webbrowser
from pathlib import Path

from config import Config
from server import APP_VERSION, DashboardHTTPServer
from store import Store

BASE_DIR = Path(__file__).resolve().parent
WEB_DIR = BASE_DIR / "web"
APP_TITLE = "时隅 Nookhour"


def default_data_dir() -> Path:
    override = os.environ.get("TIMETRACE_DATA_DIR")
    if override:
        return Path(override).expanduser().resolve()
    # Portable layout: keep the database, settings and logs beside the app.
    # This makes the whole program self-contained in its own folder.
    return BASE_DIR / "data"


def setup_logging(data_dir: Path) -> logging.Logger:
    data_dir.mkdir(parents=True, exist_ok=True)
    logger = logging.getLogger("timetrace")
    logger.setLevel(logging.INFO)
    if logger.handlers:
        return logger
    handler = logging.handlers.RotatingFileHandler(
        data_dir / "timetrace.log", maxBytes=1_000_000, backupCount=2, encoding="utf-8"
    )
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s"))
    logger.addHandler(handler)
    if sys.stderr is not None:
        try:
            stream = logging.StreamHandler()
            stream.setFormatter(logging.Formatter("%(levelname)s %(message)s"))
            logger.addHandler(stream)
        except Exception:
            pass
    return logger


def read_port_file(path: Path) -> dict | None:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def healthy(url: str) -> bool:
    try:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(url.rstrip("/") + "/api/health", timeout=0.8) as response:
            if response.status != 200:
                return False
            data = json.loads(response.read().decode("utf-8"))
            return data.get("app") in {"timetrace", "timenook", "nookhour"}
    except Exception:
        return False


def write_port_file(path: Path, data: dict) -> None:
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, path)


def open_dashboard(url: str, no_browser: bool, token: str | None = None) -> None:
    if no_browser:
        return
    if token:
        url = url + ("&" if "?" in url else "?") + "token=" + urllib.parse.quote(token)
    try:
        webbrowser.open(url, new=2)
    except Exception:
        pass


def find_port(preferred: int) -> int:
    if preferred <= 0:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.bind(("127.0.0.1", 0))
            return int(sock.getsockname()[1])
    for candidate in range(preferred, preferred + 20):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            try:
                sock.bind(("127.0.0.1", candidate))
                return candidate
            except OSError:
                continue
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=APP_TITLE)
    parser.add_argument("--demo", action="store_true", help="use generated demo data")
    parser.add_argument("--reset-demo", action="store_true", help="rebuild demo data")
    parser.add_argument("--no-browser", action="store_true", help="do not open the dashboard")
    parser.add_argument("--port", type=int, default=None, help="local dashboard port")
    parser.add_argument("--data-dir", type=str, default=None, help="override data folder")
    args = parser.parse_args(argv)

    if os.name != "nt":
        print("时隅目前仅支持 Windows。", file=sys.stderr)
        return 2

    if args.demo:
        data_dir = (
            Path(args.data_dir).expanduser().resolve()
            if args.data_dir
            else BASE_DIR / "demo_data"
        )
        if args.reset_demo:
            for name in ("timetrace.db", "timetrace.db-wal", "timetrace.db-shm"):
                try:
                    (data_dir / name).unlink(missing_ok=True)
                except OSError:
                    pass
    else:
        data_dir = (
            Path(args.data_dir).expanduser().resolve() if args.data_dir else default_data_dir()
        )
    data_dir.mkdir(parents=True, exist_ok=True)
    logger = setup_logging(data_dir)
    port_file = data_dir / "server.json"

    # A second launch is a request to reveal the already-running dashboard.
    previous = read_port_file(port_file)
    if previous and not args.reset_demo:
        old_url = str(previous.get("url", ""))
        if old_url and healthy(old_url):
            open_dashboard(old_url, args.no_browser, str(previous.get("token") or "1"))
            print(f"时隅已在运行：{old_url}")
            return 0

    store = Store(data_dir / "timetrace.db")
    config = Config(data_dir / "settings.json")
    if args.demo:
        from demo import DemoTracker, seed_demo

        seed_demo(store)
        tracker = DemoTracker()
    else:
        from tracker import Tracker

        tracker = Tracker(store, config)

    stop_event = threading.Event()
    server_holder: dict[str, DashboardHTTPServer] = {}
    cleaned = threading.Event()

    def cleanup() -> None:
        if cleaned.is_set():
            return
        cleaned.set()
        try:
            if "server" in server_holder:
                server_holder["server"].stop()
        except Exception:
            pass
        try:
            tracker.stop()
        except Exception:
            logger.exception("stopping tracker")
        try:
            data = read_port_file(port_file) or {}
            if int(data.get("pid", -1)) == os.getpid():
                port_file.unlink(missing_ok=True)
        except Exception:
            pass
        store.close()
        stop_event.set()

    def request_quit() -> None:
        time.sleep(0.25)
        logger.info("quit requested from dashboard")
        cleanup()

    preferred = args.port
    if preferred is None:
        try:
            preferred = int(os.environ.get("TIMETRACE_PORT", "8765"))
        except ValueError:
            preferred = 8765
    port = find_port(preferred)
    try:
        server = DashboardHTTPServer(
            store=store,
            tracker=tracker,
            config=config,
            data_dir=data_dir,
            web_dir=WEB_DIR,
            port=port,
            on_quit=request_quit,
            demo=args.demo,
        )
    except OSError:
        logger.exception("could not start dashboard server")
        store.close()
        return 1
    server_holder["server"] = server
    url = server.url

    if not args.demo and not config.privacy_onboarded:
        tracker.pause()
    tracker.start()
    server.start()
    write_port_file(
        port_file,
        {
            "pid": os.getpid(),
            "port": server.port,
            "url": url,
            "version": APP_VERSION,
            "token": server.token,
        },
    )
    try:
        store.prune(config.retention_days)
    except Exception:
        logger.exception("initial retention prune failed")
    if not args.demo:
        store.meta_set("last_started", str(int(time.time())))

    logger.info("Nookhour %s listening on %s (data: %s)", APP_VERSION, url, data_dir)
    if not args.no_browser:
        threading.Timer(0.7, lambda: open_dashboard(url, False, server.token)).start()
    else:
        print(f"面板地址：{url}?token={server.token}")

    def maintenance() -> None:
        while not stop_event.wait(6 * 3600):
            try:
                store.prune(config.retention_days)
                logger.info("retention prune finished")
            except Exception:
                logger.exception("retention prune failed")

    threading.Thread(target=maintenance, name="maintenance", daemon=True).start()

    try:
        while not stop_event.wait(0.8):
            pass
    except KeyboardInterrupt:
        logger.info("interrupted")
        cleanup()
    finally:
        cleanup()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
