"""Stress test: 10 team devices + host remote over a LOCAL PeerJS server, playing a whole 6x5 board plus the final.
Covers what tests/e2e.py doesn't: the maximum team count, near-tie buzzes, random undo/penalties, dropped iPads, a board
refresh mid-clue, the connection service going down mid-game, and answers still being typed when time runs out.
Scores are checked against a separate tally kept in this file.   Run: python3 tests/stress.py [seed]"""
import os, sys, time, subprocess, socket, random
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "tests", "shots"); os.makedirs(SHOTS, exist_ok=True)
NM = os.environ.get("PEER_NODE_MODULES", os.path.join(os.path.dirname(ROOT), "peerserver", "node_modules"))
seed = int(sys.argv[1]) if len(sys.argv) > 1 else 7
R = random.Random(seed); fails = []; errors = []
def check(c, m):
    print(("  ok   " if c else "  FAIL ") + m, flush=True)
    if not c: fails.append(m)
def up(p):
    for _ in range(100):
        try: socket.create_connection(("127.0.0.1", p), 0.2).close(); return
        except OSError: time.sleep(0.1)
    sys.exit("port %d never opened" % p)
def relay():
    p = subprocess.Popen(["node", os.path.join(ROOT, "tests", "peer-test-server.js")], env=dict(os.environ, NODE_PATH=NM), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    up(9000); return p
N = 10
with socket.socket() as _s: _s.bind(("127.0.0.1", 0)); WEB = _s.getsockname()[1]   # a free port, so another app's test server can't answer instead
SET = "\n".join("%s | %d | %s clue number %d, with enough words in it to wrap on an iPad? | Answer %d%d" % (c, v, c, v, i, v)
    for i, c in enumerate(["Winter Wonderland", "Holiday Movies", "Video Games", "Emoji Movies", "Pop Culture", "Animal Kingdom"]) for v in (100, 200, 300, 400, 500)) + "\nFinal: Winter Games | | The final clue? | The United States"
NAMES = ["Snow Leopards", "Ice Breakers", "Frostbite", "Polar Express", "The Grinches", "Team Blizzard", "Sleigh Queens", "Yeti Squad", "Jingle Bell Rock", "Abominable Snowmen"]
peer = relay()
web = subprocess.Popen([sys.executable, "-m", "http.server", str(WEB), "--bind", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); up(WEB)
Q = "peerhost=127.0.0.1&peerport=9000"; BASE = "http://127.0.0.1:%d/index.html" % WEB
try:
    with sync_playwright() as pw:
        br = pw.chromium.launch(channel="chromium")
        def ctx(w, h, touch=False):
            c = br.new_context(viewport={"width": w, "height": h}, has_touch=touch)
            c.route("**://docs.google.com/**", lambda r: r.abort()); c.route("**://fonts.g*/**", lambda r: r.abort())
            p = c.new_page(); p.on("pageerror", lambda e: errors.append(str(e))); return p
        B = ctx(1920, 1080)
        B.goto(BASE + "?" + Q)
        B.evaluate("([s,n])=>{localStorage.setItem('rt_sets',JSON.stringify({Stress:s}));localStorage.setItem('rt_cfg',JSON.stringify({set:'Stress',nTeams:10,teams:n,dd:2,buzzSecs:120,answerSecs:120}))}", [SET, NAMES])
        B.reload(); B.wait_for_selector("#startBtn"); B.click("#startBtn"); B.wait_for_function("NETSTAT.s==='ready'", timeout=15000)
        code, key = B.evaluate("[ROOM.code,ROOM.key]")
        def join(i):
            t = ctx(820, 1180, True); t.goto(BASE + "?join=" + code + "&" + Q); t.wait_for_selector("[data-claim='%d']" % i, timeout=20000); t.click("[data-claim='%d']" % i); return t
        T = [join(i) for i in range(N)]
        ALL = "S.teams.every(function(_,i){return devCount(i)>=1})"
        B.wait_for_function(ALL, timeout=20000); check(True, "10 team devices joined")
        H = ctx(1024, 768, True); H.goto(BASE + "?host=" + code + "&key=" + key + "&" + Q); H.wait_for_selector(".hphase", timeout=15000)
        B.keyboard.press("Space"); B.wait_for_function("S.phase==='board'"); B.wait_for_timeout(400)
        B.screenshot(path=SHOTS + "/s1-board10.png")
        score = [0] * N
        def same(where):
            got = B.evaluate("S.teams.map(function(t){return t.score})")
            if got != score: check(False, "scores match the tally (%s): board %s, tally %s" % (where, got, score)); score[:] = got
        def buzz(i): T[i].evaluate("document.querySelector('#buzzer').dispatchEvent(new Event('touchstart',{cancelable:true,bubbles:true}))")
        done = undos = drops = 0
        while B.evaluate("remainingClues()") > 0:
            c, r = R.choice(B.evaluate("(function(){var o=[];S.cats.forEach(function(C,c){C.clues.forEach(function(x,r){if(!x.used)o.push([c,r])})});return o})()"))
            (B if R.random() < .5 else H).click("[data-pick='%d,%d']" % (c, r)); B.wait_for_function("S.cur!==null"); done += 1
            if B.evaluate("S.phase") == "dd-wager":
                t = B.evaluate("S.ddTeam"); mx = B.evaluate("ddMax(S.ddTeam)"); w = R.randint(0, mx)
                T[t].wait_for_selector("#wIn"); T[t].fill("#wIn", str(w)); T[t].click("#wGo"); B.wait_for_function("S.phase==='dd-clue'")
                ok = R.random() < .5; B.keyboard.press("c" if ok else "w"); B.wait_for_function("S.phase==='reveal'"); score[t] += w if ok else -w
            else:
                v = (r + 1) * 100; B.keyboard.press("Space"); B.wait_for_function("S.phase==='open'"); locked = []
                for _ in range(R.randint(0, 3)):
                    free = [i for i in range(N) if i not in locked]; who = R.sample(free, min(3, len(free)))
                    for i in who: T[i].wait_for_selector(".buzzer.go")
                    for i in who: buzz(i)
                    B.wait_for_function("S.phase==='answering'"); a = B.evaluate("S.answering")
                    if a not in who: check(False, "only a team that buzzed can answer")
                    if R.random() < .5:
                        H.click("text=✓ Correct") if R.random() < .5 else B.keyboard.press("c")
                        B.wait_for_function("S.phase==='reveal'"); score[a] += v
                        if R.random() < .3:
                            B.evaluate("act('undo')"); B.wait_for_function("S.phase==='answering'"); B.keyboard.press("w"); score[a] -= 2 * v; undos += 1; locked.append(a); B.wait_for_function("S.phase==='open'"); continue
                        break
                    B.keyboard.press("w"); score[a] -= v; locked.append(a); B.wait_for_function("S.phase==='open'")
                if B.evaluate("S.phase") == "open": B.keyboard.press("r")
                B.wait_for_function("S.phase==='reveal'")
            same("clue %d" % done)
            if done == 8:   # board refresh in the middle of a clue
                B.reload(); B.wait_for_function("S&&S.phase==='reveal'&&" + ALL, timeout=30000); same("after refresh"); check(True, "board refreshed mid-clue: same clue, scores and all 10 devices came back")
            if done in (5, 15, 24):
                i = R.randrange(N); T[i].context.close(); B.wait_for_function("devOffline(%d)" % i, timeout=15000); T[i] = join(i); B.wait_for_function("devCount(%d)>=1" % i); drops += 1
            if R.random() < .15: p = R.randrange(N); B.evaluate("act('penalty',[%d])" % p); score[p] -= 200
            B.evaluate("act('back')")
            if done == 12:   # the outside connection service drops out while the game is running
                peer.kill(); peer.wait(); B.wait_for_timeout(9000)
                n = B.evaluate("S.teams.filter(function(_,i){return devCount(i)>=1}).length")
                check(n == N, "connection service down for 9 s: devices already in the game stay connected (%d of 10)" % n)
                if n == N:
                    cc = B.evaluate("(function(){for(var c=0;c<6;c++)for(var r=0;r<5;r++)if(!S.cats[c].clues[r].used&&!S.cats[c].clues[r].dd)return [c,r]})()")
                    B.evaluate("([c,r])=>{act('pick',[c,r]);act('open')}", cc); T[3].wait_for_selector(".buzzer.go"); buzz(3); B.wait_for_function("S.answering===3", timeout=5000)
                    check(True, "a team can still buzz while the service is down"); B.evaluate("act('reveal');act('back')"); done += 1
                peer = relay()
                B.wait_for_function("NETSTAT.s==='ready'&&hostOnline()&&" + ALL, timeout=60000)
                x = join(0); B.wait_for_function("devCount(0)>=2", timeout=30000); x.context.close(); check(True, "when the service returns, new devices can join again")
        print("  info %d clues, %d undos, %d dropped devices" % (done, undos, drops)); check(True, "full 30-clue board played with 10 teams, scores match the separate tally" if not any("tally" in f for f in fails) else "board finished")
        # ---- a buzz in the last instant still counts
        B.evaluate("S.cats[0].clues[1].used=false;S.cats[0].clues[1].dd=false;S.phase='board';S.fin=null;act('pick',[0,1]);act('open')")
        T[2].wait_for_selector(".buzzer.go"); B.evaluate("collectBuzz(2,performance.now());S.timer.end=Date.now()-1;boardTick()"); B.wait_for_timeout(400)
        check(B.evaluate("S.phase==='answering'&&S.answering===2"), "a buzz that lands just before time runs out still counts"); B.evaluate("if(S.phase!=='reveal')act('reveal')")
        # ---- undo must not throw away things that have nothing to do with the undone action
        for i in range(N): score[i] = (i + 1) * 300; B.evaluate("([i,v])=>{S.teams[i].score=v}", [i, score[i]])
        B.evaluate("act('back')") if B.evaluate("S.phase") != "final-intro" else None
        if B.evaluate("S.phase") != "final-intro": B.evaluate("act('skipToFinal')")
        B.wait_for_function("S.phase==='final-intro'"); B.evaluate("act('penalty',[0]);act('rename',[4,'Renamed'])")
        T[1].wait_for_selector("#wIn"); T[1].fill("#wIn", "120"); B.evaluate("act('adj',[1,-200])"); T[1].wait_for_function("document.querySelector('#wIn').max==='400'")
        check(T[1].input_value("#wIn") == "120", "a score change while a team types its wager keeps the number (%s)" % T[1].input_value("#wIn")); B.evaluate("act('undo')")
        for i in range(N): T[i].wait_for_selector("#wIn"); T[i].fill("#wIn", "100"); T[i].click("#wGo")
        try: B.wait_for_function("S.teams.every(function(_,i){return S.fin.wagers[i]===100})", timeout=4000)
        except Exception: print("  WAGERS", B.evaluate("JSON.stringify([S.fin.wagers,S.teams.map(function(t){return t.score})])")); raise
        B.evaluate("act('undo')")
        check(B.evaluate("S.teams.every(function(_,i){return S.fin&&S.fin.wagers[i]===100})"), "undoing a penalty keeps wagers sent after it")
        check(B.evaluate("S.teams[4].name") == "Renamed", "undo keeps a team's new name"); check(B.evaluate("S.teams[0].score") == 300, "undo gives the penalty back")
        B.evaluate("S.teams.forEach(function(_,i){S.fin.wagers[i]=100});save()"); B.screenshot(path=SHOTS + "/s2-final10.png")
        B.evaluate("act('finalClue')")
        for i in range(N): T[i].wait_for_selector("#fAns")
        for i in range(N - 1): T[i].fill("#fAns", "Norway" if i % 2 else "USA")
        for i in range(N - 3): T[i].click("#fGo")          # teams 8 and 9 typed but never tapped Submit; team 10 typed nothing
        B.wait_for_function("Object.keys(S.fin.answers).length>=7"); B.wait_for_timeout(1500)
        check(B.evaluate("S.teams.filter(function(_,i){return !!S.fin.answers[i]}).length") == 7, "a typed, unsent answer isn't counted as submitted")
        B.evaluate("S.timer.end=Date.now()-1"); B.wait_for_function("S.phase==='final-judge'")
        a = B.evaluate("[S.fin.answers[7],S.fin.answers[8],S.fin.answers[9]||'']"); check(a == ["Norway", "USA", ""], "answers still being typed when time runs out are kept (%s)" % a)
        B.screenshot(path=SHOTS + "/s3-judge10.png")
        for i in range(N): B.evaluate("([i,ok])=>act('finalJudge',[i,ok])", [i, i % 2 == 0]); score[i] += 100 if i % 2 == 0 else -100
        same("final"); B.evaluate("act('finish')"); B.wait_for_selector(".podium"); B.evaluate("act('undo');act('finish')")
        check(B.evaluate("historyList().length") == 1, "results reopened with Undo are saved once, not twice")
        B.evaluate("act('adj',[0,5000])"); check(B.evaluate("historyList()[0].teams[0].score") == score[0] + 5000, "a score fixed on the results screen is fixed in the saved results too")
        B.wait_for_timeout(1500); B.screenshot(path=SHOTS + "/s4-end10.png")
        for w, h in ((1920, 1080), (1366, 768)):
            B.set_viewport_size({"width": w, "height": h}); B.wait_for_timeout(300)
            check(B.evaluate("(function(){var m=document.querySelector('.main').getBoundingClientRect();return Array.prototype.every.call(document.querySelectorAll('.podname,.podblock,.rank li,.wintitle'),function(e){var r=e.getBoundingClientRect();return r.top>=m.top-1&&r.bottom<=m.bottom+1&&e.scrollWidth<=e.clientWidth+1})})()"), "results screen: nothing cut off with 10 teams at %dx%d" % (w, h))
        B.screenshot(path=SHOTS + "/s5-end-small.png"); br.close()
except Exception:
    try: print('  STATE', B.evaluate("JSON.stringify({p:S.phase,cur:S.cur,locked:S.locked,ans:S.answering,ctl:S.control,dd:S.ddTeam,left:remainingClues(),net:NETSTAT,t:S.timer,modal:document.querySelector('#modalRoot').innerText.slice(0,80),dev:S.teams.map(function(_,i){return devCount(i)}),host:hostOnline()})"))
    except Exception as e: print(e)
    raise
finally:
    peer.kill(); web.terminate()
check(not errors, "no page errors " + " | ".join(errors[:4])); print("\nseed %d: %d failure(s)" % (seed, len(fails))); sys.exit(1 if fails else 0)
