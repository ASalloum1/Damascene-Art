# Domain docs

## Layout

Use a single shared domain context:

- `GLOSSARY.md` at the repository root.
- `decisions/` for shared architecture decision records, continuing
  the existing numbered `0001-<topic>.md` convention.

Keep ADRs in the established `decisions/` directory.

## Before exploring

Read `GLOSSARY.md` if it exists and the ADRs in `decisions/` relevant
to the area being explored.

If optional domain documents are missing, proceed silently.
Create them lazily through the domain-modeling skill when
terminology or decisions are actually resolved.

## Use the glossary's vocabulary

Use glossary terms in issue titles, proposals, hypotheses, tests,
and code. Avoid synonyms that the glossary explicitly rejects.

If a needed concept is missing, reconsider whether it fits the
project's language or note the gap for domain-modeling.

## Surface ADR conflicts

If a proposal contradicts an ADR, identify that ADR and explain
why the decision should be reopened.
