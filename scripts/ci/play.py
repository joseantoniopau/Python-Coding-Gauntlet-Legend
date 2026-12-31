"""Play the game the way a person does: a real browser, a real mouse, real keys.

Starts a server on an empty save and walks into the first fights. Every check
here has been a bug that shipped once: a box that could not be typed in, a
button something else was lying on top of, a key the world ate.

    pip install playwright && playwright install chromium
    python3 scripts/ci/play.py
"""
import os
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
PORT = int(os.environ.get("PORT", "8799"))
FIGHTS = ["ob-first-three", "fs-write-longest", "fs-see-a-value"]
failed = []


def check(ok, what):
    print(("  ok    " if ok else "  FAIL  ") + what, flush=True)
    if not ok:
        failed.append(what)


def main():
    env = {**os.environ, "GAUNTLET_DATA_DIR": tempfile.mkdtemp()}
    server = subprocess.Popen([sys.executable, "run.py", "serve", "--port", str(PORT)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, cwd=ROOT, env=env)
    try:
        for _ in range(240):            # the first start builds the question bank
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{PORT}/", timeout=3).read()
                break
            except OSError:
                time.sleep(1)
        with sync_playwright() as p:
            b = p.chromium.launch(args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"], channel=os.environ.get("CHANNEL") or None)
            page = b.new_page(viewport={"width": 1280, "height": 800})
            page.set_default_timeout(60000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.add_init_script("localStorage.setItem('gauntlet-graphics','low')")
            # The page keeps its insides to itself. This hands the test a door in.
            page.route("**/js/main.js*", lambda r: (lambda q: r.fulfill(response=q, body=q.text() + "\n;window.__t={G,enterBattle,api,show,closeModal};"))(r.fetch()))
            page.goto(f"http://127.0.0.1:{PORT}/")
            page.wait_for_function("window.__t && __t.G.state")
            time.sleep(6)
            page.keyboard.press("Enter")
            time.sleep(4)
            for _ in range(3):
                page.keyboard.press("Escape")
                time.sleep(.3)

            def talk():
                for _ in range(20):
                    if not page.evaluate("!!document.querySelector('#dialogue.show')"):
                        return
                    page.keyboard.press(" ")
                    time.sleep(.35)

            def press(sel, nth=0):
                """Click where the thing is drawn. If something is on top of it, that is what gets clicked, as in life."""
                for n in page.query_selector_all(sel)[nth:]:
                    q = n.bounding_box()
                    if q:
                        page.mouse.click(q["x"] + q["width"] / 2, q["y"] + q["height"] / 2)
                        return True
                return False

            for pid in FIGHTS:
                print(pid, flush=True)
                page.evaluate("async id=>{const q=await __t.api.startEncounter(id,'adventure',{key:'tuftling',kind:'encounter',marker:id});if(q.error)throw new Error(q.message||q.error);__t.closeModal();__t.enterBattle(q)}", pid)
                time.sleep(4)
                talk()
                page.wait_for_selector(".sk", timeout=60000)
                time.sleep(3)
                box = page.query_selector(".sk-rift input") or page.query_selector(".sk-play input")
                check(bool(box), "there is somewhere to type")
                if box:
                    q = box.bounding_box()
                    page.mouse.click(q["x"] + 20, q["y"] + q["height"] / 2)
                    page.keyboard.type("a b", delay=40)
                    check(box.input_value() == "a b", f"typing arrives, space and all: {box.input_value()!r}")
                    box.fill("")
                under = page.evaluate("""()=>[...document.querySelectorAll('.sk button')].filter(n=>{const r=n.getBoundingClientRect();if(!r.width||r.bottom>innerHeight||r.top<0||n.closest('.sk-play,.sk-kit')&&document.querySelector('.sk-rift'))return false;const e=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !(e&&(n===e||n.contains(e)))}).map(n=>n.innerText)""")
                check(not under, f"nothing is lying on a button: {under}")
                before = page.evaluate("document.querySelector('.sk').innerText")
                check(press(".sk-rift .sk-opts button") or press(".sk-play .sk-opts button"), "an answer can be clicked")
                time.sleep(5)
                check(page.evaluate("document.querySelector('.sk')?.innerText||''") != before, "and the fight moves on")
                page.evaluate("async()=>{await __t.api.retreat({}).catch(()=>0);__t.G.encounter=null;__t.show('world')}")
                time.sleep(2)

            print("the map", flush=True)
            page.evaluate("()=>{__t.G.overworld.wild.grace=99;document.activeElement?.blur()}")
            talk()
            start = page.evaluate("[__t.G.overworld.player.px,__t.G.overworld.player.py].join()")
            for key in ("d", "s", "a", "w"):
                page.keyboard.down(key)
                time.sleep(1.2)
                page.keyboard.up(key)
                if page.evaluate("[__t.G.overworld.player.px,__t.G.overworld.player.py].join()") != start:
                    break
            check(page.evaluate("[__t.G.overworld.player.px,__t.G.overworld.player.py].join()") != start, "the keys walk")
            check(not errors, f"no errors in the page: {errors[:3]}")
            b.close()
    finally:
        server.terminate()
    print("PLAYED" if not failed else f"{len(failed)} FAILED")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
