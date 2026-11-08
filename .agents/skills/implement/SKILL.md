---
name: implement
description: Implement a spec or tickets with recovery checks and durable verification evidence for this repository.
---

Implement the work described by the user in the spec or tickets. For a ticket reference, fetch it through the configured tracker and state its title before starting; ask if ambiguous.

Inspect Git status and record the starting commit before edits. Follow the project's task-branch and preservation rules.

When resuming interrupted work, or when working files disagree with a previous completion report, follow [Recovery](../../../docs/verification.md#recovery) before editing. Compare the original baseline, committed implementation and current working files; recover only missing task changes supported by that evidence.

Use `tdd` where possible at pre-agreed seams. Run typechecking and focused tests while implementing, then the relevant full suite once at the end.

For checks producing PHPUnit JUnit or E2E JSON, use the [verification wrapper](../../../docs/verification.md#generated-summaries) to capture Git state and generate summaries from fresh reports. Preserve replay caches and report unknown metrics as unknown. Inspect summaries for failures, missing reports and changed Git state before claiming verification complete.

Run `code-review` for Standards and Spec against the recorded starting commit, including the task's uncommitted and new files. Fix findings and rerun affected checks. Commit only authorized task changes on the task branch.
