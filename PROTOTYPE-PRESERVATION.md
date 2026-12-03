# Preserved local prototype workspace

Archived on 2026-12-04 from the existing local sandbox working tree at
`7f9c2adf9339a84874ec6ab329e898aded3d1b89`. This branch preserves previously
uncommitted files and launch wiring; it is not a production change or approval
of additional design variants. Do not merge this archival branch into sandbox.

The authoritative approved designs remain in
[`docs/design-references/approved/INDEX.md`](docs/design-references/approved/INDEX.md).
Relevant requirements: [#70](https://github.com/ASalloum1/Damascene-Art/issues/70)
and [#73](https://github.com/ASalloum1/Damascene-Art/issues/73).

- Local `OnlineOrderPrototype.jsx`, its CSS, `e2e.prototype.config.ts`, and
  `online-order-prototype.e2e.ts` match the published `online-order-B` reference
  byte for byte.
- Local `in-store-return-new.prototype.html` matches the published
  `in-store-return` reference byte for byte.
- Local `in-store-return-refund.prototype.html` includes an A/B/C exploration
  switcher absent from the published `refund-A` reference. Only the published A
  reference establishes approval; the extra variants are preserved experiments.
- Additional return test/config files, `ONLINE-ORDER-PROTOTYPE.md`, and the
  Impeccable critique are preserved working material. No byte-identical files
  were found in the locally available remote Git history during this audit.
  That does not prove absence from GitHub issue attachments or other archives.
- Local package files add GSAP and a prototype launch command; `src/main.jsx`
  contains a development-only prototype entry. These support the archived
  experiments and are intentionally kept off the production branch.

All 15 original changed/untracked files were backed up and hash-verified before
the archival commit. Their exact contents are preserved here. Source timestamps
and untracked Git status cannot identify which person or agent created them.
No runtime tests were rerun: this is preservation, not a new implementation or
fresh prototype acceptance.
