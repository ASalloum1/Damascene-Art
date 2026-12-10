# Issue tracker: GitHub

Issues and specs live in GitHub Issues in `ASalloum1/Damascene-Art`.
Use the `gh` CLI for all operations.

## Conventions

Run commands inside this clone, or pass
`--repo ASalloum1/Damascene-Art` explicitly.

- Create: `gh issue create --title "..." --body-file <file>`.
- Read: `gh issue view <number> --json number,title,body,labels,comments`.
- List: `gh issue list --state open --limit 100 --json number,title,body,labels,comments`.
  Add label and search filters as needed. A limit is a cap, not a total;
  paginate API calls when a complete inventory is required.
- Update a body: `gh issue edit <number> --body-file <file>`.
- Comment: `gh issue comment <number> --body-file <file>`.
- Apply or remove labels: `gh issue edit <number> --add-label "..."` or
  `--remove-label "..."`.
- Close: `gh issue close <number>`.

Write multiline bodies to a temporary file and pass `--body-file`.

When a skill says "publish to the issue tracker", create a GitHub issue.
When it says "fetch the relevant ticket", read the issue with its comments.

## Blocking edges and findings

These rules apply to every ticket, inside a Wayfinder map or not.

- **Block only on a real gate.** Add a native blocked-by edge only when
  the ticket cannot start without the blocker's output: its code, data,
  decision, or approved design. Leave a shared file, a preferred order,
  or "better after" unblocked; parallel runs settle those at merge time.
- **Native edges are the only ordering.** A ticket body states scope and
  acceptance criteria. Start gates and execution order live in native
  edges, except for the `Blocked by:` fallback below.
- **Fix in-scope findings in the run that found them.**
- **Keep out-of-scope findings off the critical path.** Record each one as
  a new issue (with the owner's approval) or as a line in the PR. It gets
  no blocked-by edge to or from the core work and is scheduled after it.

## Pull requests as a triage surface

**PRs as a request surface: no.**

If enabled later, use the corresponding `gh pr` commands for reading,
commenting, labeling, and closing; inspect changes with `gh pr diff`.
Only external PRs enter this queue. Exclude authors whose association
is OWNER, MEMBER, or COLLABORATOR.

Issues and PRs share a number space. For an ambiguous reference, try
`gh pr view <number>` and fall back to `gh issue view <number>`.

## Wayfinding operations

Before creating a map or ticket, verify that the repository has
`wayfinder:map`, `wayfinder:research`, `wayfinder:prototype`,
`wayfinder:grilling`, and `wayfinder:task` labels. Provision any missing
labels as a setup prerequisite before applying them.

Read the installed `wayfinder` skill's `SKILL.md` for the map body
template and ticket lifecycle. Locate it through the current environment's
skill catalog; its template is authoritative.

- Map: one issue labeled `wayfinder:map`, using that template.
- Child ticket: link it as a native sub-issue with
  `gh issue create --parent <map-number> ...` or
  `gh issue edit <map-number> --add-sub-issue <child-number>`.
  If unavailable, add it to the map's task list and put
  `Part of #<map-number>` at the top of its body.
- Ticket labels: `wayfinder:research`, `wayfinder:prototype`,
  `wayfinder:grilling`, or `wayfinder:task`.
- Blocking: follow [Blocking edges and findings](#blocking-edges-and-findings).
  Use native issue dependencies,
  `gh issue edit <child-number> --add-blocked-by <blocker-number>`.
  Only if they are unavailable, put `Blocked by: #<number>, #<number>` at the top
  of the child's body. All blockers must be closed before work starts.
- Frontier: inspect the map's open children and their blockers.
  Choose the first unassigned, unblocked child in map order.
- Claim: `gh issue edit <number> --add-assignee @me`, the driving
  session's first write.
- Resolve: comment with the answer, close the child, then add a
  summary and link to the map's Decisions so far section.

Use `docs/agents/triage-labels.md` for the canonical triage-role mapping.
