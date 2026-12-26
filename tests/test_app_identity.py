from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app_identity import AppIdentity  # noqa: E402


class FakeStore:
    def __init__(self, mappings=None):
        self.mappings = mappings or []

    def identity_mappings(self):
        return list(self.mappings)


class AppIdentityReplayTests(unittest.TestCase):
    def test_recorded_evidence_snapshots(self) -> None:
        fixtures = json.loads(
            (Path(__file__).parent / "fixtures" / "app_identity.json").read_text(
                encoding="utf-8"
            )
        )
        for fixture in fixtures:
            with self.subTest(fixture["name"]):
                resolver = AppIdentity(FakeStore(fixture.get("mappings")))
                result = resolver.resolve_evidence(fixture["evidence"])
                for key, value in fixture["expected"].items():
                    self.assertEqual(getattr(result, key), value)


if __name__ == "__main__":
    unittest.main()
