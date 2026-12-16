/* ============================================================
   BOARD EXTRAS — practice robots, the audience-help penalty, and results history.
============================================================ */

/* ---------- practice mode: robots play every team that has no device ----------
   Turned on per game from the setup screen (never remembered, so it can't be left on by accident). */
var PRACTICE_NEXT = false;
var ROBOT = { key:"", plan:{}, done:{} };
function robotOn(){ return !!(S && S.opts && S.opts.practice); }
function isRobot(i){ return robotOn() && devCount(i)===0; }
function robotTick(){
  if(!robotOn() || SCREEN!=="game") return;
  var P = S.phase, now = Date.now();
  // a fresh plan for every new situation (a new clue, buzzers reopening after a miss, a new final step)
  var key = P + "|" + (S.cur ? S.cur.c + "," + S.cur.r : "") + "|" + (S.locked||[]).length;
  if(key!==ROBOT.key){ ROBOT.key = key; ROBOT.plan = {}; ROBOT.done = {}; }
  S.teams.forEach(function(_, i){
    if(!isRobot(i) || ROBOT.done[i]) return;
    if(ROBOT.plan[i]==null){
      if(P==="open") ROBOT.plan[i] = S.locked.indexOf(i)>=0 || Math.random() < 0.3 ? -1 : now + 600 + Math.random()*3400;   // some robots don't know it
      else if(P==="dd-wager" && S.ddTeam===i) ROBOT.plan[i] = now + 1500;
      else if(P==="final-intro" && S.fin && S.fin.wagers[i]==null) ROBOT.plan[i] = now + 1500 + Math.random()*2500;
      else if(P==="final-clue" && S.fin && !S.fin.answers[i]) ROBOT.plan[i] = now + 3000 + Math.random()*6000;
      else ROBOT.plan[i] = -1;
    }
    if(ROBOT.plan[i] < 0 || now < ROBOT.plan[i]) return;
    ROBOT.done[i] = true;
    var round = function(n){ return Math.round(n/100)*100; };
    if(P==="open") collectBuzz(i, performance.now(), "robot");
    else if(P==="dd-wager") act("ddWager", round(Math.random() * ddMax(i)));
    else if(P==="final-intro") act("finalWager", [i, Math.min(finMax(i), round(Math.random() * finMax(i)))]);
    else if(P==="final-clue") act("finalAnswer", [i, Math.random() < 0.6 ? (S.final.a || "?") : ["No idea!", "Pass", "Canada?", "I forgot"][Math.floor(Math.random()*4)]]);
  });
}

/* ---------- audience-help penalty ---------- */
var PENALTY_AMOUNTS = [100, 200, 300, 500];
function penaltyAmount(){ return (S && S.opts && S.opts.penaltyAmt) || 200; }
function flashPenalty(t, amt){
  var d = document.createElement("div");
  d.className = "flash penalty"; d.style.setProperty("--tc", S.teams[t].color);
  d.innerHTML = '<div class="flash-in"><div class="pen-icon">⚠ PENALTY</div><div class="flash-name">' + esc(S.teams[t].name) + ' −' + fmtPts(amt) + '</div><div class="flash-sub">No help from the audience!</div></div>';
  document.body.appendChild(d);
  setTimeout(function(){ d.remove(); }, 2600);
}

