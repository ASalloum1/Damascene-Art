# Graphify worktree workflow

This is the proposed workflow from the [isolated trial](../experiments/graphify-2026-11-14.md).
It takes effect in checkouts containing this change; no global configuration or
shared Git hook is installed by it.

## Start work

1. Confirm the current worktree and branch. Load the compatible Graphify skill.
   Set up the persistent, ignored tool environment once per worktree using
   Python 3.12 and `uv` (rerun the install when the requirements change):

   ```sh
   if [ ! -d .venv/graphify ]; then
     uv venv --python 3.12 .venv/graphify
   fi
   uv pip install --python .venv/graphify/bin/python -r tools/graphify/requirements.txt
   .venv/graphify/bin/python -c 'import graphify, watchdog'
   ```

   Reuse existing environments; report an incomplete/broken environment rather
   than deleting or replacing it. Dependency versions live in the requirements
   file. This setup does not modify global tools, skills, or application
   requirements. Use `.venv/graphify/bin/graphify` for every CLI call and
   `.venv/graphify/bin/python` for skill Python snippets, including the
   `.graphify_python` marker. This project-local interpreter takes precedence
   over the skill's generic `uv tool run` interpreter discovery. No `PYTHONPATH`
   or temporary dependency directory is needed.
2. From this worktree's repository root, run
   `env -u GRAPHIFY_OUT .venv/graphify/bin/graphify update .`
   and wait for successful completion. This initializes a missing graph too.
   `.graphifyignore` keeps this graph focused on code; documents and media stay
   outside the trial's retrieval contract. Graphify's own `save-result` memory
   is a special case: update indexes its Markdown locally despite these excludes.
   No LLM extraction is needed.
3. Start `env -u GRAPHIFY_OUT .venv/graphify/bin/graphify watch .` in a managed background terminal.
   Record its session/process identity and confirm the `Watching` startup line.
   Own one watcher per active worktree. Check for an existing watcher for that
   exact root before starting another. A watcher for another worktree is separate.

Keep `graphify-out/` local and ignored. Build a fresh graph in each worktree;
do not share a writable graph or cache, copy root markers, or modify shared Git
metadata. The measured fresh build was cheap enough that copying adds no useful
complexity reduction. `GRAPHIFY_OUT` is explicitly unset for these commands to
prevent an inherited shared output location.

## During work and after integration

- Watch is asynchronous: a saved change can remain absent from the graph for
  several seconds. Before a freshness-sensitive query, and after a checkout,
  merge, rebase, bulk edit, or interrupted watcher, run the same local CLI update
  command with `GRAPHIFY_OUT` unset and wait for completion. Check its output for
  errors, skipped rebuilds, and shrink warnings before trusting the graph.
- After a merge into `sandbox`, refresh in the sandbox checkout itself. Graphs
  from feature worktrees are not merged. This is the agent's responsibility,
  not a reminder for the human. The trial verified explicit refresh after a
  real `--no-ff` merge in an isolated clone; `sandbox` and `main` were untouched.
- The trial verified automatic removal of a deleted file's nodes/edges and
  relocation after a rename, without `--force`. Continue to verify convergence
  against the actual source; one fixture does not establish every shrink case.
- Use `query`, `explain`, and `path` from the current worktree. Expand natural
  language queries against actual graph vocabulary per the skill. Resolve
  ambiguous labels with node IDs and verify conclusions in source before edits.
- Code imports are not a complete runtime model. Laravel routing/ORM behavior,
  HTTP boundaries, dynamic calls, and dependencies without local source still
  need targeted source inspection. Preserve `INFERRED` confidence labels.
- If Graphify refuses a smaller graph, inspect the source changes and backup
  state first; do not add `--force` automatically. A failed/stale graph is a
  reported limitation, not evidence about the current code.

## Finish work

Run a final update after the last code edit and stop only the watcher this task
owns (Ctrl+C/SIGINT). Keep the graph and cache for the next session. Report graph
freshness or any blocker with the normal task checks. Never remove worktrees,
graphs, caches, or environments as automatic cleanup.

## Limits of this trial

Only local AST extraction and official CLI/watch behavior were tested. The
ignore rules exclude the current document/media formats; inspect detection when
new formats are introduced. Semantic indexing requires its own evaluation.
No shared hooks, global skill edits, copied baseline graphs, or custom watcher
were installed. Codex follows this lifecycle through agent instructions, not an
enforced pre-tool hook. See the trial report for coverage and measured costs.
