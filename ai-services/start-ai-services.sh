#!/usr/bin/env bash
# Start the chatbot (18001), visual-search (18002) and scene-generation (18003)
# services on Linux/macOS. Pass --services-only to skip the gateway (port 8100).
# Each service needs its own .venv; the gateway needs ai-services/requirements.txt
# in the interpreter given by $PYTHON (default: ai-services/.venv, else python3.12).
set -euo pipefail
AI_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [ -z "${PYTHON:-}" ]; then
  if [ -x "$AI_DIR/.venv/bin/python" ]; then PYTHON="$AI_DIR/.venv/bin/python"; else PYTHON=python3.12; fi
fi
export PYTHONIOENCODING=utf-8
exec "$PYTHON" "$AI_DIR/serve_all.py" "$@"
