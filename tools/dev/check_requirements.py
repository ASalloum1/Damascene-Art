"""Reports which entries of a requirements.txt the running interpreter lacks.

Run it with a service's own interpreter:

    ai-services/<service>/.venv/bin/python -I tools/dev/check_requirements.py requirements.txt

Prints JSON: {"python": "3.12.8", "missing": [...], "mismatched": [{"name", "installed", "required"}],
"unreadable": [{"name", "required"}]}. It reads the specifiers the services use (==, >=, <);
any other one is listed as unreadable rather than guessed. Extras and environment markers are
ignored, and so are local version labels (torch 2.5.1+cu121 is 2.5.1).
"""
import json
import re
import sys
from importlib import metadata

NAME = re.compile(r"\s*([A-Za-z0-9][A-Za-z0-9._-]*)\s*(\[[^\]]*\])?\s*(.*)")
SPEC = re.compile(r"\s*(===|==|!=|>=|<=|~=|>|<)\s*([^,\s]+)\s*")
COMPARE = {
    "==": lambda have, want: have == want,
    ">=": lambda have, want: have >= want,
    "<": lambda have, want: have < want,
}


def release(version):
    match = re.match(r"\d+(?:\.\d+)*", version.split("+")[0])
    return tuple(int(part) for part in match.group(0).split(".")) if match else ()


def padded(a, b):
    width = max(len(a), len(b))
    return a + (0,) * (width - len(a)), b + (0,) * (width - len(b))


def readable(operator, wanted):
    return operator in COMPARE and not wanted.endswith(".*")


def satisfies(installed, operator, wanted):
    return COMPARE[operator](*padded(release(installed), release(wanted)))


def main(path):
    missing, mismatched, unreadable = [], [], []
    with open(path, encoding="utf-8") as handle:
        for raw in handle:
            line = raw.split("#", 1)[0].split(";", 1)[0].strip()
            if not line or line.startswith("-"):
                continue
            match = NAME.match(line)
            if not match:
                continue
            name, _, specs = match.groups()
            pairs = SPEC.findall(specs.replace(",", " , "))
            odd = [f"{operator}{wanted}" for operator, wanted in pairs if not readable(operator, wanted)]
            if odd:
                unreadable.append({"name": name, "required": odd[0]})
                continue
            try:
                installed = metadata.version(name)
            except metadata.PackageNotFoundError:
                missing.append(name)
                continue
            for operator, wanted in pairs:
                if not satisfies(installed, operator, wanted):
                    mismatched.append({"name": name, "installed": installed, "required": f"{operator}{wanted}"})
                    break
    print(json.dumps({
        "python": "%d.%d.%d" % sys.version_info[:3],
        "missing": missing,
        "mismatched": mismatched,
        "unreadable": unreadable,
    }))


if __name__ == "__main__":
    main(sys.argv[1])
