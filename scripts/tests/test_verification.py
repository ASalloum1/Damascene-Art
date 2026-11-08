import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


CLI = Path(__file__).resolve().parents[1] / "verification.py"


class VerificationTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.repo = Path(self.temp.name)
        self.git("init", "-q")
        self.git("config", "user.email", "test@example.com")
        self.git("config", "user.name", "Test")
        (self.repo / "tracked.txt").write_text("original\n")
        self.git("add", "tracked.txt")
        self.git("commit", "-qm", "baseline")
        self.baseline = self.git("rev-parse", "HEAD").strip()

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.repo, text=True)

    def cli(self, *args):
        return subprocess.run([sys.executable, str(CLI), *args], cwd=self.repo,
                              capture_output=True, text=True)

    def produce(self, report, data, exit_code=0):
        return ("from pathlib import Path; import sys; "
                f"Path({report!r}).write_text({data!r}); sys.exit({exit_code})")

    def test_snapshot_distinguishes_committed_staged_and_working_changes_without_contents(self):
        (self.repo / "tracked.txt").write_text("committed\n")
        self.git("commit", "-qam", "implementation")
        (self.repo / "tracked.txt").write_text("staged\n")
        self.git("add", "tracked.txt")
        (self.repo / "tracked.txt").write_text("PRIVATE_PAYLOAD\n")
        (self.repo / "untracked.txt").write_text("PRIVATE_PAYLOAD\n")
        result = self.cli("snapshot", "--baseline", self.baseline)
        self.assertEqual(0, result.returncode, result.stderr)
        snapshot = json.loads(result.stdout)
        self.assertEqual(self.baseline, snapshot["baseline"])
        self.assertEqual(self.git("rev-parse", "HEAD").strip(), snapshot["commit"])
        self.assertTrue(snapshot["dirty"])
        self.assertEqual(["tracked.txt"], snapshot["committed_paths"])
        self.assertEqual(["tracked.txt"], snapshot["staged_paths"])
        self.assertEqual(["tracked.txt"], snapshot["unstaged_paths"])
        self.assertEqual(["untracked.txt"], snapshot["untracked_paths"])
        self.assertNotIn("PRIVATE_PAYLOAD", result.stdout)

    def test_run_generates_junit_summary_with_git_provenance(self):
        (self.repo / ".gitignore").write_text("results/\n")
        self.git("add", ".gitignore")
        self.git("commit", "-qm", "ignore generated reports")
        producer = "from pathlib import Path; p=Path('results'); p.mkdir(); (p/'junit.xml').write_text('<testsuites><testsuite><testsuite><testcase assertions=\"4\"/><testcase assertions=\"2\"/></testsuite></testsuite></testsuites>')"
        result = self.cli("run", "--output", "results/summary.json", "--junit", "results/junit.xml",
                          "--", sys.executable, "-c", producer)
        self.assertEqual(0, result.returncode, result.stderr)
        summary = json.loads((self.repo / "results/summary.json").read_text())
        self.assertEqual("passed", summary["status"])
        self.assertEqual(self.git("rev-parse", "HEAD").strip(), summary["before"]["commit"])
        self.assertFalse(summary["before"]["dirty"])
        self.assertFalse(summary["after"]["dirty"])
        self.assertEqual({"tests": 2, "passed": 2, "failed": 0, "errors": 0, "skipped": 0, "assertions": 6},
                         summary["reports"][0]["counts"])
        self.assertTrue((self.repo / "results/summary.md").exists())

    def test_e2e_summary_preserves_native_provenance_and_counts_all_attempts(self):
        data = {"schemaVersion": 1, "run": {
            "id": "recorded-run", "status": "passed", "exitCode": 0,
            "vcs": {"commit": self.baseline, "dirty": True},
            "summary": {"selected": 1, "passed": 1, "failed": 0, "interrupted": 0, "flaky": 0, "skipped": 0},
            "usage": {"modelTokens": 123}, "errors": [],
            "results": [{"status": "passed", "attempts": [
                {"steps": [{"kind": "agent", "metrics": {"modelCalls": 2}}]},
                {"steps": [{"kind": "agent", "metrics": {"modelCalls": 0},
                            "cache": {"replayedActions": 3}}]},
            ]}],
        }}
        result = self.cli("run", "--output", "summary.json", "--e2e", "e2e.json",
                          "--", sys.executable, "-c", self.produce("e2e.json", json.dumps(data)))
        self.assertEqual(0, result.returncode, result.stderr)
        report = json.loads((self.repo / "summary.json").read_text())["reports"][0]
        self.assertEqual("recorded-run", report["run_id"])
        self.assertEqual(data["run"]["vcs"], report["vcs"])
        self.assertEqual(2, report["usage"]["model_calls"])
        self.assertEqual(123, report["usage"]["model_tokens"])
        self.assertEqual(1, report["usage"]["replayed_steps"])
        self.assertEqual(3, report["usage"]["replayed_actions"])

    def test_missing_ai_metrics_are_reported_as_unknown(self):
        data = {"run": {"status": "passed", "exitCode": 0,
                        "summary": {"selected": 1, "passed": 1},
                        "results": [{"status": "passed", "attempts": [{"steps": [{"kind": "agent"}]}]}]}}
        result = self.cli("run", "--output", "summary.json", "--e2e", "e2e.json",
                          "--", sys.executable, "-c", self.produce("e2e.json", json.dumps(data)))
        self.assertEqual(0, result.returncode, result.stderr)
        usage = json.loads((self.repo / "summary.json").read_text())["reports"][0]["usage"]
        self.assertIsNone(usage["model_calls"])
        self.assertIsNone(usage["model_tokens"])

    def test_stale_missing_malformed_and_empty_reports_cannot_pass(self):
        (self.repo / "stale.xml").write_text("<testsuite><testcase/></testsuite>")
        for name, report, command in [
            ("stale", "stale.xml", "pass"),
            ("missing", "absent.xml", "pass"),
            ("malformed", "bad.xml", self.produce("bad.xml", "invalid XML")),
            ("empty", "empty.xml", self.produce("empty.xml", "<testsuite/>")),
            ("skipped", "skip.xml", self.produce("skip.xml", "<testsuite><testcase><skipped/></testcase></testsuite>")),
        ]:
            with self.subTest(name=name):
                result = self.cli("run", "--output", name + ".json", "--junit", report,
                                  "--", sys.executable, "-c", command)
                self.assertNotEqual(0, result.returncode)
                summary = json.loads((self.repo / (name + ".json")).read_text())
                self.assertEqual("incomplete", summary["status"])

    def test_failed_command_preserves_exit_and_report_failures(self):
        xml = '<testsuites tests="3"><testsuite><testcase><failure/></testcase><testcase><error/></testcase><testcase/></testsuite></testsuites>'
        result = self.cli("run", "--output", "summary.json", "--junit", "failure.xml",
                          "--", sys.executable, "-c", self.produce("failure.xml", xml, 7))
        self.assertEqual(7, result.returncode)
        summary = json.loads((self.repo / "summary.json").read_text())
        self.assertEqual("incomplete", summary["status"])
        self.assertEqual(7, summary["exit_code"])
        self.assertEqual(1, summary["reports"][0]["counts"]["failed"])
        self.assertEqual(1, summary["reports"][0]["counts"]["errors"])

    def test_existing_summary_is_preserved_and_command_does_not_run(self):
        (self.repo / "summary.json").write_text("keep this")
        result = self.cli("run", "--output", "summary.json", "--junit", "new.xml", "--",
                          sys.executable, "-c", "from pathlib import Path; Path('sentinel').touch()")
        self.assertNotEqual(0, result.returncode)
        self.assertEqual("keep this", (self.repo / "summary.json").read_text())
        self.assertFalse((self.repo / "sentinel").exists())

    def test_worktree_changes_during_command_are_visible(self):
        command = self.produce("report.xml", "<testsuite><testcase/></testsuite>")
        command = command.replace("sys.exit(0)", "Path('tracked.txt').write_text('changed')")
        result = self.cli("run", "--output", "summary.json", "--junit", "report.xml",
                          "--", sys.executable, "-c", command)
        self.assertEqual(0, result.returncode, result.stderr)
        summary = json.loads((self.repo / "summary.json").read_text())
        self.assertFalse(summary["before"]["dirty"])
        self.assertTrue(summary["after"]["dirty"])
        self.assertEqual(["tracked.txt"], summary["after"]["unstaged_paths"])

    def test_e2e_from_another_commit_is_not_accepted_as_current_verification(self):
        data = {"run": {"status": "passed", "exitCode": 0, "vcs": {"commit": "0" * 40},
                        "summary": {"selected": 1, "passed": 1},
                        "results": [{"status": "passed", "attempts": [{"steps": []}]}]}}
        result = self.cli("run", "--output", "summary.json", "--e2e", "report.json",
                          "--", sys.executable, "-c", self.produce("report.json", json.dumps(data)))
        self.assertNotEqual(0, result.returncode)
        summary = json.loads((self.repo / "summary.json").read_text())
        self.assertEqual("incomplete", summary["status"])
        self.assertIn("different commit", summary["errors"][0])

    def test_missing_attempts_or_steps_do_not_claim_zero_model_or_cache_usage(self):
        for index, result_data in enumerate([
            {"status": "passed"},
            {"status": "passed", "attempts": [{}]},
        ]):
            data = {"run": {"status": "passed", "exitCode": 0,
                            "summary": {"selected": 1, "passed": 1}, "results": [result_data]}}
            result = self.cli("run", "--output", f"summary-{index}.json", "--e2e", "report.json",
                              "--", sys.executable, "-c", self.produce("report.json", json.dumps(data)))
            self.assertEqual(0, result.returncode, result.stderr)
            usage = json.loads((self.repo / f"summary-{index}.json").read_text())["reports"][0]["usage"]
            self.assertIsNone(usage["model_calls"])
            self.assertIsNone(usage["replayed_steps"])
            self.assertIsNone(usage["replayed_actions"])

    def test_structurally_malformed_e2e_produces_incomplete_summary(self):
        result = self.cli("run", "--output", "summary.json", "--e2e", "report.json",
                          "--", sys.executable, "-c", self.produce("report.json", '{"run":{"summary":[]}}'))
        self.assertNotEqual(0, result.returncode)
        summary = json.loads((self.repo / "summary.json").read_text())
        self.assertEqual("incomplete", summary["status"])
        self.assertTrue(summary["errors"])

    def test_contradictory_or_truncated_report_totals_cannot_pass(self):
        cases = [
            ("junit", '<testsuite tests="2" failures="1"><testcase/></testsuite>'),
            ("junit", '<testsuites><testsuite tests="1" errors="1"><testcase/></testsuite></testsuites>'),
            ("e2e", json.dumps({"run": {"status": "passed", "exitCode": 0,
                "summary": {"selected": 2, "passed": 2},
                "results": [{"status": "failed", "attempts": []}]}})),
            ("e2e", json.dumps({"run": {"status": "passed", "exitCode": 0,
                "summary": {"selected": 1, "passed": 1},
                "results": [{"status": "failed", "attempts": []}]}})),
        ]
        for index, (kind, data) in enumerate(cases):
            with self.subTest(index=index):
                result = self.cli("run", "--output", f"summary-{index}.json", "--" + kind, "report",
                                  "--", sys.executable, "-c", self.produce("report", data))
                self.assertNotEqual(0, result.returncode)
                summary = json.loads((self.repo / f"summary-{index}.json").read_text())
                self.assertEqual("incomplete", summary["status"])


if __name__ == "__main__":
    unittest.main()
