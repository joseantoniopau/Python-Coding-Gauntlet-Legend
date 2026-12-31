#!/bin/bash
# Install Python Coding Gauntlet Legend on macOS or Linux.
#
#   curl -fsSL https://joseantoniopau.github.io/Python-Coding-Gauntlet-Legend/install.sh | bash
#
# It needs nothing installed first and no administrator password. The game
# brings its own private copy of Python and never touches yours.
#
#   GAUNTLET_SOURCE=/path   install from a checkout instead of downloading
#   GAUNTLET_NO_LAUNCH=1    do not open the game afterwards
#
# This script deletes nothing. An update moves the previous copy aside, and the
# downloads stay in the system's temporary folder until the system clears it.
# To uninstall on a Mac, drag the app to the Trash. Your save is separate.
set -euo pipefail

NAME="Python Coding Gauntlet Legend"
SITE="https://github.com/joseantoniopau/Python-Coding-Gauntlet-Legend"
PYTHON_VERSION="3.13"
WHEELS="https://files.pythonhosted.org/packages"

say()  { printf '\033[1;33m==>\033[0m %s\n' "$*"; }
fail() { printf '\n\033[1;31mThe install stopped.\033[0m %s\n' "$*" >&2; exit 1; }

sha256() { if command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1"; else sha256sum "$1"; fi | cut -d' ' -f1; }

# uv is a small tool that fetches a checksummed build of Python. It is used
# once, from the temporary folder, and is not installed.
fetch_python() {
  local wheel sum uv home
  case "$OS-$ARCH" in
    mac-arm64)
      wheel="4f/b6/53273f03693939d28b735d44d37dadd578187efefab8f91e1b3fdfb5dbfe/uv-0.14.0-py3-none-macosx_11_0_arm64.whl"
      sum="facb765f1064d5831935155ff350e181a691aeb57671edac3df03e4fc19c43ee" ;;
    mac-x86_64)
      wheel="cc/44/25800c67dc2bfc113b878c51d46efb9de2db785315106197530caa393fdf/uv-0.14.0-py3-none-macosx_10_12_x86_64.whl"
      sum="278b26679b8213678e50c675d44fe374086ae4451c10503021fba1745af1317f" ;;
    linux-x86_64)
      wheel="82/2e/71128f4d8235d7d82560f0c9ab305f26880a2122e4402f464dff7aae14f1/uv-0.14.0-py3-none-manylinux2014_x86_64.manylinux_2_17_x86_64.whl"
      sum="db600d1278ae358b79cad74f956e1e147a9d234303dbf67c2749bb9f0446bb66" ;;
    linux-arm64)
      wheel="c3/9c/539451da25a0501c0512317f41678d73a97601e29693ea0737a4b3967c24/uv-0.14.0-py3-none-manylinux2014_aarch64.manylinux_2_17_aarch64.musllinux_1_1_aarch64.whl"
      sum="8e0f49f43a6b8dffa1101e53543e751f8ef2b89e2554b820dfd556bc4a4ae3c3" ;;
    *) fail "There is no ready-made Python for $OS on $ARCH. Run the game from source instead: $SITE#run-it" ;;
  esac
  curl -fsSL --retry 3 -o "$WORK/uv.zip" "$WHEELS/$wheel" \
    || fail "Could not download from pypi.org. Check your connection and try again."
  [ "$(sha256 "$WORK/uv.zip")" = "$sum" ] || fail "A download did not match its checksum, so it was not used."
  mkdir -p "$WORK/uv"
  unzip -q "$WORK/uv.zip" -d "$WORK/uv"
  uv="$(find "$WORK/uv" -type f -name uv | head -1)"
  chmod +x "$uv"
  "$uv" python install "$PYTHON_VERSION" --install-dir "$WORK/python" --cache-dir "$WORK/cache" --no-bin --no-config \
    || fail "Could not download Python. Check your connection and try again."
  home="$(find "$WORK/python" -mindepth 1 -maxdepth 1 -type d -name 'cpython-3.*' | head -1)"
  [ -n "$home" ] && [ -x "$home/bin/python3" ] || fail "The Python that was downloaded does not run here."
  mv "$home" "$RUNTIME"
}

