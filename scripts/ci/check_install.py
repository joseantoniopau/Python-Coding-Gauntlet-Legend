"""Start the game the way its desktop icon does, and check that it plays."""
import json
import os
import re
import shlex
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

NAME = "Python Coding Gauntlet Legend"
HOME = Path.home()


def target():
    """What the desktop icon runs, and where that writes its log."""
    if sys.platform == "darwin":
        link = HOME / "Desktop" / f"{NAME}.app"
        assert link.is_symlink() and link.exists(), "no desktop icon"
        app = link.resolve()
        assert (app / "Contents/Resources/AppIcon.icns").stat().st_size > 100_000
        assert (app / "Contents/Resources/python/bin/python3").exists(), "the app does not carry its Python"
        subprocess.run(["codesign", "--verify", str(app)], check=True)
        return [str(app / "Contents/MacOS/GauntletLegend")], HOME / "Library/Logs/GauntletLegend/launch.log"
    if os.name == "nt":
        script = ("$s=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) "
                  f"'{NAME}.lnk')); $s.TargetPath; $s.Arguments; $s.IconLocation")
        exe, args, icon = subprocess.run(["powershell", "-NoProfile", "-Command", script], check=True,
                                         capture_output=True, text=True).stdout.strip().splitlines()
        assert Path(icon.rsplit(",", 1)[0]).exists(), "the icon file is missing"
        return [exe, args.strip('"')], Path(os.environ["APPDATA"]) / "GauntletLegend/gauntlet.log"
    entry = (HOME / "Desktop/gauntlet-legend.desktop").read_text()
    return shlex.split(re.search(r"^Exec=(.+)$", entry, re.M).group(1)), None


def main():
    command, log = target()
    print("running", command)
    if log and log.exists():
        log.write_text("")
    out = open("game.log", "w") if log is None else None
    env = {**os.environ, "PYTHONUNBUFFERED": "1"}
    game = subprocess.Popen(command, stdout=out, stderr=out, env=env)
    text, url = "", None
    try:
        for _ in range(180):
            time.sleep(1)
            path = log or Path("game.log")
            text = path.read_text(errors="replace") if path.exists() else ""
            found = re.search(r"serving on (http://\S+)", text)
            if found:
                url = found.group(1)
                break
            assert game.poll() is None, "the game stopped"
        assert url, "the game never said where it was serving"
        page = urllib.request.urlopen(url, timeout=30)
        html = page.read().decode()
        assert "Gauntlet Legend" in html
        base = url.split("?")[0].rstrip("/")
        for asset in ("/js/skirmishui.js", "/art/hd/actors.webp", "/art/icon/icon-32.png"):
            assert urllib.request.urlopen(base + asset, timeout=30).status == 200, asset
    except Exception:
        time.sleep(1)
        path = log or Path("game.log")
        print("---- log ----\n" + (path.read_text(errors="replace") if path.exists() else "none"))
        raise
    finally:
        game.terminate()
    # The part most likely to differ between machines: running a player's code.
    python = command[0] if sys.platform != "darwin" else str(Path(command[0]).parents[1] / "Resources/python/bin/python3")
    app = Path(command[0]).parents[1] / "Resources/app" if sys.platform == "darwin" else Path(command[1]).parent
    probe = ("import json;from gauntlet import corpus,sandbox;"
             "p=next(p for p in corpus.ensure() if p.id=='ob-double-each');"
             "r=sandbox.run_tests(p.canonical_solution,p.entry,p.all_tests);"
             "from gauntlet.engine import Game;g=Game();g.state['diagnostic_done']=True;g.start_encounter('ob-double-each');"
             "b=g.skirmish_act('strike','out = []','type');assert b['ok'],b;"
             "w=g.submit(p.canonical_solution);assert w['solved'],w;"
             "open('probe.json','w').write(json.dumps([r.all_passed,r.phase,str(r.error)[:300]]))")
    # No cache files: one inside the app would break its signature.
    env = {**os.environ, "PYTHONDONTWRITEBYTECODE": "1", "PYTHONPATH": str(app), "GAUNTLET_DATA_DIR": str(Path("probe-data").resolve())}
    subprocess.run([python, "-c", probe], check=True, env=env, timeout=300)
    result = json.loads(Path("probe.json").read_text())
    assert result[0], result
    print("installed, started from its icon, and graded a solution")


if __name__ == "__main__":
    main()
