/* ============================================================
   BOARD — the game itself, shown on the ViewBoard. It is the host:
   it owns the game state, judges buzz order, and sends each device its own view.
============================================================ */
var CFG_DEFAULT = { set:"", nTeams:4, teams:[], dd:1, penalty:true, autoOpen:false, openAfter:"auto", buzzSecs:10, answerSecs:10, finalOn:true, finalSecs:60, pickRule:"turns", look:"auto", finishBy:"", penaltyAmt:200 };
var CFG = Object.assign({}, CFG_DEFAULT, store.get("rt_cfg", {}));
function saveCfg(){ store.set("rt_cfg", CFG); }
var BUILTIN = window.BUILTIN_SETS || {};
var MYSETS = store.get("rt_sets", {});
function saveMySets(){ store.set("rt_sets", MYSETS); }
// Mat's "Raven Trivia Questions" sheet: every browser starts connected to it (Google Sheet button > Disconnect turns it off on that browser)
var DEFAULT_SHEET_URL = "https://docs.google.com/spreadsheets/d/1ai6ETJoxDK_S553oHueXgE4vubkD2dOa2IatImy16qE/edit";
var SHEET = store.get("rt_sheet", null) || { url:DEFAULT_SHEET_URL, id:sheetIdOf(DEFAULT_SHEET_URL), sets:{}, order:[], synced:0, error:"" };

function setSource(n){
  if(SHEET.sets && SHEET.sets[n]!=null) return "sheet";
  if(MYSETS[n]!=null) return "mine";
  if(BUILTIN[n]!=null) return "builtin";
  return null;
}
function setText(n){ var s = setSource(n); return s==="sheet" ? SHEET.sets[n] : s==="mine" ? MYSETS[n] : s==="builtin" ? BUILTIN[n] : ""; }
function allSetNames(){
  var sh = (SHEET.order||[]).filter(function(n){ return SHEET.sets[n]!=null; });
  var mine = Object.keys(MYSETS).filter(function(n){ return sh.indexOf(n)<0; }).sort(function(a,b){ return a.localeCompare(b); });
  var bi = Object.keys(BUILTIN).filter(function(n){ return sh.indexOf(n)<0 && mine.indexOf(n)<0; });
  return sh.concat(mine, bi);
}
function uniqueName(base){ var n = base, k = 2; while(setSource(n)) n = base + " " + (k++); return n; }
if(!setSource(CFG.set)) CFG.set = allSetNames()[0] || "";

/* ---------- game state ---------- */
var S = store.get("rt_game", null);
var UNDO = [];
var BUZZ_T0 = 0;
var ROOM = { code: store.get("rt_code", "") || newCode(4), key: store.get("rt_key", "") || newCode(6) };
store.set("rt_code", ROOM.code); store.set("rt_key", ROOM.key);
var NET = null, NETSTAT = { s:"off", err:"" };
var PEERS = [];   // {c, role:'team'|'host', dev, team}
var SCREEN = "setup";

function cleanName(n){ return String(n||"").replace(/\s+/g, " ").trim().slice(0, 20); }
function curClue(){ return S && S.cur ? S.cats[S.cur.c].clues[S.cur.r] : null; }
function curCat(){ return S && S.cur ? S.cats[S.cur.c].name : ""; }
function maxValue(){ var m = 0; S.cats.forEach(function(C){ C.clues.forEach(function(x){ if(x.v>m) m = x.v; }); }); return m; }
function ddMax(t){ return t==null || !S.teams[t] ? 0 : Math.max(S.teams[t].score, maxValue()); }
function finMax(t){ return S.teams[t] ? Math.max(S.teams[t].score, 0) : 0; }
function remainingClues(){ return S.cats.reduce(function(n, C){ return n + C.clues.filter(function(x){ return !x.used; }).length; }, 0); }
function teamName(t){ return S && S.teams[t] ? S.teams[t].name : "?"; }
function setTimer(kind, secs){ S.timer = secs>0 ? { kind:kind, end:Date.now() + secs*1000, total:secs*1000 } : null; }
function timerLeft(){ return S && S.timer ? Math.max(0, S.timer.end - Date.now()) : 0; }
function readSecs(q){ return Math.max(3, Math.min(12, Math.round(String(q).split(/\s+/).length / 3 + 1.5))); }
function snap(){ UNDO.push(JSON.stringify(S)); if(UNDO.length > 60) UNDO.shift(); }
function save(){ store.set("rt_game", S); sync(); if(SCREEN==="game") renderGame(); }

function placeDailyDoubles(cats, n){
  // like the TV show: never the top row (when there's more than one), more likely further down the board
  var pool = [];
  cats.forEach(function(C, c){ C.clues.forEach(function(x, r){ if(C.clues.length===1 || r>0) for(var w=0; w<=r; w++) pool.push([c, r]); }); });
  var usedCats = {};
  for(var k=0; k<n && pool.length; k++){
    var choices = pool.filter(function(p){ return !usedCats[p[0]]; }); if(!choices.length) choices = pool;
    var pick = choices[Math.floor(Math.random()*choices.length)];
    cats[pick[0]].clues[pick[1]].dd = true; usedCats[pick[0]] = 1;
    pool = pool.filter(function(p){ return !(p[0]===pick[0] && p[1]===pick[1]); });
  }
}
function newGame(){
  var p = parseSet(setText(CFG.set));
  if(!p.cats.length){ toast("That question set has no clues yet. Edit it or pick another one.", "bad"); return false; }
  var teams = [];
  for(var i=0; i<CFG.nTeams; i++) teams.push({ name: cleanName(CFG.teams[i]) || ("Team " + (i+1)), color: TEAM_COLORS[i], score:0 });
  var cats = p.cats.map(function(C){ return { name:C.name, clues:C.clues.map(function(x){ return { v:x.v, q:x.q, a:x.a, dd:!!x.dd, img:x.img||"", used:false }; }) }; });
  var forced = cats.some(function(C){ return C.clues.some(function(x){ return x.dd; }); });
  if(!forced && CFG.dd>0) placeDailyDoubles(cats, CFG.dd);
  S = { v:1, set:CFG.set, cats:cats, final: CFG.finalOn ? p.fin : null, teams:teams,
        control: CFG.pickRule==="turns" ? 0 : Math.floor(Math.random()*teams.length), phase:"lobby", cur:null, locked:[], buzzes:[], wrongs:[],
        answering:null, result:null, ddTeam:null, wager:null, timer:null, timedOut:false, fin:null,
        opts:{ pickRule:CFG.pickRule, penalty:CFG.penalty, autoOpen:CFG.autoOpen, openAfter:CFG.openAfter, buzzSecs:CFG.buzzSecs, answerSecs:CFG.answerSecs, finalSecs:CFG.finalSecs, practice:PRACTICE_NEXT, penaltyAmt:CFG.penaltyAmt },
        started: Date.now(), theme: CFG.look==="auto" ? (p.theme || "classic") : CFG.look, endAt: CFG.finishByDay===new Date().toDateString() ? finishTime(CFG.finishBy) : null, endWarned:false };
  UNDO = []; PREV_SCORES = null;
  preloadImages(cats.reduce(function(a, C){ return a.concat(C.clues.map(function(x){ return x.img; })); }, []).concat(S.final ? [S.final.img] : []));
  PEERS.forEach(function(pr){ if(pr.team!=null && pr.team>=teams.length) pr.team = null; });
  return true;
}
// "10:40" today -> a timestamp (null if blank or already past)
function finishTime(hhmm){
  var m = /^(\d{1,2}):(\d{2})/.exec(hhmm||""); if(!m) return null;
  var d = new Date(); d.setHours(+m[1], +m[2], 0, 0);
  return d.getTime() > Date.now() + 60000 ? d.getTime() : null;
}
function endLeft(){ return S && S.endAt ? S.endAt - Date.now() : null; }
function endWarnMs(){ return (S.final ? 5 : 2) * 60000; }   // the final round needs about 5 minutes
function timeToWrapUp(){ var l = endLeft(); return l!=null && l <= endWarnMs(); }
function startFinal(){
  S.phase = "final-intro"; S.cur = null; S.timer = null;
  S.fin = { wagers:{}, answers:{}, drafts:{}, shown:{}, judged:{}, order:[], showAns:false };
  S.teams.forEach(function(t, i){ if(finMax(i)===0) S.fin.wagers[i] = 0; });   // nothing to wager: locked at 0, still answers
  sfx("final");
}
function nextToJudge(){
  if(!S.fin) return null;
  for(var k=0; k<S.fin.order.length; k++){ var t = S.fin.order[k]; if(S.fin.judged[t]==null) return t; }
  return null;
}

