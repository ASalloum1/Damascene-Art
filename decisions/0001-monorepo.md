# 0001: Merge the frontend/AI repo and the backend repo into one monorepo

- **Status:** Accepted
- **Date:** 2026-11-04
- **Decided by:** Ahmed Salloum (project lead)

## Context

The project lived in two repositories:

- `ASalloum1/Damascene-Art-old`: the three React frontends, the Python AI services, the docs, and the team agreement. Its integration branch was `develop`.
- `ASalloum1/Damascene-junior-backend`: the Laravel API, kept in `backend/damascene-art-junior/`, plus `api.md`. It started as a fork of a teammate's repository; the backend is now owned by the project lead alone.

The frontends are written against the backend's API, and `api.md` was the contract between the two repositories. Every API change meant two pull requests in two repositories, kept in step by hand, and CI in one repository could not see the other.

## Decision

Create `ASalloum1/Damascene-Art` as the single repository for the whole project:

- `frontend/`, `ai-services/`, `docs/` keep their paths from the old repository.
- The Laravel app moves up to `backend/`, and `api.md` moves to `docs/api.md`.
- Both histories are kept in full. The old repository's `develop` history is imported unchanged (same commit hashes). The backend's `main` history is rewritten with `git filter-repo` to move the paths, then merged with `--allow-unrelated-histories`. No commit is squashed or dropped: authors, dates, and messages stay the same; only the backend commit hashes change, because their paths changed.
- While rewriting the backend history, three paths are removed from every commit: `backend/vendor/`, `backend/composer.json`, and `backend/composer.lock`. They were a stray Composer install of an ER diagram generator outside the Laravel app, and the stray `composer.json` would have collided with the app's own `backend/composer.json`. The generated diagram (`backend/erd.txt`) is kept. All `.DS_Store` files are removed too.
- One unmerged commit from the old repository (`bd465d6` on `codex/frontend-panels-backend-api`, an earlier integration attempt superseded by `6662b21`) is kept as the annotated tag `archive/frontend-panels-backend-api`, not as a branch.
- Branching model: `main` is production only; `sandbox` is the integration branch; task branches are created from `sandbox` and their PRs target it; release PRs go from `sandbox` to `main`. Old branches (`develop`, `claude/*`, feature branches) are not carried over.
- One CI workflow covers all three parts and runs on pull requests to `sandbox` and `main`.

## Alternatives considered

- **Keep two repositories.** No migration work, but API changes keep needing paired PRs, and CI cannot check the frontends against the backend in one run.
- **Git submodules or subtree links between the two repositories.** Keeps separate histories, but adds tooling every contributor must learn, and still splits reviews across repositories.
- **Copy the files into a new repository without history.** Simplest, but loses authorship and the reasoning in commit messages, which matters for an academic project.
- **Remove `vendor/` only in a final commit instead of rewriting history.** Keeps backend hashes unchanged, but the path move rewrites them anyway, and the vendor blobs would stay in every clone forever.

## Consequences

- One pull request can change the API, its frontend callers, and `docs/api.md` together, and CI checks them together.
- The two source repositories stay untouched on GitHub as read-only references. Backend commit hashes in the new repository differ from the old ones; match them by message and date.
- `git log -- backend/` also shows a short-lived Laravel scaffold that the old repository added and removed in April 2026, before the real backend arrived.
