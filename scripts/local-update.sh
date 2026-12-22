#!/usr/bin/env bash
# Local scheduled update: crawl CVRPLIB on this machine, commit + push to main only when the data really changed.
# Pushing to main triggers the "Deploy (GitHub Pages)" workflow, which rebuilds the site.
#
#   scripts/local-update.sh              # real run (what the systemd timer calls)
#   DRY_RUN=1 scripts/local-update.sh    # crawl only, show what would change, then restore data/ (no pull, commit or push)
#
# Never reads or prints any token: `git push` uses the git credential helper configured for this repo.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO"
log() { printf '%s  %s\n' "$(date -u +%FT%TZ)" "$*"; }

# Node (installed with fnm under ~/.local, not necessarily on PATH inside systemd).
NODE_BIN="$(ls -d "$HOME"/.local/share/fnm/node-versions/*/installation/bin 2>/dev/null | sort -V | tail -1 || true)"
[ -n "$NODE_BIN" ] && export PATH="$NODE_BIN:$PATH"
command -v npm >/dev/null || { log "npm not found"; exit 1; }

export GIT_TERMINAL_PROMPT=0   # never wait for a password
export CRAWLER_CONTACT="https://github.com/Quoc-Tuan/achievements"

# One run at a time.
exec 9>"$REPO/.git/local-update.lock"
flock -n 9 || { log "another run is in progress, skipping"; exit 0; }

DRY_RUN="${DRY_RUN:-0}"

[ "$(git rev-parse --abbrev-ref HEAD)" = "main" ] || { log "not on branch main, skipping"; exit 0; }
[ -z "$(git status --porcelain data)" ] || { log "data/ has uncommitted changes, skipping"; exit 0; }

if [ "$DRY_RUN" != "1" ]; then
  # Don't touch a working tree that has unrelated tracked edits (someone is working in it).
  [ -z "$(git status --porcelain --untracked-files=no)" ] || { log "working tree has uncommitted changes, skipping"; exit 0; }

  # Recover from a previous failed push of our own commit.
  if [ "$(git rev-list --count origin/main..HEAD 2>/dev/null || echo 0)" != "0" ] \
     && git log -1 --format=%s | grep -q '^Update CVRPLIB data (local)'; then
    log "dropping an unpushed local data commit from a previous run"
    git reset --hard origin/main
  fi
  git fetch -q origin main
  git pull -q --ff-only origin main || { log "pull --ff-only failed, skipping"; exit 1; }
fi

[ -d node_modules ] || { log "installing dependencies"; npm ci --no-audit --no-fund >/dev/null; }

# Snapshot before crawling, so we can tell which BKS were beaten (Telegram notification).
SNAP="$(mktemp -d)"; trap 'rm -rf "$SNAP"' EXIT
cp -r data/cvrplib "$SNAP/before"

log "crawling CVRPLIB"
if ! npm run --silent crawl; then
  log "crawl failed; restoring data/"
  git checkout -- data
  exit 1
fi

CHANGED="$(git status --porcelain data | wc -l)"
if [ "$CHANGED" = "0" ]; then
  log "no data change"
  exit 0
fi

if [ "$DRY_RUN" = "1" ]; then
  log "DRY RUN: $CHANGED data files would be committed:"
  git status --short data | head -20
  git checkout -- data
  log "DRY RUN: data/ restored"
  exit 0
fi

log "$CHANGED data files changed; committing"
git add data
git commit -q -m "Update CVRPLIB data (local)"
if git pull -q --rebase origin main && git push -q origin main; then
  log "pushed to main; the deploy workflow will rebuild the site"
  # Telegram: only when someone beat one of my BKS. A failure here must not fail the update.
  if npm run --silent report -- --before "$SNAP/before" --out "$SNAP/report.md" --json "$SNAP/report.json" >/dev/null 2>&1; then
    npm run --silent notify:telegram -- --json "$SNAP/report.json" || log "telegram notification failed"
  else
    log "report step failed; no telegram notification"
  fi
else
  log "push failed; the local commit is dropped on the next run"
  exit 1
fi