// undo goes back to a saved copy of the whole game: carry over what changed since then that has nothing to do with the undone action
function keepUnrelated(now, old){
  old.teams.forEach(function(t, i){ if(now.teams[i]) t.name = now.teams[i].name; });
  old.endAt = now.endAt; old.endWarned = now.endWarned;
  if(now.fin && old.fin) ["wagers","answers","drafts"].forEach(function(k){
    var from = now.fin[k] || {}, to = old.fin[k] = old.fin[k] || {};
    Object.keys(from).forEach(function(i){ to[i] = k==="wagers" ? clamp(from[i], 0, Math.max(old.teams[i].score, 0)) : from[i]; });
  });
}

/* ---------- every action (board taps, keys, host remote, team devices) goes through here ---------- */
function act(a, x){
  if(!S) return;
  var P = S.phase, cl = curClue(), t, d;
  switch(a){
    case "begin": if(P!=="lobby") return; S.phase = "board"; sfx("pick"); break;
    case "pick": {
      if(P!=="board" || !x) return;
      var C = S.cats[x[0]], k = C && C.clues[x[1]];
      if(!k || k.used) return;
      snap();
      var tileEl = document.querySelector('[data-pick="' + x[0] + ',' + x[1] + '"]');
      ZOOM_FROM = tileEl ? tileEl.getBoundingClientRect() : null;
      k.used = true; S.cur = { c:x[0], r:x[1] };
      S.locked = []; S.buzzes = []; S.wrongs = []; S.answering = null; S.result = null; S.wager = null; S.timer = null; S.timedOut = false;
      if(k.dd){ S.phase = "dd-wager"; S.ddTeam = S.control; sfx("dd"); }
      else {
        S.phase = "reading"; sfx("pick");
        if(S.opts.autoOpen){
          // "auto" (or a game saved before this option) = based on the clue's length; otherwise a fixed number of seconds; 0 = right away
          var oa = S.opts.openAfter, wait = (oa==null || oa==="auto") ? readSecs(k.q) : +oa;
          if(wait > 0) setTimer("read", wait);
          else { S.phase = "open"; setTimer("open", S.opts.buzzSecs); sfx("open"); }
        }
      }
      break;
    }
    case "open": if(P!=="reading") return; S.phase = "open"; setTimer("open", S.opts.buzzSecs); sfx("open"); break;
    case "buzz": {
      var ts = (x && x.length) ? x[1] : performance.now(), src = (x && x.length && x[2]) || "board";
      t = (x && x.length) ? +x[0] : +x; if(!(t>=0 && t<S.teams.length)) return;
      if(P==="open" && S.locked.indexOf(t)<0){
        S.phase = "answering"; S.answering = t; S.buzzes = [{ t:t, ms:0, src:src }]; BUZZ_T0 = ts;
        setTimer("answer", S.opts.answerSecs); buzzSound(t); flashTeam(S.teams[t].color, S.teams[t].name, "buzzed in!");
      } else if(P==="answering" && S.locked.indexOf(t)<0 && !S.buzzes.some(function(b){ return b.t===t; })){
        S.buzzes.push({ t:t, ms: Math.max(0, Math.round(ts - BUZZ_T0)), src:src });   // shown as "then: Team B +0.21s"
      } else return;
      break;
    }
    case "correct":
      if(P==="answering"){ snap(); t = S.answering; d = cl.v; }
      else if(P==="dd-clue"){ snap(); t = S.ddTeam; d = S.wager || 0; }
      else return;
      S.teams[t].score += d; if(S.opts.pickRule!=="turns") S.control = t; S.result = { t:t, ok:true, d:d };
      S.phase = "reveal"; S.timer = null; S.answering = null; sfx("correct");
      break;
    case "wrong":
      if(P==="answering"){
        snap(); t = S.answering; d = S.opts.penalty ? cl.v : 0;
        S.teams[t].score -= d; S.locked.push(t); S.wrongs.push({ t:t, d:d }); S.answering = null; S.buzzes = []; sfx("wrong");
        if(S.locked.length >= S.teams.length){ S.phase = "reveal"; S.timer = null; }
        else { S.phase = "open"; setTimer("open", S.opts.buzzSecs); }   // buzzers reopen for everyone else
      } else if(P==="dd-clue"){
        snap(); t = S.ddTeam; d = S.wager || 0;
        S.teams[t].score -= d; S.wrongs.push({ t:t, d:d }); S.phase = "reveal"; S.timer = null; sfx("wrong");
      } else return;
      break;
    case "reveal":
      if(["reading","open","answering","dd-clue","dd-wager"].indexOf(P)<0) return;
      S.phase = "reveal"; S.timer = null; S.answering = null; S.buzzes = [];
      break;
    case "back":
      if(P!=="reveal") return;
      S.cur = null; S.timer = null;
      if(S.opts.pickRule==="turns") S.control = (S.control + 1) % S.teams.length;   // teams take turns picking
      if(remainingClues()===0){ if(S.final) startFinal(); else { S.phase = "end"; sfx("win"); } }
      else S.phase = "board";
      break;
    case "ddTeam": if(P!=="dd-wager") return; S.ddTeam = +x; S.control = +x; break;
    case "ddWager":
      if(P!=="dd-wager" || S.ddTeam==null) return;
      S.wager = clamp(x, 0, ddMax(S.ddTeam)); S.phase = "dd-clue"; S.timer = null; sfx("pick");
      break;
    case "control": if(S.teams[+x]) S.control = +x; break;
    case "adj": if(!x || !S.teams[x[0]]) return; snap(); S.teams[x[0]].score += +x[1] || 0;
      toast(esc(S.teams[x[0]].name) + " " + (+x[1] >= 0 ? "+" : "−") + fmtPts(Math.abs(+x[1] || 0)), +x[1] >= 0 ? "good" : "bad"); break;
    case "rename": { var nm = cleanName(x && x[1]); if(!nm || !S.teams[x[0]]) return; S.teams[x[0]].name = nm; break; }
    case "undo": {
      if(!UNDO.length){ toast("Nothing to undo"); return; }
      var now = S;
      S = JSON.parse(UNDO.pop());
      keepUnrelated(now, S);
      if(S.phase==="open") setTimer("open", S.opts.buzzSecs);
      else if(S.timer && S.timer.end < Date.now() + 3000) setTimer(S.timer.kind, S.timer.kind==="final" ? 15 : 5);
      toast("↶ Undone");
      break;
    }
    case "skipToFinal": if(!S.final || ["board","reveal"].indexOf(P)<0) return; snap(); startFinal(); break;
    case "finalWager": if(P!=="final-intro" || !x || !S.teams[x[0]]) return; S.fin.wagers[x[0]] = clamp(x[1], 0, finMax(x[0])); break;
    case "finalClue": if(P!=="final-intro") return; S.phase = "final-clue"; setTimer("final", S.opts.finalSecs); break;
    case "finalAnswer": if(P!=="final-clue" || !x || !S.teams[x[0]]) return; S.fin.answers[x[0]] = String(x[1]||"").slice(0, 140); break;
    case "finalLock":
      if(P!=="final-clue") return;
      // a team that typed an answer but never tapped Submit: what's on its screen counts
      S.teams.forEach(function(_, i){ var dr = S.fin.drafts && S.fin.drafts[i]; if(!S.fin.answers[i] && dr) S.fin.answers[i] = dr; });
      S.phase = "final-judge"; S.timer = null;
      S.fin.order = S.teams.map(function(_, i){ return i; }).sort(function(a, b){ return S.teams[a].score - S.teams[b].score; });
      sfx("timeup");
      break;
    case "finalReveal": t = x!=null ? +x : nextToJudge(); if(P!=="final-judge" || t==null) return; S.fin.shown[t] = true; sfx("pick"); break;
    case "finalJudge":
      if(P!=="final-judge" || !x) return; t = +x[0];
      if(!S.teams[t] || S.fin.judged[t]!=null) return;
      snap(); S.fin.shown[t] = true; S.fin.judged[t] = !!x[1];
      d = S.fin.wagers[t] || 0; S.teams[t].score += x[1] ? d : -d; sfx(x[1] ? "correct" : "wrong");
      break;
    case "finalShowAns": if(P!=="final-judge") return; S.fin.showAns = true; break;
    case "finish": if(P==="end") return; snap(); S.phase = "end"; S.timer = null; S.cur = null; sfx("win"); break;
    case "finishBy": S.endAt = x ? finishTime(x) : null; S.endWarned = false; if(x && !S.endAt){ toast("That time has already passed", "bad"); return; } break;
    case "penalty": {   // audience helped: take points away (undoable)
      if(!x || !S.teams[x[0]] || P==="end") return;
      var pamt = x[1] ? clamp(x[1], 1, 100000) : penaltyAmount();
      snap(); S.teams[x[0]].score -= pamt; S.penalty = { t:+x[0], amt:pamt, at:Date.now() };
      flashPenalty(+x[0], pamt); sfx("wrong");
      break;
    }
    case "practice": S.opts.practice = !S.opts.practice; toast(S.opts.practice ? "\ud83e\udd16 Practice robots on" : "Practice robots off"); break;
    case "again": if(newGame()){ toast("New game with " + esc(CFG.set)); } break;
    default: return;
  }
  save();
}

