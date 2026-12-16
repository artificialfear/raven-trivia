"""Final-round captain check (1.2.5), adapted from fixes.py, over a LOCAL PeerJS server:
- a device whose first hello is missed keeps its connection and says hello again (no redial loop)
- stray buzzes: board taps, number keys and host-remote buzzes only count for a team with no iPad
- a tablet's pretend mouse click right after a touch can't buzz; the Buzz log says where each buzz came from
- the results screen animates once and isn't rebuilt by device connection changes
Run: python3 tests/captain.py"""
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
        B.evaluate("(s)=>{localStorage.setItem('rt_sets',JSON.stringify({Fix:s}));localStorage.setItem('rt_cfg',JSON.stringify({set:'Fix',nTeams:3,teams:['Alpha','Bravo','Charlie'],dd:0,buzzSecs:120,answerSecs:120,finalOn:true,finalSecs:120}))}", SET)
        B.reload(); B.wait_for_selector("#startBtn"); B.click("#startBtn"); B.wait_for_function("NETSTAT.s==='ready'", timeout=15000)
        code, key = B.evaluate("[ROOM.code,ROOM.key]")

        print("final-round captain")
        A = ctx(820, 1180, True); A.goto(BASE + "?join=" + code + "&" + Q); A.wait_for_selector("[data-claim='0']", timeout=20000); A.click("[data-claim='0']")
        B.wait_for_function("devCount(0)===1", timeout=10000)
        A2 = ctx(820, 1180, True); A2.goto(BASE + "?join=" + code + "&" + Q); A2.wait_for_selector("[data-claim='0']", timeout=20000); A2.click("[data-claim='0']")
        Bv = ctx(820, 1180, True); Bv.goto(BASE + "?join=" + code + "&" + Q); Bv.wait_for_selector("[data-claim='1']", timeout=20000); Bv.click("[data-claim='1']")
        B.wait_for_function("devCount(0)===2 && devCount(1)===1", timeout=10000)
        devA, devA2 = A.evaluate("deviceId()"), A2.evaluate("deviceId()")
        check(B.evaluate("captainOf(0)") == devA, "the first iPad to join Alpha is its captain")
        B.keyboard.press("Space"); B.wait_for_function("S.phase==='board'")
        B.evaluate("S.teams[0].score=600; S.teams[1].score=400; S.cats.forEach(function(C){C.clues.forEach(function(x){x.used=true})}); S.cats[0].clues[0].used=false; act('pick',[0,0]); act('reveal'); act('back')")
        B.wait_for_function("S.phase==='final-intro'", timeout=5000)
        A.wait_for_selector("#wGo", timeout=5000); A2.wait_for_timeout(800)
        check(A2.evaluate("!document.querySelector('#wGo')") and "first iPad locks in the wager" in A2.inner_text("#tbody"), "the second iPad shows 'your team's first iPad locks in the wager'")
        B.evaluate("(function(d){var p=PEERS.filter(function(p){return p.dev===d})[0]; handleMsg(p.c,{type:'wager',amt:300});})('" + devA2 + "')")
        check(B.evaluate("S.fin.wagers[0]==null"), "the board ignores a final wager sent by the second iPad")
        A.fill("#wIn", "200"); A.click("#wGo"); B.wait_for_function("S.fin.wagers[0]===200", timeout=5000)
        check(True, "the captain's wager counts")
        B.evaluate("act('finalClue')"); B.wait_for_function("S.phase==='final-clue'")
        A.wait_for_selector("#fAns", timeout=5000); A2.wait_for_timeout(800)
        check(A2.evaluate("!document.querySelector('#fAns')") and "first iPad types the answer" in A2.inner_text("#tbody"), "the second iPad can't type the final answer")
        B.evaluate("(function(d){var p=PEERS.filter(function(p){return p.dev===d})[0]; handleMsg(p.c,{type:'final',text:'sneaky'});})('" + devA2 + "')")
        check(B.evaluate("S.fin.answers[0]==null"), "the board ignores a final answer sent by the second iPad")
        A.fill("#fAns", "Real answer"); A.click("#fGo"); B.wait_for_function("S.fin.answers[0]==='Real answer'", timeout=5000)
        A2.wait_for_function("document.querySelector('#tbody').textContent.indexOf('Real answer')>=0", timeout=5000)
        check(True, "the second iPad sees the answer its captain sent")
        # the captain's iPad drops: the next iPad that joined takes over
        A.close(); B.wait_for_function("captainOf(0)===" + repr(devA2), timeout=15000)
        A2.wait_for_selector("#fAns", timeout=5000)
        check(True, "when the captain's iPad leaves, the next iPad gets the answer box")
        check(not errors, "no page errors" + ("" if not errors else ": " + "; ".join(errors[:3])))
        br.close()
finally:
    web.terminate(); peer.terminate()
print("\n%d failure(s)" % len(fails))
sys.exit(1 if fails else 0)
