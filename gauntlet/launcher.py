"""Application launcher.

Starts the local server, opens a chromeless window on it, and shuts everything
down cleanly when that window closes or the app is quit from the Dock.
"""
from __future__ import annotations

import os
import shutil
import signal
import socket
import subprocess
import sys
import time
from pathlib import Path

from . import config


def _wait_for_port(port: int, timeout: float = 25.0) -> bool:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.5):
                return True
        except OSError:
            time.sleep(0.15)
    return False


def _chrome_binary() -> str | None:
    """Any Chromium will do; we only want its --app window mode.

    Edge is listed for Windows because it ships with the OS, so the fallback
    there is a real app window rather than a browser tab.
    """
    if os.name == "nt":
        roots = [os.environ.get(v, "") for v in
                 ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA")]
        rel = [
            r"Google\Chrome\Application\chrome.exe",
            r"Microsoft\Edge\Application\msedge.exe",
            r"BraveSoftware\Brave-Browser\Application\brave.exe",
            r"Chromium\Application\chrome.exe",
        ]
        for root in roots:
            if not root:
                continue
            for tail in rel:
                candidate = Path(root) / tail
                if candidate.exists():
                    return str(candidate)
        return shutil.which("chrome") or shutil.which("msedge")

    candidates = [
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
        "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
        "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
        str(Path.home() / "Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
    ]
    for path in candidates:
        if Path(path).exists():
            return path
    return shutil.which("chromium") or shutil.which("google-chrome")


def open_window(url: str) -> subprocess.Popen | None:
    """A Chromium app window gives a genuine chromeless app feel. Without one we
    fall back to the default browser, which still works."""
    chrome = _chrome_binary()
    if chrome:
        profile = config.data_dir() / "window"
        profile.mkdir(parents=True, exist_ok=True)
        return subprocess.Popen(
            [chrome, f"--app={url}",
             f"--user-data-dir={profile}",
             "--window-size=1440,940",
             "--no-first-run", "--no-default-browser-check",
             "--disable-background-networking",
             "--disable-sync", "--disable-extensions",
             "--disable-features=Translate,MediaRouter,OptimizationHints"],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    # No Chromium anywhere: hand it to whatever the OS considers the browser.
    import webbrowser
    webbrowser.open(url)
    return None


def _give_output_a_home() -> None:
    """A desktop shortcut on Windows starts pythonw, which has no console: there
    `sys.stdout` is None and the first thing to write to it stops the game."""
    if sys.stdout is None or sys.stderr is None:
        log = open(config.log_path(), "a", encoding="utf-8", buffering=1)
        sys.stdout = sys.stdout or log
        sys.stderr = sys.stderr or log


def window_closed(opened: float, gone: float | None, now: float, alone: float, pages: bool) -> bool:
    """Has the player closed the game? `gone` is when the browser we started
    ended, if it has. On Windows and Linux that is the window closing. On a Mac
    the browser outlives its windows, so the page saying goodbye is the only sign."""
    if alone >= 15:
        return True
    if gone is None:
        return False
    if gone - opened >= 10:
        return True
    # It ended at once: it passed the page to a browser that was already open.
    # Give that page time to appear, and then go by the page.
    return not pages and now - gone >= 30


def main() -> int:
    _give_output_a_home()
    from . import server

    print(f"{config.APP_NAME} {config.VERSION}")
    print(f"save data: {config.data_dir()}")

    # Build and validate the corpus on first run so the first session is instant.
    from .corpus import ensure
    corpus = ensure()
    print(f"corpus: {len(corpus)} validated problems")

    httpd, url = server.serve()
    port = httpd.server_address[1]
    if not _wait_for_port(port):
        print("server failed to start", file=sys.stderr)
        return 1
    print(f"serving on {url}")

    window = None
    if os.environ.get("GAUNTLET_NO_WINDOW") != "1":
        window = open_window(url)

    stopping = {"flag": False}

    def stop(signum=None, frame=None):
        if stopping["flag"]:
            return
        stopping["flag"] = True
        print("\nshutting down…")
        try:
            httpd.shutdown()
        except Exception:
            pass
        if window and window.poll() is None:
            window.terminate()

    for signame in ("SIGTERM", "SIGINT"):
        sig = getattr(signal, signame, None)
        if sig is not None:
            try:
                signal.signal(sig, stop)
            except (ValueError, OSError):
                pass  # not the main thread, or unsupported on this platform

    watched = os.environ.get("GAUNTLET_NO_WINDOW") != "1"
    opened, gone = time.monotonic(), None
    try:
        while not stopping["flag"]:
            time.sleep(0.5)
            if window is not None and gone is None and window.poll() is not None:
                gone = time.monotonic()
            if watched and window_closed(opened, gone, time.monotonic(), server.alone_for(), bool(server.PAGES)):
                stop()
    except KeyboardInterrupt:
        stop()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
