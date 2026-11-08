"""Read-only recovery snapshots and verification summaries using Python's stdlib."""

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import subprocess
import sys
import xml.etree.ElementTree as ET


def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()


def paths(*args):
    output = subprocess.check_output(["git", *args, "-z"])
    return [path.decode("utf-8", errors="replace") for path in output.split(b"\0") if path]


def snapshot(baseline=None):
    result = {
        "commit": git("rev-parse", "HEAD"),
        "branch": git("branch", "--show-current"),
        "dirty": bool(git("status", "--porcelain", "--untracked-files=all")),
        "staged_paths": paths("diff", "--cached", "--name-only"),
        "unstaged_paths": paths("diff", "--name-only"),
        "untracked_paths": paths("ls-files", "--others", "--exclude-standard"),
    }
    if baseline:
        result["baseline"] = git("rev-parse", "--verify", baseline + "^{commit}")
        result["committed_paths"] = paths("diff", "--name-only", result["baseline"], result["commit"])
    return result


def junit_report(path):
    root = ET.parse(path).getroot()
    if root.tag not in ("testsuites", "testsuite"):
        raise ValueError("Expected a JUnit testsuite or testsuites element")
    cases = list(root.iter("testcase"))
    for suite in root.iter():
        if suite.tag not in ("testsuite", "testsuites"):
            continue
        descendants = list(suite.iter("testcase"))
        observed = {"tests": len(descendants),
                    "failures": sum(case.find("failure") is not None for case in descendants),
                    "errors": sum(case.find("error") is not None for case in descendants),
                    "skipped": sum(case.find("skipped") is not None for case in descendants)}
        for key, count in observed.items():
            if key in suite.attrib and int(suite.attrib[key]) != count:
                raise ValueError(f"JUnit declared {key} differs from test cases")
    counts = {"tests": len(cases), "passed": 0, "failed": 0, "errors": 0, "skipped": 0}
    for case in cases:
        kind = next((key for key, tag in (("errors", "error"), ("failed", "failure"),
                                         ("skipped", "skipped")) if case.find(tag) is not None), "passed")
        counts[kind] += 1
    counts["assertions"] = (sum(int(case.attrib["assertions"]) for case in cases)
                            if cases and all("assertions" in case.attrib for case in cases) else None)
    return {"format": "junit", "path": str(path), "counts": counts,
            "status": "passed" if cases and counts["passed"] == len(cases) else "incomplete"}


def e2e_report(path):
    run = json.loads(path.read_text())["run"]
    counts = run["summary"]
    if not all(isinstance(value, int) and value >= 0 for value in counts.values()):
        raise ValueError("Invalid E2E summary counts")
    selected = [result for result in run["results"] if result.get("selected", True)]
    if len(selected) != counts["selected"] or sum(result.get("status") == "passed" for result in selected) != counts["passed"]:
        raise ValueError("E2E summary differs from selected result count/statuses")
    steps = [step for result in selected for attempt in result.get("attempts", [])
             for step in attempt.get("steps", []) if step.get("kind") == "agent"]
    calls = [step.get("metrics", {}).get("modelCalls") for step in steps]
    usage = {
        "model_calls": sum(calls) if all(isinstance(value, int) and value >= 0 for value in calls) else None,
        "model_tokens": run.get("usage", {}).get("modelTokens"),
        "replayed_steps": sum(step.get("cache", {}).get("replayedActions", 0) > 0 for step in steps),
        "replayed_actions": sum(step.get("cache", {}).get("replayedActions", 0) for step in steps),
    }
    complete_steps = all(result.get("attempts") and all("steps" in attempt for attempt in result["attempts"])
                         for result in selected)
    if not complete_steps:
        usage["model_calls"] = usage["replayed_steps"] = usage["replayed_actions"] = None
    passed = (run["status"] == "passed" and run["exitCode"] == 0 and not run.get("errors")
              and counts.get("selected", 0) > 0 and counts.get("passed") == counts.get("selected")
              and not any(counts.get(key, 0) for key in ("failed", "interrupted", "flaky", "skipped")))
    return {"format": "e2e", "path": str(path), "run_id": run.get("id"), "vcs": run.get("vcs"),
            "counts": counts, "usage": usage, "status": "passed" if passed else "incomplete"}


