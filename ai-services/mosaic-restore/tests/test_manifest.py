"""The engine in this checkout is the release its manifest names, and holds code only. Standard
library only, so it runs on a fresh checkout before anything is installed:

    python3 -m unittest tests.test_manifest
"""
import hashlib
import unittest
from pathlib import Path

ENGINE = Path(__file__).resolve().parents[1] / "engine"
MANIFEST = ENGINE / "ACTIVE.sha256"


def listed() -> dict[str, str]:
    """{file: sha256}, as `sha256sum` writes them."""
    lines = MANIFEST.read_text().splitlines()
    files = {name: digest for digest, name in (line.split("  ", 1) for line in lines)}
    assert len(files) == len(lines), "a file is listed twice"
    return files


def present() -> set[str]:
    files = (path for path in ENGINE.rglob("*") if path.is_file() and "__pycache__" not in path.parts)
    return {path.relative_to(ENGINE).as_posix() for path in files} - {MANIFEST.name}


class TestManifest(unittest.TestCase):
    def test_every_listed_file_is_here_unchanged(self):
        files = listed()
        self.assertTrue(files)
        # A line ending that Git changed fails here too (.gitattributes keeps the engine as it is).
        changed = [name for name, digest in files.items()
                   if not (ENGINE / name).is_file() or hashlib.sha256((ENGINE / name).read_bytes()).hexdigest() != digest]
        self.assertEqual(changed, [])

    def test_every_file_is_listed_but_the_engines_own_tests(self):
        unlisted = {name for name in present() - listed().keys() if not Path(name).name.startswith("test_")}
        self.assertEqual(unlisted, set())

    def test_the_folder_holds_code_and_settings_only(self):
        other = {name for name in present() if Path(name).suffix not in (".py", ".json")}
        self.assertEqual(other, set(), "photos, experiments and examples stay out of the repository")


if __name__ == "__main__":
    unittest.main()
