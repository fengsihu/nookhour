"""Local API access control: Host pinning and the per-session token.

These are regression tests for the DNS-rebinding and static-header hardening:
every request must carry a loopback Host, and every JSON API endpoint must also
present the per-session token (header, or ?token= on plain GET navigation).
"""
from __future__ import annotations

import http.client
import json
import socket
import sys
import tempfile
import time
import unittest
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import server as server_mod  # noqa: E402
from config import Config  # noqa: E402
from store import Store  # noqa: E402


def _free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


class _StubTracker:
    """Minimal tracker surface used by the dashboard endpoint."""

    def snapshot(self) -> dict:
        return {"status": "waiting", "app": "", "title": "", "start_ts": None, "elapsed": 0}

    def pause(self) -> None:
        pass

    def resume(self) -> None:
        pass

    def pause_for(self, seconds: int) -> None:
        pass

    def stop(self) -> None:
        pass

    def apply_settings(self) -> None:
        pass


class ServerAuthTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.data_dir = Path(self.tmp.name) / "data"
        self.data_dir.mkdir()
        self.store = Store(self.data_dir / "timetrace.db")
        self.config = Config(self.data_dir / "settings.json")
        self.port = _free_port()
        self.server = server_mod.DashboardHTTPServer(
            store=self.store,
            tracker=_StubTracker(),
            config=self.config,
            data_dir=self.data_dir,
            web_dir=ROOT / "web",
            port=self.port,
            demo=True,
        )
        self.server.start()
        self._wait_ready()
        self.token = self.server.token

    def tearDown(self) -> None:
        try:
            self.server.stop()
        except Exception:
            pass
        try:
            self.store.close()
        except Exception:
            pass
        self.tmp.cleanup()

    def _wait_ready(self) -> None:
        for _ in range(100):
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{self.port}/api/health", timeout=1):
                    return
            except Exception:
                time.sleep(0.05)
        self.fail("server did not start")

    def _request(
        self,
        method: str,
        path: str,
        *,
        token: str | None = None,
        host: str | None = None,
        body: bytes | None = None,
    ) -> tuple[int, bytes]:
        """Raw request with explicit control over the Host and auth headers."""
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=30)
        try:
            connection.putrequest(method, path, skip_host=True)
            connection.putheader("Host", host or f"127.0.0.1:{self.port}")
            if token is not None:
                connection.putheader("X-Timenook", token)
            if body is not None:
                connection.putheader("Content-Type", "application/json")
                connection.putheader("Content-Length", str(len(body)))
            connection.endheaders()
            if body is not None:
                connection.send(body)
            response = connection.getresponse()
            return response.status, response.read()
        finally:
            connection.close()

    # ------------------------------------------------------------- Host pinning
    def test_health_is_open_without_token(self) -> None:
        status, _ = self._request("GET", "/api/health")
        self.assertEqual(status, 200)

    def test_static_page_loads_without_token(self) -> None:
        status, body = self._request("GET", "/")
        self.assertEqual(status, 200)
        self.assertIn(b"<html", body.lower())

    def test_host_spoof_is_rejected_even_with_token(self) -> None:
        # The DNS-rebinding scenario: a hostile domain resolving to 127.0.0.1.
        status, _ = self._request("GET", "/api/dashboard", token=self.token, host="evil.example:8080")
        self.assertEqual(status, 403)
        status, _ = self._request("GET", "/api/health", host="evil.example:8080")
        self.assertEqual(status, 403)
        status, _ = self._request("GET", "/", host="evil.example:8080")
        self.assertEqual(status, 403)

    def test_missing_host_is_rejected(self) -> None:
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=30)
        try:
            connection.putrequest("GET", "/api/health", skip_host=True)
            connection.endheaders()
            status = connection.getresponse().status
        finally:
            connection.close()
        self.assertEqual(status, 403)

    # ------------------------------------------------------------------- token
    def test_dashboard_requires_token(self) -> None:
        status, _ = self._request("GET", "/api/dashboard")
        self.assertEqual(status, 403)

    def test_dashboard_accepts_token_header(self) -> None:
        status, body = self._request("GET", "/api/dashboard", token=self.token)
        self.assertEqual(status, 200)
        self.assertIn("summary", json.loads(body.decode("utf-8")))

    def test_dashboard_accepts_token_query_param(self) -> None:
        status, body = self._request("GET", f"/api/dashboard?token={self.token}")
        self.assertEqual(status, 200)
        self.assertIn("summary", json.loads(body.decode("utf-8")))

    def test_wrong_token_is_rejected(self) -> None:
        status, _ = self._request("GET", "/api/dashboard", token="not-the-token")
        self.assertEqual(status, 403)

    def test_legacy_static_token_is_rejected(self) -> None:
        status, _ = self._request("GET", "/api/dashboard", token="1")
        self.assertEqual(status, 403)

    def test_backup_json_requires_token(self) -> None:
        # The JSON backup contains every window title: it must never be
        # readable without the session token.
        status, _ = self._request("GET", "/api/backup.json")
        self.assertEqual(status, 403)
        status, body = self._request("GET", "/api/backup.json", token=self.token)
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body.decode("utf-8"))["app"], "nookhour")

    def test_post_requires_token(self) -> None:
        payload = json.dumps({"sample_seconds": 5}).encode("utf-8")
        status, _ = self._request("POST", "/api/settings", body=payload)
        self.assertEqual(status, 403)
        status, body = self._request("POST", "/api/settings", token=self.token, body=payload)
        self.assertEqual(status, 200)
        self.assertTrue(json.loads(body.decode("utf-8"))["ok"])

    def test_unknown_api_path_requires_token(self) -> None:
        status, _ = self._request("GET", "/api/does-not-exist")
        self.assertEqual(status, 403)
        status, _ = self._request("GET", "/api/does-not-exist", token=self.token)
        self.assertEqual(status, 404)

    # -------------------------------------------------------------- media paths
    def test_media_endpoints_are_host_pinned_but_token_free(self) -> None:
        # Loaded through <img>/CSS/audio elements that cannot send headers.
        status, _ = self._request("GET", "/api/background")
        self.assertEqual(status, 404)  # no custom background in this fixture
        status, _ = self._request("GET", "/api/background", host="evil.example:8080")
        self.assertEqual(status, 403)


if __name__ == "__main__":
    unittest.main()
