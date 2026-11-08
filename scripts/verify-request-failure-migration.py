"""Audit ADR 0003 against its immutable Git baseline; no temporary files needed.

Run from any directory with Python 3. This is a migration audit, not a PHP parser
or a replacement for the helper and real-route regression tests.
"""

import json
from pathlib import Path
import re
import subprocess


ROOT = Path(__file__).resolve().parents[1]
BASELINE = "4dd0f88b42c704e5d64956d700ea1f74168dc23e"


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def source_at_baseline(path):
    return subprocess.check_output(
        ["git", "show", f"{BASELINE}:{path}"], cwd=ROOT, text=True
    )


def mappings(source, migrated):
    namespace = re.search(r"namespace (.*?);", source)[1]
    controller = re.search(r"class (\w+) extends Controller", source)[1]
    result = []
    for method in re.split(r"\n    (?=(?:public|private) function )", source)[1:]:
        name = re.search(r"function (\w+)", method)[1]
        action = f"{namespace}\\{controller}@{name}"
        if name == "respond":
            continue
        if "$this->respond(" in method:
            fallback = re.search(r"'(Unable to [^']+)'", method)[1]
            result.append([action, fallback, fallback, True])
        elif migrated and "$this->handleRequestFailure(" in method:
            match = re.search(
                r"\}, '([^']+)', '([^']+)'(, translateHttpExceptions: true)?\);", method
            )
            require(match, f"Unrecognized migrated call: {action}")
            result.append([action, match[1], match[2], bool(match[3])])
        elif not migrated and "catch (Throwable" in method:
            label = re.search(r"Log::error\('([^']+)'", method)[1]
            fallback = re.search(r"'message' => '([^']+)',\n            \], 500", method)[1]
            result.append([action, fallback, label, "catch (HttpException" in method])
    return result


before_mappings, after_mappings = [], []
sites = translations = 0
paths = subprocess.check_output(
    ["git", "ls-tree", "-r", "--name-only", BASELINE, "backend/app/Http/Controllers"],
    cwd=ROOT, text=True,
).splitlines()
for path in paths:
    before = source_at_baseline(path)
    if "catch (Throwable" not in before:
        continue
    after = (ROOT / path).read_text()
    before_bodies = re.findall(r"        try \{\n(.*?)        \} catch ", before, re.S)
    after_bodies = re.findall(
        r"return \$this->handleRequestFailure\(function .*?: JsonResponse \{\n(.*?)        \}, ",
        after, re.S,
    )
    require(before_bodies == after_bodies, f"Protected scope/body differs: {path}")
    require("catch (Throwable" not in after, f"Copied catch policy remains: {path}")
    sites += len(before_bodies)
    translations += before.count("catch (HttpException")
    require(after.count("translateHttpExceptions: true") == before.count("catch (HttpException"),
            f"HTTP policy differs: {path}")
    before_mappings.extend(mappings(before, False))
    after_mappings.extend(mappings(after, True))

fixture = json.loads((ROOT / "backend/tests/Fixtures/request-failure-mappings.json").read_text())
require(len(before_mappings) == 95, "Expected 95 baseline action mappings")
require(sorted(before_mappings) == sorted(after_mappings) == sorted(fixture),
        "Action fallback/log-label/HTTP policy mappings differ")
require(sites == 38 and translations == 8, "Expected 38 sites, 8 HTTP translations")
print(f"PASS: {sites} identical protected bodies; {translations} HTTP translation sites, 30 generic sites.")
print("PASS: all 95 action fallback/log-label/HTTP policy mappings match Git baseline and fixture.")
