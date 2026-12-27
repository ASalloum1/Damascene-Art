"""The fingerprint list: what it holds, and what the self-check does with it."""

import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import active
import manifest


class Manifest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name) / "engine"
        for line in active.MANIFEST.read_text().splitlines():
            name = line.split("  ", 1)[1]
            (self.root / name).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(active.ROOT / name, self.root / name)
        shutil.copyfile(active.MANIFEST, self.root / "ACTIVE.sha256")

    def verify(self):
        path = self.root / "ACTIVE.sha256"
        with patch.multiple(
            active, ROOT=self.root, MANIFEST=path, BUILD=active.digest(path)
        ):
            active.verify_release()

    def test_list_is_current(self):
        # A file added to the engine without a new list fails here.
        self.assertEqual(manifest.text(active.ROOT), active.MANIFEST.read_text())

    def test_tests_and_leftovers_are_not_listed(self):
        (self.root / "test_new.py").write_text("")
        (self.root / "results").mkdir()
        (self.root / "results/report.json").write_text("{}")
        self.assertEqual(manifest.text(self.root), active.MANIFEST.read_text())

    def test_same_release_passes(self):
        self.verify()

    def test_changed_file(self):
        with (self.root / "inlay/limit.py").open("a") as f:
            f.write("\n")
        with self.assertRaises(active.ReleaseError):
            self.verify()

    def test_missing_file(self):
        (self.root / "inlay/limit.py").unlink()
        with self.assertRaises(active.ReleaseError):
            self.verify()

    def test_new_list_accepts_the_change(self):
        with (self.root / "inlay/limit.py").open("a") as f:
            f.write("\n")
        manifest.write(self.root)
        self.verify()


if __name__ == "__main__":
    unittest.main()