/* ---------- results history (kept on this board's browser) ---------- */
function historyList(){ return store.get("rt_history", []); }
// One record per game: undoing and finishing again, or fixing a score on the results screen, updates it instead of adding another.
function saveResult(entered){
  if(!S || robotOn()) return;
  var sig = S.teams.map(function(t){ return t.name + "=" + t.score; }).join("|");
  if(S.resultSaved===sig) return;
  var h = historyList(), gid = S.started, at = -1;
  h.forEach(function(r, k){ if(r.gid===gid) at = k; });
  if(at<0 && !entered) return;   // deleted from the history on purpose: don't bring it back
  var order = S.teams.map(function(_, i){ return i; }).sort(function(a, b){ return S.teams[b].score - S.teams[a].score; });
  var top = S.teams[order[0]].score;
  var rec = { gid: gid, id: Date.now(), at: new Date().toISOString(), set: S.set,
    teams: order.map(function(i){ return { name:S.teams[i].name, score:S.teams[i].score, color:S.teams[i].color }; }),
    winners: order.filter(function(i){ return S.teams[i].score===top; }).map(function(i){ return S.teams[i].name; }) };
  if(at>=0) h[at] = rec; else h.unshift(rec);
  if(h.length > 300) h.length = 300;
  store.set("rt_history", h); S.resultSaved = sig; store.set("rt_game", S);
}
function fmtWhen(iso){
  var d = new Date(iso);
  return d.toLocaleDateString([], { weekday:"short", month:"short", day:"numeric" }) + " · " + d.toLocaleTimeString([], { hour:"numeric", minute:"2-digit" });
}
function historyCSV(list){
  var q = function(v){ v = String(v==null ? "" : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  var rows = [["Date","Time","Question set","Place","Team","Score","Winner"]];
  list.forEach(function(r){
    var d = new Date(r.at), place = 0, last = null;
    r.teams.forEach(function(t, k){
      if(t.score!==last){ place = k + 1; last = t.score; }
      rows.push([d.toLocaleDateString("en-US"), d.toLocaleTimeString("en-US", { hour:"numeric", minute:"2-digit" }), r.set, place, t.name, t.score, r.winners.indexOf(t.name)>=0 ? "yes" : ""]);
    });
  });
  return rows.map(function(r){ return r.map(q).join(","); }).join("\r\n");
}
function downloadFile(name, text, type){
  try{
    var blob = new Blob(["﻿" + text], { type: type || "text/csv" });
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }catch(e){ toast("Couldn't download on this device", "bad"); }
}
function openHistory(){
  var h = historyList();
  var body = h.length ? h.map(function(r){
    return '<div class="hrow"><div class="hhead2"><b>' + esc(fmtWhen(r.at)) + '</b> <span class="dim">' + esc(r.set) + '</span><button class="btn ghost sm" data-hdel="' + r.id + '" title="Delete this game">✕</button></div>' +
      '<div class="hteams">' + r.teams.map(function(t){
        return '<span class="schip' + (r.winners.indexOf(t.name)>=0 ? " me" : "") + '" style="--tc:' + t.color + '">' + (r.winners.indexOf(t.name)>=0 ? "🏆 " : "") + esc(t.name) + ' <b>' + fmtPts(t.score) + '</b></span>';
      }).join("") + '</div></div>';
  }).join("") : '<p class="dim">No finished games yet. Each game is saved here when its results screen appears (practice games aren\'t saved).</p>';
  var m = modal('<h2>🏆 Results history</h2><p class="dim small">Saved on this board\'s browser only. Download a copy to keep it or share it.</p><div class="hlist">' + body + '</div>' +
    '<div class="row wrap">' + (h.length ? '<button class="btn good" id="hCsv">⬇ Download (spreadsheet .csv)</button><button class="btn bad" id="hClear">Clear all</button>' : '') +
    '<button class="btn ghost" data-m="close">Close</button></div>', { wide:true });
  var csv = $("#hCsv", m); if(csv) csv.onclick = function(){ downloadFile("raven-trivia-results.csv", historyCSV(historyList())); };
  var cl = $("#hClear", m); if(cl) cl.onclick = function(){ confirmBox("Clear all results?", "Every saved game on this board is deleted. Download a copy first if you want to keep them.", "Clear all", function(){ store.set("rt_history", []); toast("Results cleared"); if(SCREEN==="setup") renderSetup(); }); };
  $$("[data-hdel]", m).forEach(function(el){ el.onclick = function(){
    var id = +el.getAttribute("data-hdel");
    store.set("rt_history", historyList().filter(function(r){ return r.id!==id; }));
    openHistory(); if(SCREEN==="setup") renderSetup();
  }; });
}
