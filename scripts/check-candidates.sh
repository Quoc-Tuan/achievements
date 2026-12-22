#!/usr/bin/env bash
# Scan the candidate-solution folder and notify via Telegram (what the achievements-candidates timer calls).
set -euo pipefail
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO"
NODE_BIN="$(ls -d "$HOME"/.local/share/fnm/node-versions/*/installation/bin 2>/dev/null | sort -V | tail -1 || true)"
[ -n "$NODE_BIN" ] && export PATH="$NODE_BIN:$PATH"
command -v npm >/dev/null || { echo "npm not found"; exit 1; }
[ -d node_modules ] || { echo "node_modules missing, run npm ci"; exit 1; }
exec 9>"$REPO/.git/check-candidates.lock"
flock -n 9 || exit 0
exec npm run --silent candidates
