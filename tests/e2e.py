"""End-to-end test: a board, three team iPads and a host remote play a whole game over a LOCAL PeerJS server.
Needs: pip playwright; node with `peer` and `express` installed where PEER_NODE_MODULES points (default ../peerserver/node_modules).
Run:  python3 tests/e2e.py        Screenshots go to tests/shots/."""
import os, sys, time, subprocess, json, socket
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "tests", "shots"); os.makedirs(SHOTS, exist_ok=True)
NODE_MODULES = os.environ.get("PEER_NODE_MODULES", os.path.join(os.path.dirname(ROOT), "peerserver", "node_modules"))
fails = []
def check(cond, msg):
    print(("  ok   " if cond else "  FAIL ") + msg)
    if not cond: fails.append(msg)
def wait_port(p):
    for _ in range(100):
        try: socket.create_connection(("127.0.0.1", p), 0.2).close(); return
        except OSError: time.sleep(0.1)
    sys.exit("port %d never opened" % p)

env = dict(os.environ, NODE_PATH=NODE_MODULES)
peer = subprocess.Popen(["node", os.path.join(ROOT, "tests", "peer-test-server.js")], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
web = subprocess.Popen([sys.executable, "-m", "http.server", "8765", "--bind", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
wait_port(9000); wait_port(8765)
Q = "peerhost=127.0.0.1&peerport=9000"
BASE = "http://127.0.0.1:8765/index.html"
errors = []

try:
    with sync_playwright() as pw:
        br = pw.chromium.launch(channel="chromium")
        def ctx(w, h, touch=False):
            c = br.new_context(viewport={"width": w, "height": h}, has_touch=touch)
            p = c.new_page()
            p.on("response", lambda r: errors.append("404 " + r.url) if r.status == 404 else None)
            p.on("pageerror", lambda e, p=p: errors.append(str(e)))
            p.on("console", lambda m: errors.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)
            return p
        board = ctx(1366, 768)
        board.goto(BASE + "?" + Q); board.wait_for_selector("#startBtn")
        board.click("#tMinus")   # 3 teams
        board.fill("[data-tn='0']", "Trumpets"); board.fill("[data-tn='1']", "Clarinets"); board.fill("[data-tn='2']", "Percussion")
        board.select_option("#optPick", "correct")   # main flow uses the TV-show rule; "turns" is checked below
        check(board.query_selector("text=Join as a team") is None and board.query_selector(".studentjoin a") is not None, "setup: student join link is at the bottom, not the top")
        board.screenshot(path=SHOTS + "/01-setup.png")
        board.click("#startBtn")
        board.wait_for_function("NETSTAT.s==='ready'", timeout=15000)
        board.screenshot(path=SHOTS + "/02-lobby.png")
        code = board.evaluate("ROOM.code"); key = board.evaluate("ROOM.key")
        check(board.evaluate("S.phase") == "lobby", "game starts in the lobby")

        teams = []
        for i in range(3):
            t = ctx(820, 1180, touch=True)
            t.goto(BASE + "?join=" + code + "&" + Q)
            t.wait_for_selector("[data-claim='%d']" % i, timeout=15000)
            if i == 0: t.screenshot(path=SHOTS + "/03-team-pick.png")
            t.click("[data-claim='%d']" % i)
            teams.append(t)
        board.wait_for_function("devCount(0)===1 && devCount(1)===1 && devCount(2)===1", timeout=10000)
        check(True, "three team devices joined their teams")
        # teams can't rename themselves: no name box on the iPad, and a rename message is ignored
        teams[2].wait_for_selector(".tmsg")
        check(teams[2].query_selector("#rnIn") is None, "no team-name box on the team iPad")
        board.evaluate("handleMsg(PEERS.filter(function(p){return p.team===2})[0].c, {type:'rename', name:'Hacked'})")
        print("  info team 3 name after a device rename attempt:", board.evaluate("S.teams[2].name"), "| peers on team 3:", board.evaluate("PEERS.filter(function(p){return p.team===2}).length"))
        check(board.evaluate("S.teams[2].name") == "Percussion", "a rename sent from a team device is ignored")
        board.evaluate("act('rename',[2,'Drum Line'])")
        board.wait_for_function("S.teams[2].name==='Drum Line'", timeout=5000)
        check(True, "the teacher can still rename a team from the board")
        board.screenshot(path=SHOTS + "/04-lobby-joined.png")

        host = ctx(1024, 768, touch=True)
        host.goto(BASE + "?host=" + code + "&key=" + key + "&" + Q)
        host.wait_for_selector(".hphase", timeout=15000)
        bad = ctx(800, 600)
        bad.goto(BASE + "?host=" + code + "&key=WRONGKEY&" + Q)
        bad.wait_for_function("document.body.innerText.indexOf('out of date')>=0", timeout=15000)
        check(True, "a host link with the wrong key is refused")

        board.keyboard.press("Space")   # start the game
        board.wait_for_function("S.phase==='board'")
        board.evaluate("S.control=0; save()")
        board.screenshot(path=SHOTS + "/05-board.png")

        # heartbeats: every device has a measured round trip
        board.wait_for_function("PEERS.filter(function(p){return p.role}).every(function(p){return p.rtts.length>=1})", timeout=10000)
        check(True, "heartbeat measures each device's round trip")
        # a picture on the first normal clue
        # a normal (non Daily Double) clue
        cr = board.evaluate("(function(){for(var c=0;c<S.cats.length;c++)for(var r=1;r<S.cats[c].clues.length;r++)if(!S.cats[c].clues[r].dd)return [c,r];})()")
        board.evaluate("([c,r])=>{S.cats[c].clues[r].img='http://127.0.0.1:8765/tests/pic.png'; save()}", cr)
        board.click("[data-pick='%d,%d']" % tuple(cr))
        board.wait_for_function("S.phase==='reading'")
        for t in teams: t.wait_for_selector(".buzzer.wait")
        teams[0].tap("#buzzer")   # too early: short lockout
        teams[0].wait_for_selector(".buzzer.early")
        teams[0].screenshot(path=SHOTS + "/06-team-too-early.png")
        board.wait_for_function("document.querySelector('.cluebox .cimg') && document.querySelector('.cluebox .cimg').naturalWidth>0", timeout=5000)
        check(True, "picture clue shows on the board")
        teams[1].wait_for_function("document.querySelector('.tpic') && document.querySelector('.tpic').naturalWidth>0", timeout=5000)
        check(True, "picture clue shows on the team iPad")
        board.screenshot(path=SHOTS + "/07-clue-reading.png")
        board.keyboard.press("Space")   # open buzzers
        board.wait_for_function("S.phase==='open'")
        teams[1].wait_for_selector(".buzzer.go")
        teams[1].screenshot(path=SHOTS + "/08-team-buzz-open.png")
        teams[0].tap("#buzzer")         # still locked out from buzzing early -> ignored
        teams[1].tap("#buzzer"); teams[2].dispatch_event("#buzzer", "touchstart")   # a near-simultaneous second buzz
        board.wait_for_selector(".flash")
        board.screenshot(path=SHOTS + "/10b-board-buzz-flash.png")
        board.wait_for_function("S.phase==='answering'")
        time.sleep(0.4)
        check(board.evaluate("S.answering") == 1, "first buzz wins (team 2), early buzzer was locked out")
        print("  info buzz order recorded:", board.evaluate("JSON.stringify(S.buzzes)"))
        teams[1].wait_for_selector(".buzzer.you"); teams[1].screenshot(path=SHOTS + "/09-team-youre-in.png")
        teams[2].wait_for_selector(".buzzer.other"); teams[2].screenshot(path=SHOTS + "/10-team-other-buzzed.png")
        board.screenshot(path=SHOTS + "/11-board-answering.png")
        host.wait_for_selector(".hwho"); host.screenshot(path=SHOTS + "/12-host-answering.png")
        v = board.evaluate("curClue().v")
        host.click("text=✗ Wrong")       # judged from the host remote
        board.wait_for_function("S.phase==='open'")
        check(board.evaluate("S.teams[1].score") == -v, "wrong answer subtracts the clue value")
        teams[1].wait_for_selector(".buzzer.locked")
        teams[1].dispatch_event("#buzzer", "touchstart")
        time.sleep(0.3)
        check(board.evaluate("S.phase") == "open", "a locked-out team can't buzz again")
        teams[2].wait_for_selector(".buzzer.go"); teams[2].tap("#buzzer")
        board.wait_for_function("S.phase==='answering' && S.answering===2")
        board.keyboard.press("c")
        board.wait_for_function("S.phase==='reveal'")
        check(board.evaluate("S.teams[2].score") == v and board.evaluate("S.control") == 2, "correct answer scores and takes control")
        board.screenshot(path=SHOTS + "/13-board-reveal.png")
        teams[2].wait_for_selector(".tbiganswer")
        check(teams[2].inner_text(".tbiganswer div").strip() == board.evaluate("curClue().a").strip(), "the answer shows big on the iPads after the clue")
        teams[2].screenshot(path=SHOTS + "/14-team-correct.png")
        board.keyboard.press("Space")
        board.wait_for_function("S.phase==='board'")

        # undo the last correct answer, then redo it by judging again
        board.evaluate("act('undo')")
        check(board.evaluate("S.phase") == "answering" and board.evaluate("S.teams[2].score") == 0, "undo reverses the last judgment")
        board.keyboard.press("c"); board.wait_for_function("S.phase==='reveal'"); board.keyboard.press("Space")

        # Daily Double, wagered from the team's iPad
        dd = board.evaluate("(function(){for(var c=0;c<S.cats.length;c++)for(var r=0;r<S.cats[c].clues.length;r++)if(S.cats[c].clues[r].dd&&!S.cats[c].clues[r].used)return [c,r];})()")
        check(dd is not None, "a Daily Double was placed on the board")
        board.click("[data-pick='%d,%d']" % tuple(dd))
        board.wait_for_function("S.phase==='dd-wager'")
        board.screenshot(path=SHOTS + "/15-board-daily-double.png")
        teams[2].wait_for_selector("#wIn")
        mx = board.evaluate("ddMax(2)")
        teams[2].screenshot(path=SHOTS + "/16-team-dd-wager.png")
        teams[2].fill("#wIn", str(mx + 5000)); teams[2].click("#wGo")   # over the max -> capped
        board.wait_for_function("S.phase==='dd-clue'")
        check(board.evaluate("S.wager") == mx, "Daily Double wager is capped at the allowed maximum")
        before = board.evaluate("S.teams[2].score")
        board.screenshot(path=SHOTS + "/17-board-dd-clue.png")
        board.keyboard.press("w")
        board.wait_for_function("S.phase==='reveal'")
        check(board.evaluate("S.teams[2].score") == before - mx, "missed Daily Double loses the wager")
        board.keyboard.press("Space")

        # audience-help penalty from the host remote (and undo)
        before0 = board.evaluate("S.teams[0].score")
        host.wait_for_selector("[data-pen='0']"); host.click("[data-pen='0']")
        board.wait_for_function("S.teams[0].score===%d" % (before0 - 200), timeout=5000)
        board.wait_for_selector(".flash.penalty"); board.screenshot(path=SHOTS + "/17a-board-penalty.png")
        teams[0].wait_for_function("document.body.innerText.indexOf('Penalty')>=0", timeout=5000)
        check(True, "host remote penalty takes 200 points, flashes on the board and warns the team's iPad")
        board.evaluate("act('undo')")
        check(board.evaluate("S.teams[0].score") == before0, "undo gives the penalty back")
        # fairness: a buzz that ARRIVES later but was PRESSED earlier wins
        board.evaluate("S.cats.forEach(function(C){C.clues.forEach(function(x){x.dd=false})}); save()")
        cr2 = board.evaluate("(function(){for(var c=0;c<S.cats.length;c++)for(var r=0;r<S.cats[c].clues.length;r++)if(!S.cats[c].clues[r].used)return [c,r];})()")
        board.evaluate("([c,r])=>{act('pick',[c,r]); act('open')}", cr2)
        board.evaluate("(function(){var now=performance.now(); collectBuzz(0, now); collectBuzz(2, now-80);})()")
        board.wait_for_function("S.phase==='answering'")
        check(board.evaluate("S.answering") == 2, "latency compensation: the earlier press wins even though it arrived second")
        check(board.evaluate("S.buzzes.length") == 2 and abs(board.evaluate("S.buzzes[1].ms") - 80) <= 2, "the other buzz is listed 0.08 s behind")
        board.evaluate("act('reveal'); act('back')")
        # a dropped iPad shows as offline on its card
        teams[1].close()
        board.wait_for_function("devOffline(1)", timeout=12000)
        board.wait_for_selector(".team[data-team='1'] .offdev")
        check(True, "a team whose iPad drops shows 'offline'")
        t1 = ctx(820, 1180, touch=True); t1.goto(BASE + "?join=" + code + "&" + Q)
        t1.wait_for_selector("[data-claim='1']", timeout=15000); t1.click("[data-claim='1']")
        board.wait_for_function("devCount(1)===1", timeout=15000); teams[1] = t1
        check(True, "the iPad rejoins its team after reopening the page")
        # finish-by time: 4 minutes left -> wrap-up warning and a final-round button
        board.evaluate("S.endAt=Date.now()+4*60000; S.endWarned=false; save()")
        board.wait_for_function("S.endWarned===true", timeout=3000)
        check(any(b["a"] == "skipToFinal" for b in board.evaluate("controls().btns")), "finish-by time offers the final round when time is short")
        board.screenshot(path=SHOTS + "/17b-board-finish-warning.png")
        # winter theme
        board.evaluate("S.theme='winter'; save()")
        board.wait_for_selector("#snow i")
        teams[0].wait_for_selector("#snow i", timeout=5000)
        check(True, "winter theme shows snow on the board and the iPads")
        board.screenshot(path=SHOTS + "/17c-board-winter.png")
        teams[0].screenshot(path=SHOTS + "/17d-team-winter.png")
        board.evaluate("S.theme='classic'; S.endAt=null; save()")
        # "teams take turns": the pick moves on after every clue, even when nobody gets it
        board.evaluate("S.opts.pickRule='turns'; S.control=0; S.cats.forEach(function(C){C.clues.forEach(function(x){x.dd=false})}); save()")
        nxt = board.evaluate("(function(){for(var c=0;c<S.cats.length;c++)for(var r=0;r<S.cats[c].clues.length;r++)if(!S.cats[c].clues[r].used)return [c,r];})()")
        board.evaluate("([c,r])=>{act('pick',[c,r]); act('open'); act('buzz',0); act('wrong'); act('reveal'); act('back')}", nxt)
        check(board.evaluate("S.control") == 1, "take turns: after a missed clue the pick moves from Team 1 to Team 2")
        nxt = board.evaluate("(function(){for(var c=0;c<S.cats.length;c++)for(var r=0;r<S.cats[c].clues.length;r++)if(!S.cats[c].clues[r].used)return [c,r];})()")
        board.evaluate("([c,r])=>{act('pick',[c,r]); act('open'); act('buzz',2); act('correct'); act('back')}", nxt)
        check(board.evaluate("S.control") == 2, "take turns: a correct answer by Team 3 doesn't jump the order (Team 2 -> Team 3 by turn)")
        board.evaluate("S.opts.pickRule='correct'; save()")
        # final round
        board.evaluate("S.teams[0].score=1000; S.teams[1].score=-200; S.teams[2].score=600; save()")
        board.evaluate("act('skipToFinal')")
        board.wait_for_function("S.phase==='final-intro'")
        check(board.evaluate("S.fin.wagers[1]") == 0, "a team at zero or below is locked to a 0 wager")
        teams[0].wait_for_selector("#wIn"); teams[0].fill("#wIn", "800"); teams[0].click("#wGo")
        teams[2].wait_for_selector("#wIn"); teams[2].fill("#wIn", "600"); teams[2].click("#wGo")
        board.wait_for_function("S.fin.wagers[0]===800 && S.fin.wagers[2]===600")
        board.screenshot(path=SHOTS + "/18-board-final-intro.png")
        teams[0].screenshot(path=SHOTS + "/19-team-final-wager.png")
        board.keyboard.press("Space")
        board.wait_for_function("S.phase==='final-clue'")
        check(board.evaluate("LOOP_NAME") == "think", "think music plays during the final clue")
        for i, ans in ((0, "Beethoven"), (1, "Mozart"), (2, "Ludwig van Beethoven")):
            teams[i].wait_for_selector("#fAns"); teams[i].fill("#fAns", ans); teams[i].click("#fGo")
        board.wait_for_function("Object.keys(S.fin.answers).length===3")
        teams[0].screenshot(path=SHOTS + "/20-team-final-answer.png")
        board.screenshot(path=SHOTS + "/21-board-final-clue.png")
        host.screenshot(path=SHOTS + "/22-host-final.png")
        board.keyboard.press("l")
        board.wait_for_function("S.phase==='final-judge'")
        check(board.evaluate("S.fin.order") == [1, 2, 0], "final answers are judged lowest score first")
        for ok in (False, True, True):
            board.keyboard.press("Space"); time.sleep(0.1)
            board.keyboard.press("c" if ok else "w"); time.sleep(0.1)
        board.keyboard.press("a")
        board.screenshot(path=SHOTS + "/23-board-final-judged.png")
        check(board.evaluate("[S.teams[0].score,S.teams[1].score,S.teams[2].score]") == [1800, -200, 1200], "final wagers scored correctly")
        board.keyboard.press("Space")
        board.wait_for_function("S.phase==='end'")
        board.wait_for_selector("canvas.confetti"); board.wait_for_selector(".podium .pod.p1")
        hist = board.evaluate("historyList()")
        check(len(hist) == 1 and [t["score"] for t in hist[0]["teams"]] == [1800, 1200, -200], "the finished game is saved to results history")
        check(len(board.evaluate("historyCSV(historyList())").strip().split("\r\n")) == 4, "results download as a spreadsheet (header + one row per team)")
        check(board.evaluate("LOOP_NAME") == "", "think music stops after the final")
        check(True, "winner screen has a podium and confetti")
        board.wait_for_timeout(1300)
        board.screenshot(path=SHOTS + "/24-board-end.png")
        teams[0].wait_for_function("document.body.innerText.indexOf('YOU WON')>=0", timeout=5000)
        teams[0].screenshot(path=SHOTS + "/25-team-won.png")
        check(True, "winner's device shows YOU WON")

        # reload the board mid-game: devices reconnect to the same teams
        board.evaluate("act('again')")
        board.reload(); board.wait_for_function("SCREEN==='game' && S.phase==='lobby'", timeout=10000)
        board.wait_for_function("devCount(0)===1 && devCount(1)===1 && devCount(2)===1", timeout=20000)
        check(True, "after a board refresh, every device reconnects to its own team")

        # practice mode: robots play every team without a device
        pr = ctx(1366, 768)
        pr.goto(BASE + "?" + Q); pr.wait_for_selector("#startBtn")
        pr.evaluate("localStorage.removeItem('rt_history')")
        pr.check("#practiceChk"); pr.click("#startBtn")
        pr.wait_for_function("NETSTAT.s==='ready'", timeout=15000)
        pr.evaluate("act('begin'); S.cats.forEach(function(C){C.clues.forEach(function(x){x.dd=false})}); S.cats[1].clues[1].dd=true; save()")
        check(pr.query_selector(".practice-badge") is not None and "robot" in pr.inner_text(".scores"), "practice mode shows a PRACTICE badge and robot teams")
        pr.evaluate("act('pick',[0,0]); act('open')")
        pr.wait_for_function("S.phase==='answering'", timeout=8000)
        check(True, "a robot team buzzes in")
        pr.evaluate("act('correct'); act('back'); act('pick',[1,1])")
        pr.wait_for_function("S.phase==='dd-clue'", timeout=6000)
        check(True, "a robot team makes its Daily Double wager")
        pr.evaluate("act('reveal'); act('back'); act('skipToFinal')")
        pr.wait_for_function("S.teams.every(function(_,i){return S.fin.wagers[i]!=null})", timeout=8000)
        pr.evaluate("act('finalClue')")
        pr.wait_for_function("S.teams.every(function(_,i){return !!S.fin.answers[i]})", timeout=15000)
        check(True, "robot teams wager and answer in the final round")
        pr.screenshot(path=SHOTS + "/26a-practice-final.png")
        pr.evaluate("act('finish')"); pr.wait_for_function("S.phase==='end'")
        check(pr.evaluate("historyList().length") == 0, "practice games are not saved to results history")
        # light theme + phone-size buzzer
        board.evaluate("act('begin'); toggleTheme()"); board.screenshot(path=SHOTS + "/26-board-light.png")
        phone = ctx(390, 844, touch=True); phone.goto(BASE + "?join=" + code + "&" + Q); phone.wait_for_selector("[data-claim]", timeout=15000)
        phone.click("[data-claim='0']"); phone.wait_for_selector(".tmsg"); phone.screenshot(path=SHOTS + "/27-phone.png")
        br.close()
finally:
    peer.terminate(); web.terminate()

real = [e for e in errors if "ERR_CONNECTION" not in e and "net::" not in e]
check(not real, "no page errors" + ("" if not real else ": " + " | ".join(real[:5])))
print("\n%d failure(s)" % len(fails)); sys.exit(1 if fails else 0)