/* ---------- what the board's control bar (and the host remote) offers right now ---------- */
function controls(){
  var out = [], hint = "", P = S.phase, cl = curClue();
  function b(a, label, cls, x, key, prompt){ out.push({ a:a, label:label, cls:cls||"", x:x==null ? null : x, key:key||"", prompt:prompt||null }); }
  switch(P){
    case "lobby": hint = "Teams: scan the code to join. Start when everyone is in."; b("begin", "▶ Start the game", "good", null, "Space"); break;
    case "board":
      hint = "★ " + teamName(S.control) + " picks the next clue.";
      if(timeToWrapUp()){ hint = "⏰ Almost out of time!"; if(S.final) b("skipToFinal", "⏰ Go to the final round", "good"); else b("finish", "⏰ Finish & show results", "good"); }
      break;
    case "reading":
      hint = S.opts.autoOpen ? "Buzzers open by themselves in a moment." : "Read the clue, then open the buzzers.";
      b("open", "🔔 Open buzzers", "good", null, "Space"); b("reveal", "Skip → show answer", "ghost", null, "R"); break;
    case "open":
      hint = S.locked.length ? ("Locked out: " + S.locked.map(teamName).join(", ")) : "Waiting for a buzz… (a team with no iPad: tap its score card)";
      b("reveal", "Nobody → show answer", "ghost", null, "R"); break;
    case "answering":
      hint = teamName(S.answering) + " is answering.";
      b("correct", "✓ Correct  +" + fmtPts(cl.v), "good", null, "C");
      b("wrong", "✗ Wrong" + (S.opts.penalty ? "  −" + fmtPts(cl.v) : ""), "bad", null, "W");
      b("reveal", "Show answer (no points)", "ghost", null, "R"); break;
    case "dd-wager":
      if(S.ddTeam==null){ hint = "Which team picked the Daily Double?"; S.teams.forEach(function(tm, i){ b("ddTeam", tm.name, "team", i, String(i+1)); }); }
      else {
        hint = teamName(S.ddTeam) + " is choosing a wager on their device (0–" + fmtPts(ddMax(S.ddTeam)) + ").";
        b("ddWager", "Type their wager", "", null, "E", { title:"Daily Double wager", sub: teamName(S.ddTeam) + ": 0 to " + fmtPts(ddMax(S.ddTeam)), def: cl ? cl.v : 0, min:0, max: ddMax(S.ddTeam) });
        b("ddTeam", "Wrong team?", "ghost", null, "", null);
        out[out.length-1].choose = S.teams.map(function(tm){ return tm.name; });
      }
      b("reveal", "Skip this clue", "ghost"); break;
    case "dd-clue":
      hint = teamName(S.ddTeam) + " answers for " + fmtPts(S.wager) + ".";
      b("correct", "✓ Correct  +" + fmtPts(S.wager), "good", null, "C"); b("wrong", "✗ Wrong  −" + fmtPts(S.wager), "bad", null, "W"); break;
    case "reveal":
      hint = remainingClues() ? (remainingClues() + " clues left") : (S.final ? "That was the last clue — on to the final round!" : "That was the last clue!");
      if(timeToWrapUp() && remainingClues()){
        hint = "⏰ Almost out of time!";
        if(S.final) b("skipToFinal", "⏰ Go to the final round", "good", null, "Space"); else b("finish", "⏰ Finish & show results", "good", null, "Space");
        b("back", "Back to the board", "ghost");
      } else b("back", remainingClues() || !S.final ? "Back to the board ▶" : "Final round ▶", "good", null, "Space");
      break;
    case "final-intro": {
      var waiting = S.teams.filter(function(_, i){ return S.fin.wagers[i]==null; }).map(function(tm){ return tm.name; });
      hint = waiting.length ? ("Waiting for wagers: " + waiting.join(", ")) : "All wagers are in!";
      b("finalClue", "Show the final clue ▶", waiting.length ? "" : "good", null, "Space"); break;
    }
    case "final-clue": {
      var nAns = S.teams.filter(function(_, i){ return !!S.fin.answers[i]; }).length;
      hint = nAns + " of " + S.teams.length + " teams have answered."; b("finalLock", "Lock answers now", nAns===S.teams.length ? "good" : "bad", null, "L"); break;
    }
    case "final-judge": {
      var nt = nextToJudge();
      if(nt!=null){
        hint = "Lowest score first.";
        if(!S.fin.shown[nt]) b("finalReveal", "Reveal " + teamName(nt) + "’s answer", "good", nt, "Space");
        else { b("finalJudge", "✓ " + teamName(nt) + " is right", "good", [nt, true], "C"); b("finalJudge", "✗ " + teamName(nt) + " is wrong", "bad", [nt, false], "W"); }
      } else { hint = "Every answer is judged."; b("finish", "🏆 Final results", "good", null, "Space"); }
      if(!S.fin.showAns) b("finalShowAns", "Show the correct answer", "ghost", null, "A");
      break;
    }
    case "end": hint = "Thanks for playing!"; b("again", "↻ Play this set again", "good"); break;
  }
  return { hint:hint, btns:out };
}

