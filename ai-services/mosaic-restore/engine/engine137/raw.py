import sys, json
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from engine137.stage import base

if __name__ == "__main__":
    p, r = base(*map(Path, sys.argv[1:]), synthetic=True)
    if p is None:
        print(json.dumps(r))
        sys.exit(2)
    print("Results:", p)
