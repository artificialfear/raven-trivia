"""Checks for the 1.2.3 fixes, over a LOCAL PeerJS server:
- a device whose first hello is missed keeps its connection and says hello again (no redial loop)
- stray buzzes: board taps, number keys and host-remote buzzes only count for a team with no iPad
- a tablet's pretend mouse click right after a touch can't buzz; the Buzz log says where each buzz came from
- the results screen animates once and isn't rebuilt by device connection changes
Run: python3 tests/fixes.py"""
import os, sys, time, subprocess, socket
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "tests", "shots"); os.makedirs(SHOTS, exist_ok=True)
NM = os.environ.get("PEER_NODE_MODULES", os.path.join(os.path.dirname(ROOT), "peerserver", "node_modules"))
fails = []; errors = []
def check(c, m):
    print(("  ok   " if c else "  FAIL ") + m, flush=True)
    if not c: fails.append(m)
def up(p):
    for _ in range(100):
        try: socket.create_connection(("127.0.0.1", p), 0.2).close(); return
        except OSError: time.sleep(0.1)
    sys.exit("port %d never opened" % p)
peer = subprocess.Popen(["node", os.path.join(ROOT, "tests", "peer-test-server.js")], env=dict(os.environ, NODE_PATH=NM), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); up(9000)
with socket.socket() as _s: _s.bind(("127.0.0.1", 0)); WEB = _s.getsockname()[1]
web = subprocess.Popen([sys.executable, "-m", "http.server", str(WEB), "--bind", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); up(WEB)
Q = "peerhost=127.0.0.1&peerport=9000"; BASE = "http://127.0.0.1:%d/index.html" % WEB
SET = "\n".join("Cat %d | %d | Clue %d %d? | Ans %d %d" % (c, v, c, v, c, v) for c in range(1, 4) for v in (100, 200, 300)) + "\nFinal: Last | | Final clue? | Final answer"
try:
    with sync_playwright() as pw:
        br = pw.chromium.launch(channel="chromium")
        def ctx(w, h, touch=False):
            c = br.new_context(viewport={"width": w, "height": h}, has_touch=touch)
            c.route("**://docs.google.com/**", lambda r: r.abort())
            p = c.new_page(); p.on("pageerror", lambda e: errors.append(str(e))); return p
        B = ctx(1366, 768)
        B.goto(BASE + "?" + Q)
        B.evaluate("(s)=>{localStorage.setItem('rt_sets',JSON.stringify({Fix:s}));localStorage.setItem('rt_cfg',JSON.stringify({set:'Fix',nTeams:3,teams:['Alpha','Bravo','Charlie'],dd:0,buzzSecs:120,answerSecs:120}))}", SET)
        B.reload(); B.wait_for_selector("#startBtn"); B.click("#startBtn"); B.wait_for_function("NETSTAT.s==='ready'", timeout=15000)
        code, key = B.evaluate("[ROOM.code,ROOM.key]")

        print("connection: a missed hello")
        # the board ignores hellos for 5 s (like a first message that never arrived); the device must not give up and redial
        B.evaluate("window.DROP_HELLO_UNTIL=Date.now()+5000; window._hm=handleMsg; handleMsg=function(c,d){ if(d&&d.type==='hello'&&Date.now()<DROP_HELLO_UNTIL) return; return _hm(c,d); }")
        A = ctx(820, 1180, True); A.goto(BASE + "?join=" + code + "&" + Q)
        A.wait_for_selector("[data-claim='0']", timeout=20000)
        check(A.evaluate("document.querySelector('#tfoot').textContent.indexOf('Connected')>=0"), "the device got the game after its first hellos were missed")
        check(B.evaluate("PEERS.length") == 1, "...over its first connection (no redial): board has %d connection(s)" % B.evaluate("PEERS.length"))
        B.evaluate("handleMsg=_hm")
        A.click("[data-claim='0']")
        Bv = ctx(820, 1180, True); Bv.goto(BASE + "?join=" + code + "&" + Q); Bv.wait_for_selector("[data-claim='1']", timeout=20000); Bv.click("[data-claim='1']")
        B.wait_for_function("devCount(0)===1 && devCount(1)===1", timeout=10000)
        # a connection that opens LATE (more than 6 s after dialing) is kept, not dropped right away
        A.evaluate("window._t0=Date.now()")
        A.wait_for_timeout(9000)
        check(B.evaluate("PEERS.filter(function(p){return p.team===0}).length") == 1 and A.evaluate("document.querySelector('#tfoot').textContent.indexOf('Connected')>=0"), "a connected device stays on the same connection")

        print("stray buzzes")
        H = ctx(1024, 768, True); H.goto(BASE + "?host=" + code + "&key=" + key + "&" + Q); H.wait_for_selector(".hphase", timeout=15000)
        B.keyboard.press("Space"); B.wait_for_function("S.phase==='board'")
        B.evaluate("act('pick',[0,0]); act('open')"); B.wait_for_function("S.phase==='open'")
        B.wait_for_timeout(300)
        B.click(".team[data-team='0']")   # Alpha has an iPad: a tap on its card must not buzz
        B.wait_for_timeout(400)
        check(B.evaluate("S.phase") == "open", "a tap on the board for a team WITH an iPad doesn't buzz it")
        check(B.evaluate("!!document.querySelector('#modalRoot').children.length"), "...it opens that team's menu instead")
        B.evaluate("closeModal()")
        B.keyboard.press("1"); B.wait_for_timeout(400)
        check(B.evaluate("S.phase") == "open", "key 1 doesn't buzz a team that has an iPad")
        H.wait_for_selector("[data-hb='2']")
        check(H.evaluate("!document.querySelector('[data-hb=\"0\"]') && !document.querySelector('[data-hb=\"1\"]')"), "the host remote only offers Buzz for the team with no iPad")
        # a tablet's pretend mouse click right after a touch somewhere else can't buzz
        A.wait_for_selector(".buzzer.go")
        A.evaluate("document.querySelector('#thead').dispatchEvent(new Event('touchstart',{bubbles:true})); document.querySelector('#buzzer').dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true}))")
        A.wait_for_timeout(500)
        check(B.evaluate("S.phase") == "open", "a pretend mouse click right after a touch doesn't buzz")
        # on a touch screen, keyboard keys and trackpad clicks never buzz (keyboard cases were buzzing by themselves)
        A.wait_for_timeout(1100)
        A.keyboard.press("Space"); A.wait_for_timeout(400)
        check(B.evaluate("S.phase") == "open", "the space bar on an iPad doesn't buzz")
        A.wait_for_timeout(2100)
        A.evaluate("document.querySelector('#buzzer').dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true}))"); A.wait_for_timeout(400)
        check(B.evaluate("S.phase") == "open", "a trackpad/mouse click on an iPad doesn't buzz")
        check(B.evaluate("BUZZLOG.some(function(b){return b.what==='ignored by the iPad' && /keyboard key/.test(b.dev)})"), "the Buzz log shows the iPad ignored a keyboard key")
        # a touch on the square corner outside the round button doesn't buzz
        r = A.evaluate("(function(){var r=document.querySelector('#buzzer').getBoundingClientRect();return [r.left,r.top,r.width]})()")
        A.touchscreen.tap(r[0] + 4, r[1] + 4); A.wait_for_timeout(400)
        check(B.evaluate("S.phase") == "open", "a touch in the corner outside the round button doesn't buzz")
        # a real finger tap does
        A.tap("#buzzer")
        B.wait_for_function("S.phase==='answering'", timeout=5000)
        check(B.evaluate("S.answering") == 0 and B.evaluate("S.buzzes[0].src") == "ipad", "a real tap on the iPad buzzes in")
        check(B.evaluate("BUZZLOG[0].dev.indexOf('touch')===0"), "the Buzz log records the finger touch: " + B.evaluate("BUZZLOG[0].dev"))
        B.evaluate("act('wrong')"); B.wait_for_function("S.phase==='open'")
        B.click(".team[data-team='2']")   # Charlie has no iPad: a tap buzzes it
        B.wait_for_function("S.phase==='answering'", timeout=5000)
        check(B.evaluate("S.answering") == 2, "a tap on the board buzzes in a team with no iPad")
        check("from a tap on the board" in B.inner_text(".status.who"), "the board says the buzz came from a tap on the board")
        B.evaluate("openBuzzLog()"); B.wait_for_timeout(200)
        log = B.inner_text(".blog")
        check("their iPad" in log and "a tap on the board" in log, "the Buzz log lists where each buzz came from")
        B.screenshot(path=SHOTS + "/fix-buzzlog.png"); B.evaluate("closeModal()")
        B.evaluate("act('correct'); act('back')")

        print("results screen")
        B.evaluate("S.cats.forEach(function(C){C.clues.forEach(function(x){x.used=true})}); S.final=null; act('reveal'); S.phase='reveal'; act('back')")
        B.wait_for_function("S.phase==='end'")
        check(B.evaluate("document.querySelector('.endbox').classList.contains('anim')"), "the podium rises when the results first appear")
        check(B.evaluate("getComputedStyle(document.querySelector('.scores')).display") == "none", "the bottom scoreboard is hidden on the results screen")
        B.evaluate("window._endEl=document.querySelector('.endbox')")
        Bv.close(); B.wait_for_timeout(7000)   # a device leaves: before, this redrew the results and replayed the animation
        check(B.evaluate("document.querySelector('.endbox')===window._endEl"), "a device leaving doesn't redraw the results screen")
        B.evaluate("renderGame()")
        check(not B.evaluate("document.querySelector('.endbox').classList.contains('anim')"), "a later redraw doesn't replay the podium animation")
        B.click(".pod[data-team='2']"); B.wait_for_timeout(200)
        check(B.evaluate("!!document.querySelector('#modalRoot').children.length"), "tapping a podium spot opens that team's menu (to fix a score)")
        B.evaluate("closeModal()")
        B.wait_for_timeout(5000); B.screenshot(path=SHOTS + "/fix-podium.png")
        check(not errors, "no page errors" + ("" if not errors else ": " + "; ".join(errors[:3])))
        br.close()
finally:
    web.terminate(); peer.terminate()
print("\n%d failure(s)" % len(fails))
sys.exit(1 if fails else 0)