/* ---------- network: what each device sees ---------- */
function live(p){ return Date.now() - (p.lastSeen||0) < 5000; }
function devCount(i){ return PEERS.filter(function(p){ return p.role==="team" && p.team===i && live(p); }).length; }
var TEAM_SEEN = {};   // teams that have had a device this session (so a missing one shows as "offline", not "no device")
function devOffline(i){ return !!TEAM_SEEN[i] && devCount(i)===0; }
// half the round trip (median of recent pings), capped: how long this device's messages take to reach the board
function oneWay(p){
  if(!p.rtts || !p.rtts.length) return 0;
  var s = p.rtts.slice().sort(function(a, b){ return a - b; });
  return Math.min(300, s[Math.floor(s.length/2)] / 2);
}
var HB_SIG = "";
function heartbeat(){
  if(!NET) return;
  var now = performance.now();
  PEERS.forEach(function(p){
    if(!p.role) return;
    p.n = (p.n||0) + 1; p.pings = p.pings || {}; p.pings[p.n] = now;
    for(var k in p.pings) if(now - p.pings[k] > 10000) delete p.pings[k];
    NET.send(p.c, { type:"ping", n:p.n });
    if(Date.now() - p.lastSeen > 20000){ try{ p.c.close(); }catch(e){} }   // gone for good: drop it
  });
  if(S){
    var sig = S.teams.map(function(_, i){ return devCount(i) + (devOffline(i) ? "x" : ""); }).join(",") + "|" + hostOnline();
    if(sig!==HB_SIG){ HB_SIG = sig; sync(); if(SCREEN==="game" && S.phase!=="end") renderGame(); }
  }
}
// buzzes are collected for a moment and ordered by when they were PRESSED (arrival time minus that device's delay)
var BUZZWIN = null, BUZZ_WINDOW_MS = 150;
// src says where a buzz came from: "ipad", "board" (a tap on a score card), "key", "host" (the host remote) or "robot"
var BUZZ_SRC = { ipad:"their iPad", board:"a tap on the board", key:"a key on the board's keyboard", host:"the host remote", robot:"a practice robot" };
var BUZZLOG = store.get("rt_buzzlog", []) || [];   // the last 150 buzzes on this board (kept through a reload), for the ☰ menu's Buzz log
function logBuzz(t, src, what, dev){
  BUZZLOG.unshift({ at:Date.now(), t:t, src:src, what:what, dev:dev||"", phase:S ? S.phase : "" });
  if(BUZZLOG.length > 150) BUZZLOG.length = 150;
  store.set("rt_buzzlog", BUZZLOG);
}
function collectBuzz(t, ts, src, dev){
  src = src || "board";
  if(!S || !S.teams[t]) return;
  if(S.phase==="answering"){ logBuzz(t, src, S.answering===t ? "already in" : "behind", dev); act("buzz", [t, ts, src]); return; }
  if(S.phase!=="open"){ logBuzz(t, src, "ignored (buzzers closed)", dev); return; }
  if(S.locked.indexOf(t)>=0){ logBuzz(t, src, "ignored (locked out)", dev); return; }
  logBuzz(t, src, "counted", dev);
  if(!BUZZWIN) BUZZWIN = { list:[], timer: setTimeout(resolveBuzz, BUZZ_WINDOW_MS) };
  if(!BUZZWIN.list.some(function(b){ return b.t===t; })) BUZZWIN.list.push({ t:t, ts:ts, src:src });
}
function resolveBuzz(){
  var w = BUZZWIN; BUZZWIN = null; if(!w || !S || S.phase!=="open") return;
  w.list.sort(function(a, b){ return a.ts - b.ts; });
  w.list.forEach(function(b){ act("buzz", [b.t, b.ts, b.src]); });   // the first becomes the answering team, the rest are listed behind it
}
// buzzing in FOR a team (a board tap, a key, the host remote) is only for a team with no iPad connected:
// a stray touch on the board (the score cards sit right at its bottom edge) can't buzz a team that has its own iPad
function canBuzzFor(i){ return devCount(i)===0; }
// FINAL-ROUND CAPTAIN: when a team has more than one iPad, only the first iPad that joined the team can lock in the final
// wager and type the final answer. If that iPad isn't connected, the next one that joined takes over.
// join order per team, kept outside the game state so "Play this set again" keeps the same captains (saved per room code)
var JOINS = (function(){ var j = store.get("rt_joins", null); return j && j.joins ? j : { code:"", joins:{} }; })();
function joinsList(team){
  if(JOINS.code!==ROOM.code){ JOINS = { code:ROOM.code, joins:{} }; }
  return JOINS.joins[team] = JOINS.joins[team] || [];
}
function noteJoin(dev, team){
  if(!dev) return;
  if(JOINS.code!==ROOM.code){ JOINS = { code:ROOM.code, joins:{} }; }
  Object.keys(JOINS.joins).forEach(function(k){ if(+k!==team) JOINS.joins[k] = JOINS.joins[k].filter(function(d){ return d!==dev; }); });
  if(team!=null){ var list = joinsList(team); if(list.indexOf(dev)<0) list.push(dev); }
  store.set("rt_joins", JOINS);
}
// a brand-new game from the setup screen starts a fresh join order (iPads still connected keep their order of connecting)
function resetJoins(){
  JOINS = { code:ROOM.code, joins:{} };
  PEERS.forEach(function(p){ if(p.role==="team" && p.team!=null && p.dev) noteJoin(p.dev, p.team); });
  store.set("rt_joins", JOINS);
}
function captainOf(team){
  var list = joinsList(team);
  for(var k=0; k<list.length; k++){
    if(PEERS.some(function(p){ return p.role==="team" && p.team===team && p.dev===list[k] && live(p); })) return list[k];
  }
  return null;   // nobody on the list is connected: any iPad on the team can answer
}
function isCaptain(p){ var c = captainOf(p.team); return c===null || c===p.dev; }
function openBuzzLog(){
  var rows = BUZZLOG.length ? BUZZLOG.map(function(b){
    var d = new Date(b.at), tm = d.toLocaleTimeString([], { hour:"numeric", minute:"2-digit", second:"2-digit" });
    var t = S && S.teams[b.t];
    return '<tr><td>' + tm + '</td><td style="color:' + (t ? t.color : "#fff") + '"><b>' + esc(t ? t.name : "Team " + (b.t+1)) + '</b></td><td>' + esc(BUZZ_SRC[b.src] || b.src) + (b.dev ? ' <small class="dim">(' + esc(b.dev) + ')</small>' : '') + '</td><td>' + esc(b.what) + '</td></tr>';
  }).join("") : '<tr><td colspan="4" class="dim">No buzzes yet.</td></tr>';
  var m = modal('<h2>📋 Buzz log</h2><p class="dim">Every buzz on this board, newest first: where it came from, and what the iPad felt (a finger touch, or a key or trackpad click it ignored).</p><div class="blog"><table class="ftab"><tr><th>Time</th><th>Team</th><th>From</th><th>Result</th></tr>' + rows + '</table></div><div class="row"><button class="btn ghost" id="blogClear">Clear log</button><button class="btn ghost" data-m="close">Close</button></div>');
  $("#blogClear", m).onclick = function(){ BUZZLOG = []; store.set("rt_buzzlog", BUZZLOG); openBuzzLog(); };
}
function hostOnline(){ return PEERS.some(function(p){ return p.role==="host"; }); }
function timerInfo(){ return S && S.timer ? { left: timerLeft(), total: S.timer.total, kind: S.timer.kind } : null; }
function teamsInfo(){ return S.teams.map(function(tm, i){ return { name:tm.name, color:tm.color, score:tm.score, dev:devCount(i), off:devOffline(i) }; }); }
function finInfo(team, full){
  if(!S.fin || !S.final) return null;
  var f = S.fin, P = S.phase, mine = team!=null && S.teams[team];
  var o = { cat:S.final.cat, q: (P==="final-clue" || P==="final-judge" || P==="end") ? S.final.q : null,
    max: mine ? finMax(team) : 0, wager: mine ? (f.wagers[team]!=null ? f.wagers[team] : null) : null,
    answer: mine ? (f.answers[team] || "") : "", shown: mine ? !!f.shown[team] : false, judged: mine ? (f.judged[team]!=null ? f.judged[team] : null) : null,
    correct: (f.showAns || P==="end") ? S.final.a : null,
    wagered: S.teams.map(function(_, i){ return f.wagers[i]!=null; }), answered: S.teams.map(function(_, i){ return !!f.answers[i]; }) };
  if(full){ o.correct = S.final.a; o.q = S.final.q; o.all = { wagers:f.wagers, answers:f.answers, shown:f.shown, judged:f.judged, order:f.order, showAns:f.showAns }; }
  return o;
}
function teamView(team, p){
  if(!S) return { type:"state", role:"team", phase:"none" };
  if(team!=null && !S.teams[team]) team = null;
  var P = S.phase, cl = curClue();
  var shown = cl && ["reading","open","answering","reveal","dd-clue"].indexOf(P)>=0;
  return { type:"state", role:"team", you:team, phase:P, setName:S.set, teams:teamsInfo(), control:S.control,
    clue: shown ? { cat:curCat(), v:cl.v, q:cl.q, a: P==="reveal" ? cl.a : null, dd:!!cl.dd, img:cl.img||"" } : null, theme:S.theme,
    locked:S.locked, answering:S.answering, buzzes: P==="answering" ? S.buzzes : [], result: P==="reveal" ? S.result : null, wrongs: P==="reveal" ? S.wrongs : [],
    dd: (P==="dd-wager" || P==="dd-clue") ? { team:S.ddTeam, max:ddMax(S.ddTeam), wager:S.wager, cat:curCat(), v: cl ? cl.v : 0 } : null,
    fin: finInfo(team, false), cap: !p || team==null || isCaptain(p), timer: timerInfo(), pen: S.penalty && Date.now() - S.penalty.at < 10000 ? S.penalty : null };
}
function hostView(){
  if(!S) return { type:"state", role:"host", phase:"none", room:ROOM.code };
  var cl = curClue();
  return { type:"state", role:"host", phase:S.phase, setName:S.set, teams:teamsInfo(), control:S.control, room:ROOM.code,
    grid: S.cats.map(function(C){ return { name:C.name, clues:C.clues.map(function(x){ return { v:x.v, used:x.used, dd:x.dd }; }) }; }),
    clue: cl ? { cat:curCat(), v:cl.v, q:cl.q, a:cl.a, dd:!!cl.dd, img:cl.img||"" } : null, endLeft: endLeft(),
    answering:S.answering, locked:S.locked, buzzes:S.buzzes, result:S.result, wrongs:S.wrongs, ddTeam:S.ddTeam, wager:S.wager,
    fin: finInfo(null, true), controls: controls(), timer: timerInfo(), undo: UNDO.length, penaltyAmt: penaltyAmount(), practice: robotOn(), hasFinal: !!S.final, left: remainingClues() };
}
var syncQ = false;
function sync(){ if(syncQ) return; syncQ = true; setTimeout(function(){ syncQ = false; PEERS.forEach(sendTo); }, 0); }
function sendTo(p){ if(NET && p.role) NET.send(p.c, p.role==="host" ? hostView() : teamView(p.team, p)); }
function peerOf(c){ for(var i=0;i<PEERS.length;i++) if(PEERS[i].c===c) return PEERS[i]; return null; }

