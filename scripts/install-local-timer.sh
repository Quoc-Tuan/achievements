#!/usr/bin/env bash
# Install (or remove) the systemd *user* timer that runs scripts/local-update.sh every 30 minutes.
#
#   scripts/install-local-timer.sh            # install + enable + start
#   scripts/install-local-timer.sh uninstall  # stop, disable, remove
#
# Only touches ~/.config/systemd/user/. No sudo needed.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="$HOME/.config/systemd/user"
UNIT=achievements-update

if [ "${1:-install}" = "uninstall" ]; then
  systemctl --user disable --now "$UNIT.timer" 2>/dev/null || true
  rm -f "$DEST/$UNIT.service" "$DEST/$UNIT.timer"
  systemctl --user daemon-reload
  echo "Removed $UNIT timer and service."
  exit 0
fi

chmod +x "$REPO/scripts/local-update.sh"
mkdir -p "$DEST"
sed "s|@REPO@|$REPO|g" "$REPO/deploy/systemd/$UNIT.service" > "$DEST/$UNIT.service"
cp "$REPO/deploy/systemd/$UNIT.timer" "$DEST/$UNIT.timer"
systemctl --user daemon-reload
systemctl --user enable --now "$UNIT.timer"

echo "Installed. Next runs:"
systemctl --user list-timers "$UNIT.timer" --no-pager
echo
echo "Logs:      journalctl --user -u $UNIT -n 50 --no-pager"
echo "Run now:   systemctl --user start $UNIT.service"
echo "Optional:  loginctl enable-linger \$USER   (keep running when you are logged out)"
