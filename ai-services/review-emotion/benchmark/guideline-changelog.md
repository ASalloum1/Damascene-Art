# Guideline and questions change log

Changes to [`annotation-guideline.md`](../../../docs/academic/review-emotion/annotation-guideline.md) and [`questions.json`](questions.json). The manifest records both files' sha256 at each freeze.

**Rule (#120, freeze order).** Before the dev freeze, the guideline and the questions may change freely; note each version here. After the dev freeze, every change gets an entry with its date, its reason and the new file's full sha256, and is never used to re-tune Jev. The freeze script refuses to open or freeze the test split while either file's sha256 differs from the dev freeze record and is not listed here.

| Date | Version | File | sha256 after the change | Reason |
| --- | --- | --- | --- | --- |
| 2026-12-10 | v0-draft | both | (not frozen) | First draft for the owner's review: definitions, neutral, multi-label and unclear rules, boundary rules with worked examples, and the six questions. |
| 2026-12-15 | v1 | both | (recorded at the dev freeze) | The owner approved v0 as is, including the six decisions in section 6; marked final. |