function startNet(){
  if(NET) return;
  NET = NetHost(function(){ return ROOM.code; }, {
    onStatus: function(s, err){ NETSTAT = { s:s, err:err }; updateNetBits(); },
    onOpen: function(c){ if(!peerOf(c)) newPeer(c); },
    onData: handleMsg,
    onClose: function(c){ PEERS = PEERS.filter(function(p){ return p.c!==c; }); sync(); if(SCREEN==="game") renderGame(); },
    onCodeTaken: function(){ ROOM.code = newCode(4); store.set("rt_code", ROOM.code); if(SCREEN==="game") renderGame(); }
  });
  NET.start();
}
function newPeer(c){ var p = { c:c, role:null, dev:null, team:null, lastSeen:Date.now(), rtts:[], pings:{}, n:0 }; PEERS.push(p); return p; }
function handleMsg(c, d){
  if(!d || typeof d!=="object") return;
  // a device's first message can beat the "connection open" event here: don't drop it (that left the device waiting, then redialing)
  var p = peerOf(c) || newPeer(c);
  var arrived = performance.now();
  p.lastSeen = Date.now();
  if(d.type==="pong"){
    var sent = p.pings && p.pings[d.n];
    if(sent!=null){ delete p.pings[d.n]; p.rtts.push(arrived - sent); if(p.rtts.length > 7) p.rtts.shift(); }
    return;
  }
  if(d.type==="hello"){
    if(d.role==="host"){
      if(d.key!==ROOM.key){ NET.send(c, { type:"denied", msg:"This host link is out of date. Scan the host code on the board again." }); setTimeout(function(){ try{ c.close(); }catch(e){} }, 800); return; }
      if(p.role!=="host") toast("🎛 Host remote connected", "cyan");
      p.role = "host";
    } else {
      var again = p.role==="team";   // a repeated hello (the device didn't hear back yet): no second join sound
      p.role = "team"; p.dev = String(d.dev||"").slice(0, 20);
      if(d.team!=null && +d.team>=0 && +d.team<MAX_TEAMS){ p.team = +d.team; TEAM_SEEN[p.team] = true; noteJoin(p.dev, p.team); }
      if(!again) SYNTH.join();
    }
    sendTo(p); if(SCREEN==="game") renderGame();
    return;
  }
  if(p.role==="host"){ if(d.type==="act"){ if(d.a==="buzz"){ if(canBuzzFor(+d.x)) collectBuzz(+d.x, arrived, "host"); } else act(d.a, d.x); } else if(d.type==="hello2") sendTo(p); return; }
  if(p.role!=="team") return;
  switch(d.type){
    case "claim":
      if(d.team===null){ p.team = null; noteJoin(p.dev, null); }
      else if(S && +d.team>=0 && +d.team<S.teams.length){ p.team = +d.team; TEAM_SEEN[p.team] = true; noteJoin(p.dev, p.team); }
      sync(); if(SCREEN==="game") renderGame();
      break;
    case "buzz": if(S && p.team!=null) collectBuzz(p.team, arrived - oneWay(p), "ipad", String(d.how || "").slice(0, 120)); break;
    case "ignored": if(S && p.team!=null && S.teams[p.team]) logBuzz(p.team, "ipad", "ignored by the iPad", String(d.how || "").slice(0, 80)); break;
    case "wager":
      if(!S || p.team==null) return;
      if(S.phase==="dd-wager" && S.ddTeam===p.team) act("ddWager", d.amt);
      else if(S.phase==="final-intro" && isCaptain(p)) act("finalWager", [p.team, d.amt]);
      break;
    case "draft":   // typed so far; kept quietly (no redraw) and only used if time runs out before Submit
      if(S && p.team!=null && S.teams[p.team] && S.phase==="final-clue" && isCaptain(p)){ S.fin.drafts = S.fin.drafts || {}; S.fin.drafts[p.team] = String(d.text||"").trim().slice(0, 140); store.set("rt_game", S); }
      break;
    case "final": if(S && p.team!=null && S.phase==="final-clue" && isCaptain(p)) act("finalAnswer", [p.team, d.text]); break;
  }
}
function joinURL(){ return appBase() + "?join=" + ROOM.code + peerExtraParams(); }
function hostURL(){ return appBase() + "?host=" + ROOM.code + "&key=" + ROOM.key + peerExtraParams(); }
function netLabel(){
  return NETSTAT.s==="ready" ? "Ready for devices" : NETSTAT.s==="wait" ? "Connecting…" : NETSTAT.s==="err" ? ("⚠ " + NETSTAT.err) : "Off";
}
function updateNetBits(){
  $$(".netdot").forEach(function(el){ el.className = "netdot " + NETSTAT.s; el.title = netLabel(); });
  $$(".netlabel").forEach(function(el){ el.textContent = netLabel(); });
}

