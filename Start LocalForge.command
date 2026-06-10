#!/usr/bin/env bash
# Double-click this file to start LocalForge.

cd "$(dirname "$0")"

export DOTENV_CONFIG_QUIET=true

# Clear the macOS download quarantine on this folder (incl. the app icon) so it
# launches cleanly from now on (no-op on non-macOS).
if command -v xattr >/dev/null 2>&1; then
  xattr -dr com.apple.quarantine . >/dev/null 2>&1 || true
fi

# Make Postgres.app command-line tools available if installed (macOS)
PGAPP="/Applications/Postgres.app/Contents/Versions/latest/bin"
[ -d "$PGAPP" ] && export PATH="$PGAPP:$PATH"

# Run first-time setup automatically if it hasn't completed successfully
if [ ! -f .localforge-setup-done ]; then
  bash ./setup.sh || { echo ""; echo "Setup didn't finish - see the message above."; read -r -p "Press Enter to close..."; exit 1; }
fi

echo ""
echo "Starting LocalForge - your browser will open in a few seconds."
echo "Keep this window open while you use the app. Close it to stop."
echo ""

# Open the browser once the server is actually responding (macOS), not before
(
  for _ in $(seq 1 60); do
    curl -s -o /dev/null "http://localhost:5000" && break
    sleep 1
  done
  command -v open >/dev/null 2>&1 && open http://localhost:5000 >/dev/null 2>&1
) &

npm run dev
