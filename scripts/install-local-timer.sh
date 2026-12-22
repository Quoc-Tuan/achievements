#!/usr/bin/env bash
# Install (or remove) the systemd *user* timers:
#   achievements-update      runs scripts/local-update.sh every 10 minutes (crawl, commit, push, Telegram alert)
#   achievements-candidates  runs scripts/check-candidates.sh every 2 minutes (new .sol candidates -> Telegram)
#
#   scripts/install-local-timer.sh            # install + enable + start
#   scripts/install-local-timer.sh uninstall  # stop, disable, remove
#
# Only touches ~/.config/systemd/user/. No sudo needed.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="$HOME/.config/systemd/user"
UNITS=(achievements-update achievements-candidates)

if [ "${1:-install}" = "uninstall" ]; then
  for UNIT in "${UNITS[@]}"; do
    systemctl --user disable --now "$UNIT.timer" 2>/dev/null || true
    rm -f "$DEST/$UNIT.service" "$DEST/$UNIT.timer"
  done
  systemctl --user daemon-reload
  echo "Removed timers and services."
  exit 0
fi

chmod +x "$REPO/scripts/local-update.sh" "$REPO/scripts/check-candidates.sh"
mkdir -p "$DEST"
for UNIT in "${UNITS[@]}"; do
  sed "s|@REPO@|$REPO|g" "$REPO/deploy/systemd/$UNIT.service" > "$DEST/$UNIT.service"
  cp "$REPO/deploy/systemd/$UNIT.timer" "$DEST/$UNIT.timer"
done
systemctl --user daemon-reload
for UNIT in "${UNITS[@]}"; do systemctl --user enable --now "$UNIT.timer"; done

echo "Installed. Next runs:"
systemctl --user list-timers "${UNITS[0]}.timer" "${UNITS[1]}.timer" --no-pager
echo
echo "Logs:      journalctl --user -u achievements-update -u achievements-candidates -n 50 --no-pager"
echo "Run now:   systemctl --user start achievements-update.service"
echo "Optional:  loginctl enable-linger \$USER   (keep running when you are logged out)"