/* ============================================================
   RENDERING — game screen
============================================================ */
function renderGame(){
  SCREEN = "game";
  if(!S){ renderSetup(); return; }
  var P = S.phase, main = "";
  if(P==="lobby") main = lobbyHTML();
  else if(P==="board") main = gridHTML();
  else if(["reading","open","answering","reveal","dd-clue"].indexOf(P)>=0) main = clueHTML();
  else if(P==="dd-wager") main = ddHTML();
  else if(P.indexOf("final")===0) main = finalHTML();
  else if(P==="end") main = endHTML(LAST_PHASE!=="end");   // the podium rises only when the results first appear
  $("#app").innerHTML = '<div id="game" class="ph-' + P + '">' + topbarHTML() + '<div class="main">' + main + '</div>' + controlsHTML() + scoresHTML() + '</div>';
  var ct = $(".clue-text"); if(ct) fitText(ct, P==="reveal" ? 44 : 64, 18);
  var at = $(".answer-text"); if(at) fitText(at, 60, 18);
  // category names: start as big as the header box allows (about half its height), shrink only if a name doesn't fit
  var cats = $$(".cat span");
  if(cats.length){
    var sizes = cats.map(function(el){ return fitInBox(el, el.parentNode, 72, 12); });
    var same = Math.min.apply(null, sizes);   // one size for every header so the row looks even
    cats.forEach(function(el){ el.style.fontSize = same + "px"; });
  }
  fitTeamNames();
  updateTimerUI(); updateNetBits(); updateEndClock();
  // --- effects that depend on what just changed
  if(document.body.getAttribute("data-gtheme")!==S.theme){ document.body.setAttribute("data-gtheme", S.theme); applyGameTheme(S.theme); }
  var entered = P!==LAST_PHASE; LAST_PHASE = P;
  if(ZOOM_FROM && (P==="reading" || P==="dd-wager")) zoomFromTile($(".main .cluebox"), ZOOM_FROM);
  ZOOM_FROM = null;
  animateScores(S.teams);
  if(P==="end") saveResult(entered);
  if(entered && P==="end") confetti(S.teams.map(function(t){ return t.color; }).concat(["#f5c518", "#ffffff", "#ffe27a"]));
  if(P==="final-clue") playLoop("think", 0.6); else stopLoop();
}
var LAST_PHASE = null, ZOOM_FROM = null;
// the clue grows out of the tile that was picked (like the TV show)
function zoomFromTile(box, from){
  if(!box || !from || !from.width) return;
  var to = box.getBoundingClientRect(); if(!to.width) return;
  box.style.transformOrigin = "0 0"; box.style.transition = "none";
  box.style.transform = "translate(" + (from.left - to.left) + "px," + (from.top - to.top) + "px) scale(" + (from.width/to.width) + "," + (from.height/to.height) + ")";
  box.style.opacity = "0.6";
  void box.offsetWidth;
  box.style.transition = "transform .5s cubic-bezier(.2,.8,.25,1), opacity .35s ease-out";
  box.style.transform = "none"; box.style.opacity = "1";
}
function updateEndClock(){
  var el = $("#endclock"); if(!el) return;
  var l = endLeft();
  if(l==null){ el.style.display = "none"; return; }
  el.style.display = "";
  var s = Math.max(0, Math.round(l/1000)), m = Math.floor(s/60);
  el.textContent = "\u23f1 " + m + ":" + ("0" + (s % 60)).slice(-2) + " left";
  el.className = "topbtn endclock" + (l <= 60000 ? " red" : l <= endWarnMs() ? " warn" : "");
}
// team names on the scoreboard: as large as fits on one line in every card (up to ~3.6% of the screen height), one shared size
function fitTeamNames(){
  var names = $$(".team .tname"); if(!names.length) return;
  var maxPx = Math.max(16, Math.min(40, Math.round(window.innerHeight * 0.036)));
  function search(test){ var lo = 12, hi = maxPx, best = 12; while(lo <= hi){ var mid = Math.floor((lo + hi) / 2); if(test(mid)){ best = mid; lo = mid + 1; } else hi = mid - 1; } return best; }
  function setAll(px, wrap){ names.forEach(function(el){ el.classList.toggle("wrap2", wrap); el.style.fontSize = px + "px"; el.style.minHeight = ""; el.style.paddingTop = ""; }); }
  // one line in every card...
  var one = search(function(px){ setAll(px, false); return names.every(function(el){ return el.scrollWidth <= el.clientWidth + 1; }); });
  // ...or, with many teams / long names, up to two lines (never three; Oswald's tall letters add a few px) if that keeps the names much bigger
  var two = search(function(px){ setAll(px, true); return names.every(function(el){ return el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= Math.ceil(px * 1.1 * 2 + px * 0.35); }); });
  if(two >= one * 1.25){
    setAll(two, true);
    // every name box gets the same two-line height, so the scores line up across the row
    var hs = names.map(function(el){ return el.scrollHeight; }), h = Math.max.apply(null, hs);
    names.forEach(function(el, k){ el.style.paddingTop = Math.floor((h - hs[k]) / 2) + "px"; el.style.minHeight = h + "px"; });   // one-line names sit in the middle
  } else setAll(one, false);
}
function topbarHTML(){
  var hosts = hostOnline();
  return '<div class="top"><div class="brand">RAVEN <b>TRIVIA</b></div><div class="setname">' + esc(S.set) + '</div>' + (robotOn() ? '<span class="practice-badge">\ud83e\udd16 PRACTICE</span>' : '') + '<div class="sp"></div>' +
    '<button class="topbtn endclock" id="endclock" data-tb="endclock" title="Finish-by time" style="display:none"></button>' +
    '<button class="topbtn" data-tb="join" title="Join (J)"><span class="netdot ' + NETSTAT.s + '"></span>📱 Join <b class="code">' + ROOM.code + '</b></button>' +
    '<button class="topbtn' + (hosts ? " on" : "") + '" data-tb="host" title="Run the game from an iPad">🎛 Host</button>' +
    '<button class="topbtn" data-tb="undo" title="Undo (U)"' + (UNDO.length ? "" : " disabled") + '>↶</button>' +
    '<button class="topbtn" data-tb="sound" title="Sound">' + (soundOn() ? "🔊" : "🔇") + '</button>' +
    (fsSupported() ? '<button class="topbtn" data-tb="fs" title="Full screen (F)">⛶</button>' : '') +
    '<button class="topbtn" data-tb="menu" title="Menu">☰</button></div>';
}
function controlsHTML(){
  var c = controls();
  if(!c.btns.length && !c.hint) return "";
  return '<div class="ctrl"><div class="hint">' + esc(c.hint) + '</div><div class="cbtns">' + c.btns.map(function(b, i){
    return '<button class="btn ' + b.cls + '" data-ci="' + i + '">' + esc(b.label) + (b.key ? ' <span class="k">' + esc(b.key) + '</span>' : '') + '</button>';
  }).join("") + '</div></div>';
}
function runControl(b){
  if(!b) return;
  if(b.prompt){ var pr = b.prompt; askNumber(pr.title, pr.sub, pr.def, pr.min, pr.max, function(v){ act(b.a, v); }); return; }
  if(b.choose){ chooseTeam("Which team picked it?", function(i){ act(b.a, i); }); return; }
  act(b.a, b.x);
}
function chooseTeam(title, cb){
  var m = modal('<h2>' + esc(title) + '</h2><div class="teampick">' + S.teams.map(function(t, i){
    return '<button class="btn team" style="--tc:' + t.color + '" data-pt="' + i + '">' + esc(t.name) + '</button>'; }).join("") +
    '</div><div class="row"><button class="btn ghost" data-m="close">Cancel</button></div>');
  $$("[data-pt]", m).forEach(function(el){ el.onclick = function(){ closeModal(); cb(+el.getAttribute("data-pt")); }; });
}
function scoresHTML(){
  var P = S.phase;
  return '<div class="scores n' + S.teams.length + '">' + S.teams.map(function(t, i){
    var cls = [], tag = "";
    if(P==="answering" && S.answering===i){ cls.push("buzzed"); tag = "🔔 BUZZED"; }
    else if((P==="open" || P==="answering" || P==="reveal") && S.locked.indexOf(i)>=0){ cls.push("locked"); tag = "🔒"; }
    else if(P==="answering"){ var bz = S.buzzes.filter(function(b){ return b.t===i; })[0]; if(bz) tag = "+" + (bz.ms/1000).toFixed(2) + "s"; }
    if((P==="dd-wager" || P==="dd-clue") && S.ddTeam===i) cls.push("buzzed");
    if(S.control===i && (P==="board" || P==="lobby")) cls.push("turn");   // whose turn it is to pick: yellow card
    if(P==="final-intro") tag = S.fin.wagers[i]!=null ? "✓ wager in" : "…wagering";
    if(P==="final-clue") tag = S.fin.answers[i] ? "✓ answered" : "…writing";
    var dev = devCount(i);
    return '<button class="team ' + cls.join(" ") + '" data-team="' + i + '" style="--tc:' + t.color + '">' +
      '<div class="tname">' + (S.control===i && ["board","reveal","lobby"].indexOf(P)>=0 ? '<span class="star">★</span>' : '') + esc(t.name) + '</div>' +
      '<div class="tscore' + (t.score<0 ? " neg" : "") + '">' + fmtPts(t.score) + '</div>' +
      '<div class="tmeta">' + (dev ? '<span class="dev">📱' + (dev>1 ? "×" + dev : "") + '</span>' : isRobot(i) ? '<span class="dev">🤖 robot</span>' : devOffline(i) ? '<span class="offdev">● offline</span>' : '<span class="nodev">no device</span>') + (tag ? ' <span class="tag">' + tag + '</span>' : '') + '</div></button>';
  }).join("") + '</div>';
}
function gridHTML(){
  var nC = S.cats.length, nR = Math.max.apply(null, S.cats.map(function(C){ return C.clues.length; }));
  var h = '<div class="grid" style="grid-template-columns:repeat(' + nC + ',minmax(0,1fr));grid-template-rows:minmax(80px,1.15fr) repeat(' + nR + ',minmax(0,1fr))">';
  S.cats.forEach(function(C){ h += '<div class="cat"><span>' + esc(C.name) + '</span></div>'; });
  for(var r=0; r<nR; r++) S.cats.forEach(function(C, c){
    var x = C.clues[r];
    if(!x) h += '<div class="tile none"></div>';
    else if(x.used) h += '<div class="tile used"></div>';
    else h += '<button class="tile" data-pick="' + c + ',' + r + '">' + fmtPts(x.v) + '</button>';
  });
  return h + '</div>';
}
function timerHTML(){ return '<div class="timer"><div class="tbar"><i id="tfill"></i></div><span id="tnum"></span></div>'; }
function clueHTML(){
  var P = S.phase, cl = curClue(), status = "", head;
  if(P==="dd-clue" || (P==="reveal" && cl.dd)) head = '<span class="cat">' + esc(curCat()) + '</span><span class="val dd">DAILY DOUBLE · ' + esc(teamName(S.ddTeam)) + ' wagered ' + fmtPts(S.wager||0) + '</span>';
  else head = '<span class="cat">' + esc(curCat()) + '</span><span class="val">' + fmtPts(cl.v) + '</span>';
  if(P==="reading") status = '<div class="status lockedst">🔒 Buzzers locked' + (S.opts.autoOpen ? ' — opening soon' : '') + '</div>' + (S.opts.autoOpen ? timerHTML() : "");
  else if(P==="open") status = '<div class="status openst">🔔 BUZZERS OPEN!</div>' + timerHTML();
  else if(P==="answering"){
    var t = S.teams[S.answering], rest = S.buzzes.slice(1).map(function(b){ return esc(teamName(b.t)) + ' +' + (b.ms/1000).toFixed(2) + 's'; });
    var fromWhere = S.buzzes[0] && S.buzzes[0].src && S.buzzes[0].src!=="ipad" ? ' (from ' + esc(BUZZ_SRC[S.buzzes[0].src] || S.buzzes[0].src) + ')' : '';
    status = '<div class="status who" style="--tc:' + t.color + '">' + esc(t.name) + '<small>buzzed in first' + fromWhere + '!' + (rest.length ? ' &nbsp;Then: ' + rest.join(", ") : '') + '</small></div>' + timerHTML();
  }
  else if(P==="dd-clue") status = '<div class="status who" style="--tc:' + S.teams[S.ddTeam].color + '">' + esc(teamName(S.ddTeam)) + '<small>answer out loud!</small></div>';
  if(P==="reveal"){
    var lines = S.wrongs.map(function(w){ return '<span class="res bad" style="--tc:' + S.teams[w.t].color + '">✗ ' + esc(teamName(w.t)) + (w.d ? ' −' + fmtPts(w.d) : '') + '</span>'; });
    if(S.result) lines.push('<span class="res good" style="--tc:' + S.teams[S.result.t].color + '">✓ ' + esc(teamName(S.result.t)) + ' +' + fmtPts(S.result.d) + '</span>');
    else lines.push('<span class="res">' + (S.timedOut ? "⏰ Time's up — nobody buzzed" : "Nobody got it") + '</span>');
    status = '<div class="answer-label">ANSWER</div><div class="answer-text">' + esc(cl.a || "(no answer written)") + '</div><div class="results">' + lines.join("") + '</div>';
  }
  return '<div class="cluebox ph-' + P + (cl.img ? " haspic" : "") + '"><div class="clue-head">' + head + '</div>' +
    (cl.img ? '<div class="clue-body"><div class="clue-pic">' + imgTag(cl.img) + '</div><div class="clue-text">' + esc(cl.q) + '</div></div>' : '<div class="clue-text">' + esc(cl.q) + '</div>') + status + '</div>';
}
function ddHTML(){
  var cl = curClue();
  return '<div class="cluebox ddbox"><div class="ddtitle">DAILY<br>DOUBLE!</div><div class="ddsub">' + esc(curCat()) + ' · ' + fmtPts(cl.v) + '</div>' +
    (S.ddTeam==null ? '<div class="ddwho">Which team picked it?</div>' :
      '<div class="ddwho" style="--tc:' + S.teams[S.ddTeam].color + '"><b>' + esc(teamName(S.ddTeam)) + '</b>, make your wager on your device<br><small>anything from 0 to ' + fmtPts(ddMax(S.ddTeam)) + '</small></div>') + '</div>';
}
function finalHTML(){
  var P = S.phase, f = S.fin;
  if(P==="final-intro"){
    return '<div class="cluebox finbox"><div class="fintitle">FINAL ROUND</div><div class="fincat">' + esc(S.final.cat) + '</div>' +
      '<div class="finsub">Every team: make your wager on your device. You can bet up to your score.</div>' +
      '<div class="chips">' + S.teams.map(function(t, i){ return '<span class="fchip' + (f.wagers[i]!=null ? " ok" : "") + '" style="--tc:' + t.color + '">' + (f.wagers[i]!=null ? "✓ " : "… ") + esc(t.name) + '</span>'; }).join("") + '</div></div>';
  }
  if(P==="final-clue"){
    return '<div class="cluebox' + (S.final.img ? " haspic" : "") + '"><div class="clue-head"><span class="cat">FINAL · ' + esc(S.final.cat) + '</span><span class="val">Write your answer on your device</span></div>' +
      (S.final.img ? '<div class="clue-body"><div class="clue-pic">' + imgTag(S.final.img) + '</div><div class="clue-text">' + esc(S.final.q) + '</div></div>' : '<div class="clue-text">' + esc(S.final.q) + '</div>') + timerHTML() +
      '<div class="chips">' + S.teams.map(function(t, i){ return '<span class="fchip' + (f.answers[i] ? " ok" : "") + '" style="--tc:' + t.color + '">' + (f.answers[i] ? "✓ " : "✎ ") + esc(t.name) + '</span>'; }).join("") + '</div></div>';
  }
  // judging
  var cards = f.order.map(function(i){
    var t = S.teams[i], shown = f.shown[i], j = f.judged[i];
    return '<div class="jcard' + (j===true ? " right" : j===false ? " wrong" : "") + '" style="--tc:' + t.color + '"><div class="jname">' + esc(t.name) + '</div>' +
      (shown ? '<div class="jans">' + (f.answers[i] ? "“" + esc(f.answers[i]) + "”" : '<i>(no answer)</i>') + '</div><div class="jw">Wager: ' + fmtPts(f.wagers[i]||0) +
        (j!=null ? ' &nbsp;' + (j ? '✓' : '✗') + ((f.wagers[i]||0) ? ' ' + (j ? '+' : '−') + fmtPts(f.wagers[i]) : '') : '') + '</div>' : '<div class="jans hidden">?</div>') + '</div>';
  }).join("");
  return '<div class="cluebox judge"><div class="clue-head"><span class="cat">FINAL · ' + esc(S.final.cat) + '</span><span class="val"></span></div><div class="jq">' + esc(S.final.q) + '</div>' +
    (f.showAns ? '<div class="answer-label">ANSWER</div><div class="jcorrect">' + esc(S.final.a) + '</div>' : '') + '<div class="jcards">' + cards + '</div></div>';
}
function endHTML(anim){
  var order = S.teams.map(function(_, i){ return i; }).sort(function(a, b){ return S.teams[b].score - S.teams[a].score; });
  var top = S.teams[order[0]].score, winners = order.filter(function(i){ return S.teams[i].score===top; });
  var title = winners.length>1 ? ("It's a tie! " + winners.map(teamName).join(" & ")) : (teamName(winners[0]) + " wins!");
  // places with ties: equal scores share a place
  var places = [], place = 0, last = null;
  order.forEach(function(i, k){ if(S.teams[i].score!==last){ place = k + 1; last = S.teams[i].score; } places.push(place); });
  // tap a podium spot or a row to fix that team's score (the scoreboard is hidden on this screen)
  function step(k, slot){
    if(k>=order.length) return '<div class="pod empty"></div>';
    var i = order[k], t = S.teams[i], pl = places[k];
    return '<div class="pod p' + slot + '" data-team="' + i + '" style="--tc:' + t.color + '"><div class="podplate"><div class="podname">' + esc(t.name) + '</div>' +
      '<div class="podscore' + (t.score<0 ? " neg" : "") + '">' + fmtPts(t.score) + '</div></div><div class="podblock"><span>' + pl + '</span></div></div>';
  }
  var rest = order.slice(3).map(function(i, k){
    var t = S.teams[i];
    return '<li data-team="' + i + '" style="--tc:' + t.color + '"><span class="pl">' + places[k+3] + '</span><span class="rn">' + esc(t.name) + '</span><span class="rs' + (t.score<0 ? " neg" : "") + '">' + fmtPts(t.score) + '</span></li>';
  }).join("");
  return '<div class="cluebox endbox' + (anim ? " anim" : "") + '"><div class="wintitle">🏆 ' + esc(title) + '</div><div class="endgrid' + (rest ? "" : " solo") + '"><div class="podium">' + step(1, 2) + step(0, 1) + step(2, 3) + '</div>' +
    (rest ? '<ol class="rank">' + rest + '</ol>' : '') + '</div></div>';
}
function lobbyHTML(){
  return '<div class="lobby"><div class="qrbox">' + qrSvg(joinURL()) + '</div><div class="lobbytext"><div class="ltitle">Join the game!</div>' +
    '<ol class="lsteps"><li>One iPad per team (or more — any device on a team can buzz).</li><li>Scan the code, or go to<br><b class="url">' + esc(location.host + location.pathname) + '?join=' + ROOM.code + '</b></li><li>Tap your team.</li></ol>' +
    '<div class="bigcode">' + ROOM.code + '</div><div class="netline"><span class="netdot ' + NETSTAT.s + '"></span> <span class="netlabel">' + esc(netLabel()) + '</span></div></div></div>';
}