fetch_game() {
  if [ -n "${GAUNTLET_SOURCE:-}" ]; then SOURCE="$(cd "$GAUNTLET_SOURCE" && pwd)"; return; fi
  say "Downloading the game"
  curl -fL --retry 3 --progress-bar -o "$WORK/game.tar.gz" "$SITE/archive/refs/heads/main.tar.gz" \
    || fail "Could not download the game from GitHub."
  mkdir -p "$WORK/game"
  tar -xzf "$WORK/game.tar.gz" -C "$WORK/game" --strip-components 1
  SOURCE="$WORK/game"
}

prepare() {   # python, app folder: build the problem set now, so the first launch is quick
  say "Preparing the problems (about a minute, once)"
  (cd "$2" && PYTHONDONTWRITEBYTECODE=1 "$1" -c 'from gauntlet.corpus import ensure; print(f"    {len(ensure()):,} problems ready")')
}

install_mac() {
  local app="$HOME/Applications/$NAME.app"
  GAUNTLET_PYTHON="$RUNTIME/bin/python3" GAUNTLET_RUNTIME="$RUNTIME" GAUNTLET_DIST="$WORK/dist" \
    bash "$SOURCE/scripts/build_app.sh" --install
  prepare "$app/Contents/Resources/python/bin/python3" "$app/Contents/Resources/app"
  say "Installed. \"$NAME\" is on your desktop and in the Applications folder in your home folder."
  if [ -z "${GAUNTLET_NO_LAUNCH:-}" ]; then open "$app"; fi
}

install_linux() {
  local root="$HOME/.local/share/gauntlet-legend-app" entry="$HOME/.local/share/applications/gauntlet-legend.desktop" desk here
  here="$root/$(date '+%Y-%m-%d_%H-%M-%S')"
  mkdir -p "$here/app" "$(dirname "$entry")"
  cp -R "$SOURCE/gauntlet" "$SOURCE/web" "$SOURCE/run.py" "$here/app/"
  cp -R "$RUNTIME" "$here/python"
  prepare "$here/python/bin/python3" "$here/app"
  cat > "$entry" <<DESKTOP
[Desktop Entry]
Type=Application
Name=$NAME
Comment=Learn Python by casting it
Exec="$here/python/bin/python3" "$here/app/run.py"
Icon=$here/app/web/art/icon/icon-512.png
Terminal=false
Categories=Game;Education;
DESKTOP
  chmod +x "$entry"
  desk="$(xdg-user-dir DESKTOP 2>/dev/null || echo "$HOME/Desktop")"
  if [ -d "$desk" ]; then
    cp "$entry" "$desk/gauntlet-legend.desktop"
    gio set "$desk/gauntlet-legend.desktop" metadata::trusted true 2>/dev/null || true
  fi
  say "Installed. \"$NAME\" is on your desktop and in your applications menu."
  if [ -z "${GAUNTLET_NO_LAUNCH:-}" ]; then nohup "$here/python/bin/python3" "$here/app/run.py" >/dev/null 2>&1 & fi
}

main() {
  case "$(uname -s)" in
    Darwin) OS=mac ;;
    Linux)  OS=linux ;;
    *) fail "On Windows, use install.ps1 instead." ;;
  esac
  ARCH="$(uname -m)"
  if [ "$ARCH" = aarch64 ]; then ARCH=arm64; fi
  # A Terminal running under Rosetta says x86_64 on an Apple silicon Mac.
  if [ "$OS" = mac ] && [ "$(sysctl -n hw.optional.arm64 2>/dev/null || echo 0)" = 1 ]; then ARCH=arm64; fi
  for tool in curl unzip tar; do
    command -v "$tool" >/dev/null 2>&1 || fail "This needs \"$tool\". Install it and try again."
  done
  WORK="$(mktemp -d)"
  RUNTIME="$WORK/runtime"
  say "Installing $NAME"
  fetch_game
  say "Fetching a private copy of Python"
  fetch_python
  if [ "$OS" = mac ]; then install_mac; else install_linux; fi
}

main "$@"