def utc_now():
    return datetime.now(timezone.utc).isoformat()


def signature(path):
    if not path.exists():
        return None
    stat = path.stat()
    return stat.st_mtime_ns, stat.st_size, stat.st_ino


def markdown(summary):
    lines = ["# Verification summary", "", f"Status: **{summary['status']}**",
             f"Command exit code: {summary['exit_code']}",
             f"Started: {summary['started_at']}", f"Finished: {summary['finished_at']}", ""]
    for label in ("before", "after"):
        state = summary[label]
        lines.append(f"Git {label}: `{state['commit']}`, branch `{state['branch']}`, dirty: {state['dirty']}")
    lines.extend(["", "Git state was captured around this command. Dirty state does not identify the exact tested tree.", ""])
    for report in summary["reports"]:
        lines.append(f"- {report['format']} `{report['path']}`: {report['status']}; " +
                     ", ".join(f"{key}={value if value is not None else 'unknown'}" for key, value in report["counts"].items()))
        if report["format"] == "e2e":
            lines.append(f"  - Native run: `{report['run_id']}`; Git: `{report['vcs']}`")
            lines.append("  - " + ", ".join(f"{key}={value if value is not None else 'unknown'}"
                                          for key, value in report["usage"].items()))
    lines.extend(f"- Incomplete: {error}" for error in summary["errors"])
    return "\n".join(lines) + "\n"


def run_check(args):
    output = Path(args.output)
    if output.suffix != ".json":
        raise ValueError("--output must end with .json (a companion .md is generated)")
    if output.exists() or output.with_suffix(".md").exists():
        raise ValueError("Use a new output path; summaries are never overwritten")
    command = args.command[1:] if args.command[:1] == ["--"] else args.command
    if not command:
        raise ValueError("Supply a command after --")
    sources = [("junit", Path(path)) for path in args.junit]
    sources.extend(("e2e", Path(path)) for path in args.e2e)
    if not sources:
        raise ValueError("Supply at least one report path")
    originals = {path: signature(path) for _, path in sources}
    before, started = snapshot(), utc_now()
    try:
        code = subprocess.run(command).returncode
    except OSError as error:
        raise ValueError(f"Cannot start command: {error}") from error
    after, finished = snapshot(), utc_now()
    reports, errors = [], []
    for kind, path in sources:
        try:
            if signature(path) is None or signature(path) == originals[path]:
                raise ValueError("report missing or unchanged by this run")
            report = junit_report(path) if kind == "junit" else e2e_report(path)
            if kind == "e2e" and report["vcs"] and report["vcs"].get("commit") != before["commit"]:
                raise ValueError("E2E report belongs to a different commit")
            reports.append(report)
        except (OSError, ValueError, KeyError, TypeError, AttributeError, ET.ParseError) as error:
            errors.append(f"{kind} {path}: {error}")
    status = "passed" if code == 0 and not errors and all(r["status"] == "passed" for r in reports) else "incomplete"
    summary = {"status": status, "exit_code": code, "started_at": started, "finished_at": finished,
               "before": before, "after": after, "reports": reports, "errors": errors}
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("x") as stream:
        json.dump(summary, stream, indent=2)
        stream.write("\n")
    with output.with_suffix(".md").open("x") as stream:
        stream.write(markdown(summary))
    print(markdown(summary))
    return code if code > 0 else (0 if status == "passed" else 1)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    recovery = commands.add_parser("snapshot", help="Inspect Git state without modifying files")
    recovery.add_argument("--baseline", help="Known original commit or branch")
    run = commands.add_parser("run", help="Run a check and summarize its fresh reports")
    run.add_argument("--output", required=True, help="New JSON output path; also writes Markdown")
    run.add_argument("--junit", action="append", default=[], help="JUnit report produced by command")
    run.add_argument("--e2e", action="append", default=[], help="E2E report.json produced by command")
    run.add_argument("command", nargs=argparse.REMAINDER)
    args = parser.parse_args()
    try:
        if args.action == "snapshot":
            print(json.dumps(snapshot(args.baseline), indent=2))
            return 0
        return run_check(args)
    except (ValueError, subprocess.CalledProcessError) as error:
        parser.exit(2, f"verification: {error}\n")


if __name__ == "__main__":
    sys.exit(main())
