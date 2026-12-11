#!/usr/bin/env bash
# PROTOTYPE ONLY (#265): runs scripts/prototype-265-capture.e2e.ts once on this app's E2E
# stack with the #265 seed, behind the shared E2E lock, then removes the temporary copy.
# Run from frontend/store-manager-dashboard:  bash scripts/prototype-265-capture.sh
# Images: $PROTOTYPE_265_CAPTURE_DIR (default ~/.cache/damascene-art/spec157/prototypes/265/).
set -euo pipefail
cd "$(dirname "$0")/.."
work="${HOME}/.cache/damascene-art/spec157/tmp/265"
mkdir -p "$work" "${HOME}/.cache/damascene-art"
run_id="$(date +%Y%m%d%H%M%S)-$$"
copy="tests/zz-prototype-265-capture.e2e.ts"
cp scripts/prototype-265-capture.e2e.ts "$copy"
trap 'rm -f -- "$copy"' EXIT
PROTOTYPE_265_SEED=1 E2E_DATABASE_PATH="${work}/capture-${run_id}.sqlite" \
  flock "${HOME}/.cache/damascene-art/e2e.lock" timeout 45m \
  npm exec -- e2e run "$copy" --retries 0 --exclude-tag live-model --reporter list --output ".e2e/runs/prototype-265-${run_id}"
