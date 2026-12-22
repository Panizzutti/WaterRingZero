"""Run from the project root with python -m unittest rl.long.test_continuation."""

import argparse
import json
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from rl.long import train


class ContinuationTest(unittest.TestCase):
    def setUp(self):
        local = train.ROOT / ".local"
        local.mkdir(exist_ok=True)
        tmp = tempfile.TemporaryDirectory(dir=local)
        self.addCleanup(tmp.cleanup)
        self.source = Path(tmp.name) / "previous"
        self.run = Path(tmp.name) / "live"
        self.source.mkdir()
        self.status = {
            "phase": "finished",
            "finished": True,
            "episodes": 92_160,
            "settings": {"batch": 128},
            "best": {"episodes": 67_584, "file": "best-67584.bin"},
        }
        train.dump(self.source / "status.json", self.status)
        self.checkpoint = self.source / self.status["best"]["file"]
        shutil.copyfile(train.ROOT / "docs/ppo.bin", self.checkpoint)
        self.args = argparse.Namespace(
            run=self.run, continue_from=self.source, smoke=True, workers=1, stop_after=8
        )

    def read(self, file="status.json"):
        return json.loads((self.run / file).read_text())

    def test_source_and_budget(self):
        settings = {"cap": 1_000_000, "final": 1000}
        self.assertEqual(train.continuation(self.source, settings), self.checkpoint)
        self.assertEqual(settings["initialEpisode"], 67_584)
        self.assertEqual(settings["seedOffset"], 92_160)
        self.assertEqual(settings["cap"], 907_840)
        self.assertEqual(settings["evaluationOffset"], 1_000)
        for override in ({"episodes": 1_000_000}, {"finished": False}, {"settings": {"batch": 8}}):
            train.dump(self.source / "status.json", {**self.status, **override})
            with self.assertRaises(ValueError):
                train.continuation(self.source, settings)
        self.args.run = self.source
        with self.assertRaisesRegex(ValueError, "separate run"):
            train.main(self.args)

    def test_invalid_weights(self):
        self.checkpoint.write_bytes(b"bad")
        with self.assertRaisesRegex(ValueError, "size"):
            train.initial_actor(self.checkpoint)
        self.checkpoint.write_bytes(b"\x00\x00\xc0\x7f" * 106_245)
        with self.assertRaisesRegex(ValueError, "Invalid PPO"):
            train.initial_actor(self.checkpoint)

    def test_real_update_pause_and_resume(self):
        original = self.checkpoint.read_bytes()
        starts = []
        collect = train.Pool.collect

        def record(pool, split, start, *args):
            starts.append((split, start))
            return collect(pool, split, start, *args)

        with patch.object(train.Pool, "collect", record):
            train.main(self.args)
            status = self.read()
            self.assertEqual(status["phase"], "paused")
            self.assertEqual(status["episodes"], 8)
            self.assertEqual(status["history"][0], dict(status["baseline"], episodes=0))
            self.assertEqual((self.run / "best-0.bin").read_bytes(), original)
            self.assertNotEqual((self.run / "current.bin").read_bytes(), original)
            self.assertEqual(starts, [("valid", 1000), ("smoke", 92_160)])
            self.args.stop_after = None
            train.main(self.args)

        result = self.read()
        self.assertTrue(result["finished"])
        self.assertEqual([b["episodes"] for b in result["recentBatches"]], [8, 16, 24, 32])
        self.assertEqual(result["recentBatches"][:1], status["recentBatches"])
        self.assertEqual([i for split, i in starts if split == "smoke"], [92_160, 92_168, 92_176, 92_184])
        self.assertEqual([h["episodes"] for h in result["history"]], [0, 16, 32])
        for player in ("baseline", "candidate"):
            self.assertEqual(self.read(f"test-{player}.json")[0]["seed"], 13_001_000)
        self.assertEqual(self.checkpoint.read_bytes(), original)
        self.assertEqual(json.loads((self.source / "status.json").read_text()), self.status)
