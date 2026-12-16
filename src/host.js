/* ============================================================
   HOST REMOTE — ?host=CODE&key=KEY on the teacher's own device.
   Shows the answer privately, every control button, the board to pick from, and score fixes.
============================================================ */
function hostApp(code, key){
  document.body.className = "hostmode";
  var ST = null, STATUS = { s:"wait", msg:"Connecting…" }, timerRecv = 0, denied = "", lastHeard = Date.now(), gotState = false;
  var net = NetClient(code, {
    onStatus: function(s, msg){ STATUS = { s:s, msg:msg }; renderConn(); },
    onOpen: function(){ lastHeard = Date.now(); gotState = false; hello(); },
    onData: function(d){
      lastHeard = Date.now();
      if(d && d.type==="state") gotState = true;
      if(d && d.type==="ping"){ net.send({ type:"pong", n:d.n }); return; }
      if(d && d.type==="denied"){ denied = d.msg; net.close(); render(); return; }
      if(!d || d.type!=="state") return;
      ST = d; timerRecv = Date.now(); render();
    }
  });
  function hello(){ net.send({ type:"hello", role:"host", key:key, dev:deviceId() }); }
  keepAwake();
  // same rules as the team iPads: the clock starts when a connection opens; say hello again until the board answers
  setInterval(function(){
    if(denied || !net.isOpen()) return;
    if(!gotState && Date.now() - lastHeard > 1900) hello();
    if(Date.now() - lastHeard > 8000){ lastHeard = Date.now(); net.reconnect(); }
  }, 1000);
  $("#app").innerHTML = '<div class="happ"><div class="hhead"><div class="brand">RAVEN <b>TRIVIA</b> <small>HOST</small></div><div class="sp"></div><div id="hconn"></div></div><div id="hbody"></div></div>';
  function act(a, x){ if(!net.send({ type:"act", a:a, x:x==null ? null : x })) toast("Not connected — hang on…", "bad", 1500); }
  function renderConn(){
    var c = $("#hconn"); if(!c) return;
    c.innerHTML = '<span class="netdot ' + (STATUS.s==="ok" ? "ready" : STATUS.s) + '"></span> ' + (STATUS.s==="ok" ? "Game " + code : esc(STATUS.msg));
  }
  var PH = { lobby:"Teams are joining", board:"Pick a clue", reading:"Reading the clue", open:"Buzzers open", answering:"Someone buzzed in",
    reveal:"Answer shown", "dd-wager":"Daily Double — wager", "dd-clue":"Daily Double — answering", "final-intro":"Final round — wagers",
    "final-clue":"Final round — writing answers", "final-judge":"Final round — judging", end:"Game over" };
  function render(){
    renderConn();
    var b = $("#hbody");
    if(denied){ b.innerHTML = '<div class="tmsg big">⛔</div><div class="tmsg">' + esc(denied) + '</div>'; return; }
    if(!ST){ b.innerHTML = '<div class="tmsg">Connecting to the board…</div>' + (Date.now() - startedAt > 8000 ? connectHelp("host") : ''); return; }
    if(ST.phase==="none"){ b.innerHTML = '<div class="tmsg big">No game is running.</div><div class="tmsg">Start a game on the board; this remote will follow along.</div>'; return; }
    var P = ST.phase, c = ST.controls, h = '<div class="hgrid"><div class="hmain">';
    h += '<div class="hphase">' + (ST.practice ? '<span class="practice-badge">\ud83e\udd16 PRACTICE</span> ' : '') + esc(PH[P] || P) + (ST.endLeft!=null ? ' <span class="hclock' + (ST.endLeft <= 300000 ? " warn" : "") + '">\u23f1 ' + Math.max(0, Math.round(ST.endLeft/60000)) + ' min left</span>' : '') + '</div>';
    if(ST.clue && ["reading","open","answering","reveal","dd-wager","dd-clue"].indexOf(P)>=0){
      h += '<div class="tclue"><div class="tch"><span>' + esc(ST.clue.cat) + '</span><b>' + (ST.clue.dd ? "Daily Double" : fmtPts(ST.clue.v)) + '</b></div>' +
        (P==="dd-wager" ? '<div class="tcq dim">(clue hidden from the room until the wager is in)</div>' : '') +
        (ST.clue.img ? imgTag(ST.clue.img, "tpic") : '') + '<div class="tcq">' + esc(ST.clue.q) + '</div><div class="tca"><small>ANSWER</small>' + esc(ST.clue.a || "(none written)") + '</div></div>';
    }
    if(P==="answering") h += '<div class="hwho" style="--tc:' + ST.teams[ST.answering].color + '">🔔 ' + esc(ST.teams[ST.answering].name) + '</div>';
    if(ST.timer) h += '<div class="timer"><div class="tbar"><i id="tfill"></i></div><span id="tnum"></span></div>';
    if(P==="board" || P==="lobby") h += miniGrid();
    if(ST.fin && P.indexOf("final")===0){
      var f = ST.fin, A = f.all;
      h += '<div class="tclue"><div class="tch"><span>FINAL · ' + esc(f.cat) + '</span></div><div class="tcq">' + esc(f.q) + '</div><div class="tca"><small>ANSWER</small>' + esc(f.correct) + '</div></div>';
      h += '<table class="ftab"><tr><th>Team</th><th>Score</th><th>Wager</th><th>Answer</th><th></th></tr>' + ST.teams.map(function(t, i){
        var j = A.judged[i];
        return '<tr style="--tc:' + t.color + '"><td><span class="dot"></span>' + esc(t.name) + '</td><td>' + fmtPts(t.score) + '</td><td>' + (A.wagers[i]!=null ? fmtPts(A.wagers[i]) : "…") +
          (P==="final-intro" ? ' <button class="btn sm" data-fw="' + i + '">set</button>' : '') + '</td><td>' + esc(A.answers[i] || "") + '</td><td>' +
          (P==="final-judge" && j==null ? '<button class="btn sm good" data-fj="' + i + ',1">✓</button><button class="btn sm bad" data-fj="' + i + ',0">✗</button>' : j===true ? "✓" : j===false ? "✗" : "") + '</td></tr>';
      }).join("") + '</table>';
    }
    h += '<div class="hhint">' + esc(c.hint) + '</div><div class="cbtns">' + c.btns.map(function(bt, i){ return '<button class="btn ' + bt.cls + '" data-ci="' + i + '">' + esc(bt.label) + '</button>'; }).join("") + '</div>';
    h += '</div><div class="hside"><h3>Teams</h3>' + ST.teams.map(function(t, i){
      var v = ST.clue ? ST.clue.v : 100, st = "";
      if(ST.answering===i && P==="answering") st = "🔔";
      else if((ST.locked||[]).indexOf(i)>=0 && ["open","answering"].indexOf(P)>=0) st = "🔒";
      return '<div class="hteam" style="--tc:' + t.color + '"><div class="hn"><span class="dot"></span>' + (ST.control===i ? "★ " : "") + esc(t.name) + ' <small>' + (t.dev ? "📱" + t.dev : t.off ? '<b class="offdev">● offline</b>' : "no device") + ' ' + st + '</small></div>' +
        '<div class="hs' + (t.score<0 ? " neg" : "") + '">' + fmtPts(t.score) + '</div><div class="hb">' +
        (P==="open" && !t.dev && (ST.locked||[]).indexOf(i)<0 ? '<button class="btn sm good" data-hb="' + i + '">Buzz</button>' : '') +   // only for a team with no iPad
        // +100 / −100 are always here for anything that pops up; while a clue worth something else is up, ± its value too
        '<button class="btn sm good" data-adj="' + i + ',100">+100</button><button class="btn sm bad" data-adj="' + i + ',-100">−100</button>' +
        (v!==100 ? '<button class="btn sm" data-adj="' + i + ',' + v + '">+' + fmtPts(v) + '</button><button class="btn sm" data-adj="' + i + ',' + (-v) + '">−' + fmtPts(v) + '</button>' : '') +
        '<button class="btn sm" data-ctl="' + i + '" title="Give control">★</button>' +
        (P!=="end" ? '<button class="btn sm bad" data-pen="' + i + '" title="Audience-help penalty">⚠ \u2212' + fmtPts(ST.penaltyAmt || 200) + '</button>' : '') + '</div></div>';
    }).join("") +
      '<div class="row wrap"><button class="btn" data-h="undo"' + (ST.undo ? '' : ' disabled') + '>↶ Undo</button>' +
      (ST.hasFinal && ["board","reveal"].indexOf(P)>=0 ? '<button class="btn ghost" data-h="skipToFinal">Skip to final</button>' : '') +
      (P!=="end" ? '<button class="btn ghost" data-h="finish">End game</button>' : '') + '</div></div></div>';
    $("#hbody").innerHTML = h;
    bind(); tickTimer();
  }
  function miniGrid(){
    var nR = Math.max.apply(null, ST.grid.map(function(C){ return C.clues.length; }));
    var h = '<div class="mgrid" style="grid-template-columns:repeat(' + ST.grid.length + ',minmax(0,1fr))">';
    ST.grid.forEach(function(C){ h += '<div class="mcat">' + esc(C.name) + '</div>'; });
    for(var r=0;r<nR;r++) ST.grid.forEach(function(C, c){
      var x = C.clues[r];
      if(!x) h += '<div class="mtile none"></div>';
      else if(x.used) h += '<div class="mtile used"></div>';
      else h += '<button class="mtile" data-pick="' + c + ',' + r + '"' + (ST.phase!=="board" ? " disabled" : "") + '>' + fmtPts(x.v) + (x.dd ? '<i>DD</i>' : '') + '</button>';
    });
    return h + '</div>';
  }
  function bind(){
    $$("[data-ci]").forEach(function(el){ el.onclick = function(){
      var b = ST.controls.btns[+el.getAttribute("data-ci")];
      if(b.prompt) askNumber(b.prompt.title, b.prompt.sub, b.prompt.def, b.prompt.min, b.prompt.max, function(v){ act(b.a, v); });
      else if(b.choose) chooseTeamRemote(function(i){ act(b.a, i); });
      else act(b.a, b.x);
    }; });
    $$("[data-pick]").forEach(function(el){ el.onclick = function(){ var p = el.getAttribute("data-pick").split(","); act("pick", [+p[0], +p[1]]); }; });
    $$("[data-adj]").forEach(function(el){ el.onclick = function(){ var p = el.getAttribute("data-adj").split(","); act("adj", [+p[0], +p[1]]); }; });
    $$("[data-pen]").forEach(function(el){ el.onclick = function(){ act("penalty", [+el.getAttribute("data-pen")]); toast("\u26a0 Penalty given", "bad", 1500); }; });
    $$("[data-ctl]").forEach(function(el){ el.onclick = function(){ act("control", +el.getAttribute("data-ctl")); }; });
    $$("[data-hb]").forEach(function(el){ el.onclick = function(){ act("buzz", +el.getAttribute("data-hb")); }; });
    $$("[data-h]").forEach(function(el){ el.onclick = function(){ act(el.getAttribute("data-h")); }; });
    $$("[data-fj]").forEach(function(el){ el.onclick = function(){ var p = el.getAttribute("data-fj").split(","); act("finalJudge", [+p[0], p[1]==="1"]); }; });
    $$("[data-fw]").forEach(function(el){ el.onclick = function(){ var i = +el.getAttribute("data-fw"); askNumber("Final wager for " + ST.teams[i].name, "0 or more (the board caps it at their score)", 0, 0, 1000000, function(v){ act("finalWager", [i, v]); }); }; });
  }
  function chooseTeamRemote(cb){
    var m = modal('<h2>Which team?</h2><div class="teampick">' + ST.teams.map(function(t, i){ return '<button class="btn team" style="--tc:' + t.color + '" data-pt="' + i + '">' + esc(t.name) + '</button>'; }).join("") + '</div><div class="row"><button class="btn ghost" data-m="close">Cancel</button></div>');
    $$("[data-pt]", m).forEach(function(el){ el.onclick = function(){ closeModal(); cb(+el.getAttribute("data-pt")); }; });
  }
  function tickTimer(){
    var f = $("#tfill"), n = $("#tnum"); if(!f || !ST || !ST.timer) return;
    var left = Math.max(0, ST.timer.left - (Date.now() - timerRecv));
    f.style.width = Math.max(0, Math.min(100, left / ST.timer.total * 100)) + "%"; f.className = left < 5000 ? "low" : "";
    n.textContent = Math.ceil(left/1000);
  }
  setInterval(tickTimer, 200);
  var startedAt = Date.now();
  setInterval(function(){ if(!ST && !denied) render(); }, 1000);   // brings up the connection tips after 8 s
  render();
}
