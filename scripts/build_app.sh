#!/bin/bash
# Assemble the macOS application bundle.
#
#   ./scripts/build_app.sh             build it in dist/, and update an installed copy
#   ./scripts/build_app.sh --install   also install it the first time, with a desktop icon
#
# docs/install.sh is the way in for players. It calls this with
#   GAUNTLET_PYTHON    the interpreter to run the build steps with
#   GAUNTLET_RUNTIME   a folder of Python to carry inside the app
#   GAUNTLET_DIST      where to build, instead of dist/
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_NAME="Python Coding Gauntlet Legend"
PYTHON="${GAUNTLET_PYTHON:-python3}"
FIRST_INSTALL=""
[ "${1:-}" = "--install" ] && FIRST_INSTALL=1
APP="${GAUNTLET_DIST:-$REPO/dist}/$APP_NAME.app"
INSTALLED="$HOME/Applications/$APP_NAME.app"
# The installer closes a running game itself. A build by hand only refuses.
ASK=""
[ -n "$FIRST_INSTALL" ] && ASK="--quit"
# A loaded backend must never serve files from a replacement bundle.
# Check before rebuilding dist as well as before changing the installed copy.
"$PYTHON" "$REPO/scripts/check_app_closed.py" $ASK "$APP" "$INSTALLED"
CONTENTS="$APP/Contents"
APP_VERSION="$("$PYTHON" -c 'import runpy,sys; print(runpy.run_path(sys.argv[1])["VERSION"])' "$REPO/gauntlet/config.py")"

echo "==> building $APP_NAME.app"
rm -rf "$APP"
mkdir -p "$CONTENTS/MacOS" "$CONTENTS/Resources"

# --- icon ---------------------------------------------------------------
cp "$REPO/web/art/icon/AppIcon.icns" "$CONTENTS/Resources/AppIcon.icns"

# --- payload ------------------------------------------------------------
# The bundle carries its own copy so moving or deleting the source checkout
# does not break a launcher the user has already put in their Dock.
mkdir -p "$CONTENTS/Resources/app"
/usr/bin/rsync -a --delete \
  --exclude '__pycache__' --exclude '*.pyc' --exclude '.git' \
  --exclude 'dist' --exclude 'runtime' --exclude '.DS_Store' \
  "$REPO/gauntlet" "$REPO/web" "$CONTENTS/Resources/app/"

# --- its own Python -----------------------------------------------------
# With this the app needs nothing on the machine, and an upgrade to the
# player's own Python cannot break it.
if [ -n "${GAUNTLET_RUNTIME:-}" ]; then
  cp -R "$GAUNTLET_RUNTIME" "$CONTENTS/Resources/python"
fi

# --- Info.plist ---------------------------------------------------------
cat > "$CONTENTS/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN"
 "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>               <string>Gauntlet Legend</string>
  <key>CFBundleDisplayName</key>        <string>$APP_NAME</string>
  <key>CFBundleIdentifier</key>         <string>com.josea.gauntletlegend</string>
  <key>CFBundleVersion</key>            <string>$APP_VERSION</string>
  <key>CFBundleShortVersionString</key> <string>$APP_VERSION</string>
  <key>CFBundleExecutable</key>         <string>GauntletLegend</string>
  <key>CFBundleIconFile</key>           <string>AppIcon</string>
  <key>CFBundlePackageType</key>        <string>APPL</string>
  <key>LSMinimumSystemVersion</key>     <string>11.0</string>
  <key>NSHighResolutionCapable</key>    <true/>
  <key>LSApplicationCategoryType</key>  <string>public.app-category.educational-games</string>
  <key>NSHumanReadableCopyright</key>
  <string>Copyright (c) 2026 Jose Antonio Pau. MIT License.</string>
</dict>
</plist>
PLIST

# --- launcher -----------------------------------------------------------
cat > "$CONTENTS/MacOS/GauntletLegend" <<'LAUNCH'
#!/bin/bash
# Resolve a usable python3 and hand off to the game launcher.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_ROOT="$(cd "$HERE/../Resources/app" && pwd)"
LOG_DIR="$HOME/Library/Logs/GauntletLegend"
mkdir -p "$LOG_DIR"
LOG="$LOG_DIR/launch.log"

note() { printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" >> "$LOG"; }

note "starting from $APP_ROOT"

pick_python() {
  local best=""
  local best_minor=-1
  # The game uses Python 3.11 APIs; a system interpreter can be too old.
  for candidate in \
      /opt/homebrew/bin/python3.13 /opt/homebrew/bin/python3.12 \
      /opt/homebrew/bin/python3.11 /opt/homebrew/bin/python3 \
      /usr/local/bin/python3 "$HOME/.local/bin/python3" \
      "$(command -v python3 2>/dev/null)" /usr/bin/python3; do
    [ -x "$candidate" ] || continue
    local minor
    minor="$("$candidate" -c 'import sys; print(sys.version_info[1] if sys.version_info[0]==3 else -1)' 2>/dev/null)" || continue
    [ -n "$minor" ] || continue
    if [ "$minor" -ge 11 ] && [ "$minor" -gt "$best_minor" ]; then
      best="$candidate"
      best_minor="$minor"
    fi
  done
  printf '%s' "$best"
}

PY="$HERE/../Resources/python/bin/python3"
[ -x "$PY" ] || PY="$(pick_python)"
if [ -z "$PY" ]; then
  note "no Python 3.11 or newer found"
  /usr/bin/osascript -e 'display alert "Python 3.11 or newer required" message "Install a current Python 3 release from python.org/downloads/macos, or run brew install python if you use Homebrew.\n\nThen open the app again." as critical'
  exit 1
fi
note "using $PY ($("$PY" -V 2>&1))"

cd "$APP_ROOT"
export PYTHONPATH="$APP_ROOT"
export PYTHONDONTWRITEBYTECODE=1

exec "$PY" -u -m gauntlet.launcher >> "$LOG" 2>&1
LAUNCH

chmod +x "$CONTENTS/MacOS/GauntletLegend"

# --- ad-hoc signature so Gatekeeper treats it as a stable local app -----
if command -v codesign >/dev/null 2>&1; then
  codesign --force --deep --sign - "$APP" 2>/dev/null \
    && echo "==> ad-hoc signed" \
    || echo "==> codesign unavailable; the app still runs"
fi

echo "==> built: $APP"

# ---------------------------------------------------------------- install
#
# THE BUG THIS EXISTS TO PREVENT, and it cost a player two days of testing a
# build that did not contain any of the fixes they were testing for:
#
# This script writes to dist/ inside the repo. The app a person actually
# double-clicks lives in ~/Applications. Nothing ever connected the two, so
# every rebuild landed somewhere the player never opened, and they reported the
# old music, the old battle screen and a refresh that "did nothing" — all three
# correct observations of a copy from two days earlier.
#
# So: if a copy is already installed, UPDATE IT. Only if one is already there —
# putting an app into someone's Applications folder uninvited is not this
# script's business, and a first-time build should not do it.
if [ -d "$INSTALLED" ]; then
  # Copy completely before moving the installed app. Keep the previous bundle
  # launchable in a dated directory so an update can be rolled back locally.
  STAGING="$(mktemp -d "$HOME/Applications/.gauntlet-install.XXXXXX")"
  cp -R "$APP" "$STAGING/"
  BACKUP_DIR="$HOME/Applications/Gauntlet Legend Backups/$(date '+%Y-%m-%d_%H-%M-%S')-$$"
  mkdir -p "$BACKUP_DIR"
  # Recheck after the slow copy, immediately before replacing the installation.
  if ! "$PYTHON" "$REPO/scripts/check_app_closed.py" $ASK "$APP" "$INSTALLED"; then
    rm -rf "$STAGING"
    rmdir "$BACKUP_DIR"
    exit 1
  fi
  mv "$INSTALLED" "$BACKUP_DIR/"
  if ! mv "$STAGING/$(basename "$APP")" "$INSTALLED"; then
    echo "==> install failed; restoring the previous app"
    mv "$BACKUP_DIR/$(basename "$APP")" "$INSTALLED"
    exit 1
  fi
  rmdir "$STAGING"
  echo "==> installed: $INSTALLED"
  echo "==> previous app preserved: $BACKUP_DIR/$(basename "$APP")"
elif [ -n "$FIRST_INSTALL" ]; then
  mkdir -p "$HOME/Applications"
  cp -R "$APP" "$INSTALLED"
  echo "==> installed: $INSTALLED"
else
  echo "==> not installed to ~/Applications (no copy there yet)"
  echo "    to install, with a desktop icon:  ./scripts/build_app.sh --install"
fi

# ------------------------------------------------------------ desktop icon
# A link, so it opens the installed app and is never an old copy of it. Finder
# shows it with the app's own icon. macOS may ask once whether Terminal may use
# the Desktop folder; saying no costs only the icon.
if [ -n "$FIRST_INSTALL" ]; then
  LINK="$HOME/Desktop/$APP_NAME.app"
  if [ -L "$LINK" ] || [ ! -e "$LINK" ]; then
    ln -sfn "$INSTALLED" "$LINK" 2>/dev/null && echo "==> desktop icon: $LINK" \
      || echo "==> no desktop icon (macOS did not allow it). The app is in ~/Applications."
  fi
fi
# Finder and the Dock keep an old icon until something tells them to look again.
if [ -d "$INSTALLED" ]; then
  touch "$INSTALLED"
  LSREG=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
  [ -x "$LSREG" ] && "$LSREG" -f "$INSTALLED" >/dev/null 2>&1 || true
fi
