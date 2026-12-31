"""Update the game while it is open: the installer must close it and carry on."""
import os
import re
import subprocess
import time
from pathlib import Path

from check_install import target


def main():
    command, log = target()
    if log and log.exists():
        log.write_text("")
    game = subprocess.Popen(command, env={**os.environ, "PYTHONUNBUFFERED": "1"})
    try:
        for _ in range(180):
            time.sleep(1)
            assert game.poll() is None, "the game stopped by itself"
            if re.search(r"serving on http", log.read_text(errors="replace") if log.exists() else ""):
                break
        else:
            raise AssertionError("the game never started")
        if os.name == "nt":
            run = ["powershell", "-NoProfile", "-Command", r"Get-Content docs\install.ps1 -Raw | Invoke-Expression"]
        else:
            run = ["bash", "docs/install.sh"]
        done = subprocess.run(run, capture_output=True, text=True)
        print(done.stdout[-3000:], done.stderr[-3000:])
        assert done.returncode == 0, "the update failed while the game was open"
        assert "Closing it to update" in done.stdout
        game.wait(timeout=20)
        assert Path(target()[0][0]).exists()
        print("updated while open; the old copy closed itself")
    finally:
        if game.poll() is None:
            game.kill()


if __name__ == "__main__":
    main()
