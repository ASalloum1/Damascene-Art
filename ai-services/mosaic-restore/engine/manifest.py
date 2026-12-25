"""Write the fingerprint list of the engine's runtime files. Run after every change:

    python engine/manifest.py
"""

from pathlib import Path
from active import MANIFEST, ROOT, digest


def files(root):
    for path in sorted(root.rglob("*"), key=lambda p: p.relative_to(root).as_posix()):
        name = path.relative_to(root)
        if (
            path.suffix in (".py", ".json")
            and not path.name.startswith("test_")
            and name.parts[0] != "results"
        ):
            yield name.as_posix()


def text(root):
    return "".join(f"{digest(root / name)}  {name}\n" for name in files(root))


def write(root=ROOT):
    (root / MANIFEST.name).write_text(text(root), newline="\n")


if __name__ == "__main__":
    write()
    print(len(MANIFEST.read_text().splitlines()), "files")