/* ---------- timer bar (updated in place, no re-render) ---------- */
var lastTickSec = -1;
function updateTimerUI(){
  var f = $("#tfill"), n = $("#tnum");
  if(!f || !S || !S.timer){ if(n) n.textContent = ""; if(f) f.style.width = "0"; return; }
  var left = timerLeft(), pct = Math.max(0, Math.min(100, left / S.timer.total * 100));
  f.style.width = pct + "%"; f.className = left < 5000 ? "low" : "";
  n.textContent = Math.ceil(left/1000);
}
function boardTick(){
  if(!S || SCREEN!=="game") return;
  updateTimerUI(); updateEndClock();
  if(timeToWrapUp() && !S.endWarned && ["end","final-intro","final-clue","final-judge"].indexOf(S.phase)<0){
    S.endWarned = true; store.set("rt_game", S); sfx("dd");
    toast("⏰ " + Math.max(1, Math.round(endLeft()/60000)) + " minutes left — " + (S.final ? "time to go to the final round." : "time to wrap up."), "bad", 6000);
    sync(); renderGame();
  }
  if(!S.timer) return;
  var left = timerLeft(), sec = Math.ceil(left/1000);
  if(left<=0 && BUZZWIN && S.timer.kind==="open") return;   // a buzz is being sorted out right now (0.15 s): it beat the clock
  if(left>0){
    if((S.timer.kind==="open" || S.timer.kind==="answer") && sec<=5 && sec!==lastTickSec && soundOn()){ lastTickSec = sec; SYNTH.tick(); }
    return;
  }
  lastTickSec = -1;
  var k = S.timer.kind, P = S.phase;
  if(k==="read" && P==="reading"){ act("open"); return; }
  if(k==="open" && P==="open"){ S.timer = null; S.phase = "reveal"; S.timedOut = S.locked.length===0; sfx("timeup"); save(); return; }
  if(k==="answer" && P==="answering"){ S.timer = null; sfx("timeup"); toast("⏰ Time! Was the answer right?", "", 2200); save(); return; }
  if(k==="final" && P==="final-clue"){ act("finalLock"); return; }
  S.timer = null; save();
}

