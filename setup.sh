#!/usr/bin/env bash
# LocalForge one-time setup. Safe to run again anytime.

set -e
cd "$(dirname "$0")"

export DOTENV_CONFIG_QUIET=true

# Clear the macOS download quarantine on this folder so the app icon launches
# without Gatekeeper friction or path randomization (no-op on non-macOS).
if command -v xattr >/dev/null 2>&1; then
  xattr -dr com.apple.quarantine . >/dev/null 2>&1 || true
fi

bold() { printf "\033[1m%s\033[0m\n" "$1"; }
ok()   { printf "  \033[32m\xE2\x9C\x93\033[0m %s\n" "$1"; }
info() { printf "  \033[36m-\033[0m %s\n" "$1"; }
warn() { printf "  \033[33m!\033[0m %s\n" "$1"; }

echo ""
bold "Setting up LocalForge"
echo ""

# 1) Node.js
if ! command -v node >/dev/null 2>&1; then
  warn "Node.js isn't installed yet."
  echo "     Download the 'LTS' installer from https://nodejs.org, run it,"
  echo "     then start this setup again."
  exit 1
fi
NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]" 2>/dev/null || echo 0)
if [ "$NODE_MAJOR" -lt 20 ]; then
  warn "Your Node.js is version $NODE_MAJOR - LocalForge needs 20 or newer."
  echo "     Update it from https://nodejs.org, then start this setup again."
  exit 1
fi
ok "Node.js $(node -v) detected"

# 2) Make Postgres.app command-line tools available (macOS), if installed
PGAPP="/Applications/Postgres.app/Contents/Versions/latest/bin"
if [ -d "$PGAPP" ]; then
  export PATH="$PGAPP:$PATH"
fi

# 3) Dependencies
# Skip Playwright's ~1GB browser download during install - it's only needed for
# the optional end-to-end testing feature and can be added later with
# `npm run test:e2e:install`. Leaving it on makes the install look frozen.
export PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1

# Replit packages this project with a package-lock.json whose download URLs
# point at Replit's internal mirror (package-firewall.replit.local), which is
# only reachable inside Replit. Off-platform every download fails with ENOTFOUND
# and npm retries forever. Rewrite those URLs to the public npm registry.
# (Idempotent: the grep guard skips once no such URLs remain.)
if [ -f package-lock.json ] && grep -q "package-firewall.replit.local" package-lock.json; then
  info "Pointing the package list at the public npm registry..."
  if sed --version >/dev/null 2>&1; then
    sed -i -e 's#http[s]\{0,1\}://package-firewall.replit.local/npm/#https://registry.npmjs.org/#g' package-lock.json
  else
    sed -i '' -e 's#http[s]\{0,1\}://package-firewall.replit.local/npm/#https://registry.npmjs.org/#g' package-lock.json
  fi
  ok "Package list updated"
fi

if [ ! -d node_modules ]; then
  info "Installing dependencies (first time only - a couple of minutes)..."
  npm install
  ok "Dependencies installed"
else
  ok "Dependencies already installed"
fi

# 4) Settings file (.env) with an auto-generated secret
# Port 5000 is taken on many Macs by AirPlay Receiver. Use it if free, else 5050,
# so the app can start without a clash.
choose_port() {
  if command -v lsof >/dev/null 2>&1 && lsof -nP -iTCP:5000 -sTCP:LISTEN >/dev/null 2>&1; then
    echo 5050
  else
    echo 5000
  fi
}
if [ ! -f .env ]; then
  info "Creating your settings file (.env)..."
  SECRET=$(node -e "console.log(require('crypto').randomBytes(48).toString('hex'))")
  DBUSER=$(whoami)
  APP_PORT=$(choose_port)
  cat > .env <<EOF
# LocalForge settings - created automatically.
DATABASE_URL=postgres://$DBUSER@localhost:5432/localforge
SESSION_SECRET=$SECRET
PORT=$APP_PORT
EOF
  [ "$APP_PORT" != "5000" ] && info "Port 5000 was busy (often macOS AirPlay) - using $APP_PORT instead."
  ok "Settings file created"
else
  # Repair an older .env that has no PORT line if 5000 is now occupied.
  if ! grep -qE '^PORT=' .env; then
    APP_PORT=$(choose_port)
    printf "PORT=%s\n" "$APP_PORT" >> .env
    [ "$APP_PORT" != "5000" ] && info "Port 5000 was busy (often macOS AirPlay) - using $APP_PORT."
  fi
  ok "Settings file already exists"
fi

# load the settings so the database steps below can see DATABASE_URL
set -a; . ./.env; set +a

# 5) Database
if ! command -v createdb >/dev/null 2>&1; then
  warn "PostgreSQL isn't installed yet (LocalForge needs a database)."
  echo "     Easiest way on a Mac:"
  echo "       1. Download Postgres.app from https://postgresapp.com"
  echo "       2. Drag it to Applications, open it, click 'Initialize'."
  echo "       3. Start this setup again."
  exit 1
fi
if ! pg_isready -h localhost >/dev/null 2>&1; then
  warn "PostgreSQL is installed but not running."
  echo "     Open the Postgres app (click 'Initialize' if it's the first time),"
  echo "     then start this setup again."
  exit 1
fi
if CREATE_ERR=$(createdb localforge 2>&1); then
  ok "Database 'localforge' created"
elif printf "%s" "$CREATE_ERR" | grep -qi "already exists"; then
  ok "Database 'localforge' ready"
else
  warn "Could not create the database:"
  echo "     $CREATE_ERR"
  exit 1
fi

# 6) Create the tables
info "Preparing the database tables..."
npm run db:push
ok "Database ready"

# make the app + launcher runnable (in case unzipping dropped the run bit)
chmod +x "Start LocalForge.command" "LocalForge.app/Contents/MacOS/LocalForge" 2>/dev/null || true

# Remember where LocalForge lives so the app icon keeps working even after it's
# dragged into /Applications, like a normal Mac app (macOS only).
if [ "$(uname)" = "Darwin" ]; then
  SUPPORT_DIR="$HOME/Library/Application Support/LocalForge"
  mkdir -p "$SUPPORT_DIR" 2>/dev/null && pwd > "$SUPPORT_DIR/project_dir" 2>/dev/null || true
fi

# mark setup as complete so the launcher can skip it next time
date > .localforge-setup-done

echo ""
bold "All set."
echo ""
echo "To start LocalForge, double-click 'Start LocalForge.command'"
echo "(or run: npm run dev), then open http://localhost:5000"
echo ""