/* ---------- taps & keys on the board ---------- */
function teamMenu(i){
  var t = S.teams[i], cl = curClue(), v = cl ? cl.v : 100, P = S.phase;
  var extra = "";
  if(P==="final-intro") extra += '<button class="btn" data-tm="fw">💰 Type their final wager' + (S.fin.wagers[i]!=null ? " (now " + fmtPts(S.fin.wagers[i]) + ")" : "") + '</button>';
  if(P==="dd-wager") extra += '<button class="btn" data-tm="dd">🎯 They picked the Daily Double</button>';
  var m = modal('<h2 style="color:' + t.color + '">' + esc(t.name) + '</h2><p class="dim">Score: <b>' + fmtPts(t.score) + '</b> · ' + plural(devCount(i), "device") + '</p>' +
    '<div class="row wrap"><button class="btn good" data-tm="plus">+' + fmtPts(v) + '</button><button class="btn bad" data-tm="minus">−' + fmtPts(v) + '</button><button class="btn" data-tm="custom">± Other amount…</button></div>' +
    '<div class="row wrap"><button class="btn bad" data-tm="penalty">\u26a0 Audience-help penalty \u2212' + fmtPts(penaltyAmount()) + '</button></div>' +
    '<div class="row wrap"><button class="btn" data-tm="control">★ Give them control (they pick next)</button>' + extra + '</div>' +
    '<div class="row"><input type="text" id="tmName" maxlength="20" value="' + esc(t.name) + '" style="flex:1"><button class="btn" data-tm="rename">Rename</button></div>' +
    '<div class="row"><button class="btn ghost" data-m="close">Close</button></div>');
  $$("[data-tm]", m).forEach(function(el){
    el.onclick = function(){
      var w = el.getAttribute("data-tm");
      if(w==="plus"){ act("adj", [i, v]); closeModal(); }
      else if(w==="minus"){ act("adj", [i, -v]); closeModal(); }
      else if(w==="custom") askNumber("Change " + t.name + "'s score", "Type a positive number to add or a negative number to subtract.", v, -100000, 100000, function(n){ act("adj", [i, n]); });
      else if(w==="control"){ act("control", i); closeModal(); }
      else if(w==="penalty"){ closeModal(); act("penalty", [i]); }
      else if(w==="rename"){ act("rename", [i, $("#tmName", m).value]); closeModal(); }
      else if(w==="fw") askNumber("Final wager for " + t.name, "0 to " + fmtPts(finMax(i)), 0, 0, finMax(i), function(n){ act("finalWager", [i, n]); });
      else if(w==="dd"){ act("ddTeam", i); closeModal(); }
    };
  });
}
function openJoin(){
  var rows = S ? S.teams.map(function(t, i){ return '<li style="--tc:' + t.color + '"><span class="dot"></span>' + esc(t.name) + ' — ' + plural(devCount(i), "device") + '</li>'; }).join("") : "";
  var m = modal('<h2>📱 Teams join here</h2><div class="pair"><div class="qrbox">' + qrSvg(joinURL()) + '</div><div><p>Scan the code, or go to:</p><div class="url">' + esc(joinURL()) + '</div>' +
    '<div class="bigcode">' + ROOM.code + '</div><div class="netline"><span class="netdot ' + NETSTAT.s + '"></span> <span class="netlabel">' + esc(netLabel()) + '</span></div><ul class="devlist">' + rows + '</ul></div></div>' +
    '<div class="row"><button class="btn ghost" id="newCodeBtn">New game code</button><button class="btn good" data-m="close">Done</button></div>', { wide:true });
  $("#newCodeBtn", m).onclick = function(){ ROOM.code = newCode(4); store.set("rt_code", ROOM.code); if(NET) NET.restart(); closeModal(); renderGame(); openJoin(); toast("New code: " + ROOM.code + ". Devices need to join again."); };
}
function openHostPair(){
  var m = modal('<h2>🎛 Run the game from your iPad</h2><div class="pair"><div class="qrbox">' + qrSvg(hostURL()) + '</div><div>' +
    '<p>Scan this on <b>your</b> device. You\'ll see every answer privately and can pick clues, judge answers and fix scores from anywhere in the room.</p>' +
    '<p class="warn">⚠ Anyone who scans this can run the game, so close this before students can see it.</p>' +
    '<div class="url small">' + esc(hostURL()) + '</div><p>' + (hostOnline() ? "✅ A host remote is connected." : "No host remote connected yet.") + '</p></div></div>' +
    '<div class="row"><button class="btn ghost" id="newKeyBtn">New host link (disconnects the old one)</button><button class="btn good" data-m="close">Done</button></div>', { wide:true });
  $("#newKeyBtn", m).onclick = function(){
    ROOM.key = newCode(6); store.set("rt_key", ROOM.key);
    PEERS.filter(function(p){ return p.role==="host"; }).forEach(function(p){ try{ p.c.close(); }catch(e){} });
    closeModal(); openHostPair();
  };
}
function openMenu(){
  var P = S.phase;
  var m = modal('<h2>Menu</h2><div class="menu">' +
    (S.final && ["board","reveal"].indexOf(P)>=0 ? '<button class="btn" data-mn="skip">⏭ Skip to the final round</button>' : '') +
    (P!=="end" ? '<button class="btn" data-mn="finish">🏁 End the game now (show results)</button>' : '') +
    '<button class="btn" data-mn="again">↻ Restart this set from zero</button>' +
    '<button class="btn" data-mn="setup">⚙ Back to setup (this game stays saved)</button>' +
    '<button class="btn" data-mn="finish-by">⏱ ' + (S.endAt ? "Change or clear the finish-by time" : "Set a finish-by time") + '</button>' +
    '<button class="btn" data-mn="practice">\ud83e\udd16 Practice robots: ' + (robotOn() ? "ON (tap to turn off)" : "off (tap to turn on)") + '</button>' +
    '<button class="btn" data-mn="history">\ud83c\udfc6 Results history</button>' +
    '<button class="btn" data-mn="buzzlog">📋 Buzz log (where each buzz came from)</button>' +
    '<button class="btn" data-mn="theme">🌓 Light / dark</button>' +
    '<button class="btn ghost" data-m="close">Close</button></div><p class="dim small">Tap a team’s score card for a penalty, points, or control. Keys: Space = main button · C correct · W wrong · R show answer · U undo · 1–9 and 0 buzz for a team with no iPad · J join · F full screen</p>');
  $$("[data-mn]", m).forEach(function(el){
    el.onclick = function(){
      var w = el.getAttribute("data-mn"); closeModal();
      if(w==="skip") act("skipToFinal");
      else if(w==="finish") act("finish");
      else if(w==="again") confirmBox("Restart from zero?", "Every score goes back to 0 and the board is reset.", "Restart", function(){ act("again"); });
      else if(w==="setup") renderSetup();
      else if(w==="theme"){ toggleTheme(); }
      else if(w==="practice") act("practice");
      else if(w==="history") openHistory();
      else if(w==="buzzlog") openBuzzLog();
      else if(w==="finish-by") askFinishBy();
    };
  });
}
function askFinishBy(){
  var cur = S.endAt ? new Date(S.endAt) : null;
  var val = cur ? ("0" + cur.getHours()).slice(-2) + ":" + ("0" + cur.getMinutes()).slice(-2) : "";
  var m = modal('<h2>⏱ Finish-by time</h2><p class="dim">The board counts down to this time and tells you when it\'s time for the final round (5 minutes before, or 2 minutes if there\'s no final).</p>' +
    '<input type="time" id="fbIn" class="bigin" value="' + val + '"><div class="row"><button class="btn good" id="fbOk">Set</button><button class="btn" id="fbClear">No time limit</button><button class="btn ghost" data-m="close">Cancel</button></div>');
  $("#fbOk", m).onclick = function(){ var v = $("#fbIn", m).value; closeModal(); act("finishBy", v || null); };
  $("#fbClear", m).onclick = function(){ closeModal(); act("finishBy", null); };
}
function confirmBox(title, sub, okLabel, cb){
  var m = modal('<h2>' + esc(title) + '</h2><p>' + esc(sub) + '</p><div class="row"><button class="btn bad" id="cfOk">' + esc(okLabel) + '</button><button class="btn ghost" data-m="close">Cancel</button></div>');
  $("#cfOk", m).onclick = function(){ closeModal(); cb(); };
}
function boardClick(e){
  if(SCREEN!=="game" || !S) return;
  var el;
  if((el = e.target.closest("[data-ci]"))){ runControl(controls().btns[+el.getAttribute("data-ci")]); return; }
  if((el = e.target.closest("[data-pick]"))){ var p = el.getAttribute("data-pick").split(","); act("pick", [+p[0], +p[1]]); return; }
  if((el = e.target.closest("[data-team]"))){
    var i = +el.getAttribute("data-team");
    if(S.phase==="open" && S.locked.indexOf(i)<0 && canBuzzFor(i)){ collectBuzz(i, performance.now(), "board"); return; }   // only a team without an iPad
    teamMenu(i); return;
  }
  if((el = e.target.closest("[data-tb]"))){
    var w = el.getAttribute("data-tb");
    if(w==="join") openJoin(); else if(w==="host") openHostPair(); else if(w==="undo") act("undo");
    else if(w==="sound"){ store.set("rt_sound", !soundOn()); renderGame(); }
    else if(w==="fs") toggleFullscreen(); else if(w==="menu") openMenu(); else if(w==="endclock") askFinishBy();
  }
}
function boardKey(e){
  if(SCREEN!=="game" || !S) return;
  if($("#modalRoot").children.length || /^(input|textarea|select)$/i.test(e.target.tagName)) return;
  var k = e.key, want = k===" " ? "Space" : k==="Enter" ? "Space" : (k.length===1 ? k.toUpperCase() : k);
  var bs = controls().btns, b = null;
  for(var i=0;i<bs.length;i++) if(bs[i].key===want){ b = bs[i]; break; }
  if(b){ e.preventDefault(); runControl(b); return; }
  if(/^[0-9]$/.test(k) && S.phase==="open"){ var kt = k==="0" ? 9 : +k - 1; if(kt < S.teams.length && canBuzzFor(kt)) collectBuzz(kt, performance.now(), "key"); return; }
  if(want==="U" || ((e.ctrlKey || e.metaKey) && k==="z")){ e.preventDefault(); act("undo"); return; }
  if(want==="F") toggleFullscreen();
  if(want==="J") openJoin();
}
