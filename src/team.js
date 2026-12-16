/* ============================================================
   TEAM BUZZER — ?join=CODE on a team's iPad (or Chromebook / phone).
   Buzz in, wager on Daily Doubles and the final round, type the final answer.
============================================================ */
function joinForm(){
  document.body.className = "teammode";
  $("#app").innerHTML = '<div class="tapp joinform"><div class="brand big">RAVEN <b>TRIVIA</b></div><p>Type the game code from the board:</p>' +
    '<input id="jc" class="bigin code" maxlength="4" autocapitalize="characters" autocomplete="off" placeholder="ABCD">' +
    '<button class="btn huge good" id="jgo">Join</button></div>';
  var inp = $("#jc"); inp.focus();
  function go(){ var c = inp.value.toUpperCase().replace(/[^A-Z]/g, ""); if(c.length===4) location.href = appBase() + "?join=" + c + peerExtraParams(); else toast("The code has 4 letters", "bad"); }
  $("#jgo").onclick = go; inp.addEventListener("keydown", function(e){ if(e.key==="Enter") go(); });
}

var LAST_TOUCH = 0;
var HAS_TOUCH = (navigator.maxTouchPoints || 0) > 0 || ("ontouchstart" in window);
document.addEventListener("touchstart", function(){ LAST_TOUCH = Date.now(); }, { capture:true, passive:true });
document.addEventListener("touchend", function(){ LAST_TOUCH = Date.now(); }, { capture:true, passive:true });
function teamApp(code){
  document.body.className = "teammode";
  var ST = null, STATUS = { s:"wait", msg:"Connecting…" };
  var myTeam = store.get("rt_team_" + code, null);
  var earlyUntil = 0, pending = false, lastBodyKey = "", timerRecv = 0, sentFinal = "", chosen = null, lastPhase = "", lastHeard = Date.now(), curTheme = null, lastPen = null, gotState = false;
  var net = NetClient(code, {
    onStatus: function(s, msg){ STATUS = { s:s, msg:msg }; renderConn(); },
    onOpen: function(){ lastHeard = Date.now(); gotState = false; hello(); },
    onData: function(d){
      lastHeard = Date.now();
      if(d && d.type==="state") gotState = true;
      if(d && d.type==="ping"){ net.send({ type:"pong", n:d.n }); return; }
      if(!d || d.type!=="state") return;
      var prev = ST; ST = d; timerRecv = Date.now();
      if(ST.theme!==curTheme){ curTheme = ST.theme; applyGameTheme(ST.theme); }
      if(ST.pen && ST.pen.at!==lastPen){ lastPen = ST.pen.at; if(ST.pen.t===ST.you){ SYNTH.wrong(); toast("\u26a0 Penalty \u2212" + fmtPts(ST.pen.amt) + ": no help from the audience!", "bad", 5000); } }
      if(ST.you!=null && ST.you!==myTeam){ myTeam = ST.you; store.set("rt_team_" + code, myTeam); }
      if(prev && prev.phase!==ST.phase) pending = false;
      if(ST.phase!==lastPhase){ onPhase(prev); lastPhase = ST.phase; }
      render();
    }
  });
  function hello(){ net.send({ type:"hello", role:"team", dev:deviceId(), team:myTeam }); }
  keepAwake();
  // The board pings every 1.5 s. If it goes quiet while we think we're connected, dial again. The clock starts when a
  // connection OPENS (not when we started dialing), so a slow connection isn't dropped the moment it finally gets through.
  // Until the board answers, say hello again every 2 s in case the first one was missed.
  setInterval(function(){
    if(!net.isOpen()) return;
    if(!gotState && Date.now() - lastHeard > 1900) hello();
    if(Date.now() - lastHeard > 8000){ lastHeard = Date.now(); net.reconnect(); }
  }, 1000);
  $("#app").innerHTML = '<div class="tapp"><div class="thead" id="thead"></div><div class="tbody" id="tbody"></div><div class="tfoot" id="tfoot"></div></div>';

  function onPhase(prev){
    var P = ST.phase, me = ST.you;
    chosen = null;
    if(P==="answering" && ST.answering===me) buzzSound(me);
    if(P==="dd-wager" && ST.dd && ST.dd.team===me) SYNTH.dd();
    if(P==="final-intro") SYNTH.final();
    if(P==="open") SYNTH.open();
    if(P==="reveal" && ST.result && ST.result.t===me) SYNTH.correct();
    if(P==="final-clue") sentFinal = "";
  }
  function send(m){ if(!net.send(m)) toast("Not connected yet — hang on…", "bad", 1500); }
  function claim(i){ myTeam = i; store.set("rt_team_" + code, i); lastBodyKey = ""; send({ type:"claim", team:i }); }
  function me(){ return ST && ST.you!=null && ST.teams[ST.you] ? ST.teams[ST.you] : null; }

  function renderConn(){
    var f = $("#tfoot"); if(!f) return;
    f.innerHTML = '<span class="netdot ' + (STATUS.s==="ok" ? "ready" : STATUS.s) + '"></span> ' + (STATUS.s==="ok" ? "Connected to game " + code : esc(STATUS.msg || "Connecting…")) +
      (ST && ST.you!=null ? ' · <a href="#" id="switchTeam">switch team</a>' : '');
    var sw = $("#switchTeam"); if(sw) sw.onclick = function(e){ e.preventDefault(); myTeam = null; store.set("rt_team_" + code, null); send({ type:"claim", team:null }); };
  }
  function renderHead(){
    var h = $("#thead"), t = me();
    if(!t){ h.innerHTML = '<div class="brand">RAVEN <b>TRIVIA</b></div>'; h.style.removeProperty("--tc"); return; }
    h.style.setProperty("--tc", t.color);
    h.innerHTML = '<div class="tteam">' + (ST.control===ST.you && (ST.phase==="board" || ST.phase==="lobby") ? "★ " : "") + esc(t.name) + '</div><div class="tsc' + (t.score<0 ? " neg" : "") + '">' + fmtPts(t.score) + '</div>';
  }
  function standings(){
    return '<div class="stand">' + ST.teams.map(function(t, i){ return '<span class="schip' + (i===ST.you ? " me" : "") + '" style="--tc:' + t.color + '">' + esc(t.name) + ' <b>' + fmtPts(t.score) + '</b></span>'; }).join("") + '</div>';
  }
  function clueCard(c){
    return '<div class="tclue"><div class="tch"><span>' + esc(c.cat) + '</span><b>' + (ST.phase==="dd-clue" || (c.dd && ST.dd) ? "Daily Double" : fmtPts(c.v)) + '</b></div>' + (c.img ? imgTag(c.img, "tpic") : '') + '<div class="tcq">' + esc(c.q) + '</div>' +
      (c.a ? '<div class="tca"><small>ANSWER</small>' + esc(c.a) + '</div>' : '') + '</div>';
  }
  function bigAnswer(a){ return '<div class="tbiganswer"><small>ANSWER</small><div>' + esc(a || "(no answer written)") + '</div></div>'; }
  function timerBar(){ return ST.timer ? '<div class="timer"><div class="tbar"><i id="tfill"></i></div><span id="tnum"></span></div>' : ''; }

  // body pieces that hold an input are only rebuilt when their key changes, so typing isn't interrupted
  function bodyFor(){
    var P = ST.phase, you = ST.you;
    if(P==="none") return { key:"none", html:'<div class="tmsg big">⏳ Waiting for your teacher to start a game…</div>' };
    if(you==null){
      return { key:"pick|" + ST.teams.map(function(t){ return t.name + t.dev; }).join(","), html:'<div class="tmsg">Which team are you on?</div><div class="tpick">' + ST.teams.map(function(t, i){
        return '<button class="btn team huge" style="--tc:' + t.color + '" data-claim="' + i + '">' + esc(t.name) + (t.dev ? '<small>📱 ' + t.dev + ' joined</small>' : '') + '</button>'; }).join("") + '</div>' };
    }
    if(P==="lobby" || P==="board"){
      var msg = P==="lobby" ? "You're in! Waiting for the game to start…" : ST.control===you ? "★ Your team picks the next clue!" : "Waiting for the next clue…";
      return { key:"idle|" + P + "|" + you + "|" + msg, html:'<div class="tmsg big">' + msg + '</div>' +
        '<div id="standLive"></div>' };
    }
    if(P==="reading" || P==="open" || P==="answering"){
      var locked = ST.locked.indexOf(you)>=0, mode, label, sub = "";
      if(locked){ mode = "locked"; label = "🔒"; sub = "Locked out on this clue"; }
      else if(P==="reading"){ mode = "wait"; label = "WAIT"; sub = "Buzzers open after the clue is read"; }
      else if(P==="open"){ mode = pending ? "sent" : "go"; label = pending ? "…" : "BUZZ!"; sub = pending ? "Buzzed!" : "Tap fast!"; }
      else if(ST.answering===you){ mode = "you"; label = "YOU'RE IN!"; sub = "Answer out loud!"; }
      else {
        var mine = (ST.buzzes||[]).filter(function(b){ return b.t===you; })[0];
        mode = "other"; label = "✋"; sub = esc(ST.teams[ST.answering].name) + " buzzed in first" + (mine ? " (you were +" + (mine.ms/1000).toFixed(2) + "s behind)" : "");
      }
      return { key:null, html: (ST.clue ? clueCard(ST.clue) : '') + timerBar() +
        '<button class="buzzer ' + mode + '" id="buzzer"' + (mode==="go" || mode==="wait" ? "" : " disabled") + '><span>' + label + '</span></button><div class="bsub" id="bsub">' + sub + '</div>' };
    }
    if(P==="reveal"){
      var r = "", w = (ST.wrongs||[]).filter(function(x){ return x.t===you; })[0];
      if(ST.result && ST.result.t===you) r = '<div class="tres good">✓ Correct! +' + fmtPts(ST.result.d) + '</div>';
      else if(w) r = '<div class="tres bad">✗ Not quite' + (w.d ? " −" + fmtPts(w.d) : "") + '</div>';
      else if(ST.result) r = '<div class="tres">' + esc(ST.teams[ST.result.t].name) + ' got it</div>';
      // the answer comes first and big; the clue is underneath for reference
      var c = ST.clue, plain = c ? { cat:c.cat, v:c.v, q:c.q, dd:c.dd, img:c.img } : null;
      return { key:null, html:(c ? bigAnswer(c.a) : '') + r + (plain ? clueCard(plain) : '') };
    }
    if(P==="dd-wager"){
      var dd = ST.dd;
      if(dd.team!==you) return { key:null, html:'<div class="tmsg big">🎯 DAILY DOUBLE!</div><div class="tmsg">' + (dd.team!=null ? esc(ST.teams[dd.team].name) + " is making a wager…" : "Waiting…") + '</div>' };
      return { key:"ddw|" + you + "|" + dd.max, html:'<div class="tmsg big">🎯 DAILY DOUBLE!</div><div class="tmsg">Category: <b>' + esc(dd.cat) + '</b><br>How much do you want to bet? (0 to ' + fmtPts(dd.max) + ')</div>' +
        wagerPad(dd.max, dd.v) + '<button class="btn huge good" id="wGo">Lock in wager</button>' };
    }
    if(P==="dd-clue"){
      var d2 = ST.dd;
      return { key:null, html:(ST.clue ? clueCard(ST.clue) : '') + (d2.team===you ? '<div class="tres good">Your wager: ' + fmtPts(d2.wager) + '<br>Answer out loud!</div>' : '<div class="tmsg">' + esc(ST.teams[d2.team].name) + ' bet ' + fmtPts(d2.wager) + '</div>') };
    }
    if(P==="final-intro" && ST.cap===false){   // another iPad on this team is the captain
      var fx = ST.fin;
      return { key:null, html:'<div class="tmsg big">FINAL ROUND</div><div class="tmsg">Category: <b>' + esc(fx.cat) + '</b></div>' +
        '<div class="tres">📝 Your team\u2019s first iPad locks in the wager.<br>Help them decide how much to bet!</div>' };
    }
    if(P==="final-clue" && ST.cap===false){
      var fy = ST.fin;
      return { key:null, html:'<div class="tclue"><div class="tch"><span>FINAL · ' + esc(fy.cat) + '</span><b>Bet: ' + fmtPts(fy.wager||0) + '</b></div><div class="tcq">' + esc(fy.q) + '</div></div>' + timerBar() +
        '<div class="tres">📝 Your team\u2019s first iPad types the answer.<br>Help them figure it out!</div>' + (fy.answer ? '<div class="tmsg">Answer sent: <b>' + esc(fy.answer) + '</b></div>' : '') };
    }
    if(P==="final-intro"){
      var f = ST.fin;
      if(f.max<=0) return { key:null, html:'<div class="tmsg big">FINAL ROUND</div><div class="tmsg">Category: <b>' + esc(f.cat) + '</b></div><div class="tmsg">Your score is 0 or less, so your wager is 0 — but answer anyway for bragging rights!</div>' };
      return { key:"fw|" + you + "|" + f.max + "|cap", html:'<div class="tmsg big">FINAL ROUND</div><div class="tmsg">Category: <b>' + esc(f.cat) + '</b><br>Bet up to your score (' + fmtPts(f.max) + ').</div>' +
        wagerPad(f.max, Math.min(f.max, Math.round(f.max/2))) + '<button class="btn huge good" id="wGo">Lock in wager</button><div class="bsub" id="wStat"></div>' };
    }
    if(P==="final-clue"){
      var f2 = ST.fin;
      return { key:"fc|" + you + "|cap", html:'<div class="tclue"><div class="tch"><span>FINAL · ' + esc(f2.cat) + '</span><b>Bet: ' + fmtPts(f2.wager||0) + '</b></div><div class="tcq">' + esc(f2.q) + '</div></div>' + timerBar() +
        '<textarea id="fAns" maxlength="140" placeholder="Type your answer…">' + esc(f2.answer||"") + '</textarea><button class="btn huge good" id="fGo">Submit answer</button><div class="bsub" id="fStat"></div>' };
    }
    if(P==="final-judge"){
      var f3 = ST.fin, res = f3.judged===true ? '<div class="tres good">✓ Correct!' + (f3.wager ? ' +' + fmtPts(f3.wager) : '') + '</div>' : f3.judged===false ? '<div class="tres bad">✗ Not quite' + (f3.wager ? ' −' + fmtPts(f3.wager) : '') + '</div>' : '<div class="tmsg">Judging… watch the board!</div>';
      return { key:null, html:'<div class="tmsg big">FINAL ROUND</div><div class="tmsg">Your answer: <b>' + (f3.answer ? esc(f3.answer) : "<i>(none)</i>") + '</b> · bet ' + fmtPts(f3.wager||0) + '</div>' + res + (f3.correct ? bigAnswer(f3.correct) : '') };
    }
    if(P==="end"){
      var order = ST.teams.map(function(_, i){ return i; }).sort(function(a, b){ return ST.teams[b].score - ST.teams[a].score; });
      var place = 1; for(var k=0;k<order.length;k++){ if(ST.teams[order[k]].score > ST.teams[you].score) place++; }
      var suf = place===1 ? "st" : place===2 ? "nd" : place===3 ? "rd" : "th";
      return { key:null, html:'<div class="tmsg big">' + (place===1 ? "🏆 YOU WON!" : "Game over!") + '</div><div class="tmsg">Your team finished <b>' + place + suf + '</b> with ' + fmtPts(ST.teams[you].score) + ' points.</div>' + standings() };
    }
    return { key:null, html:'<div class="tmsg">…</div>' };
  }
  function wagerPad(max, def){
    def = clamp(def, 0, max);
    var quick = [["0",0],["Half", Math.round(max/2)],["All in!", max]];
    return '<div class="wager"><input type="number" inputmode="numeric" id="wIn" class="bigin" min="0" max="' + max + '" value="' + def + '">' +
      '<input type="range" id="wRange" min="0" max="' + max + '" step="' + (max>=1000 ? 50 : max>=100 ? 10 : 1) + '" value="' + def + '">' +
      '<div class="row">' + quick.map(function(q){ return '<button class="btn" data-q="' + q[1] + '">' + q[0] + '</button>'; }).join("") + '</div></div>';
  }
  function bind(){
    $$("[data-claim]").forEach(function(el){ el.onclick = function(){ claim(+el.getAttribute("data-claim")); }; });
    var wi = $("#wIn"), wr = $("#wRange");
    if(wi && wr){
      // a score change (a penalty, a fix) redraws this form with a new maximum: keep the number the team already chose
      if(chosen!=null) wi.value = wr.value = chosen==="" ? "" : clamp(chosen, 0, +wi.getAttribute("max"));
      wi.oninput = function(){ wr.value = wi.value; chosen = wi.value; };
      wr.oninput = function(){ wi.value = wr.value; chosen = wr.value; };
      $$("[data-q]").forEach(function(el){ el.onclick = function(){ wi.value = wr.value = chosen = el.getAttribute("data-q"); }; });
      $("#wGo").onclick = function(){
        var max = +wi.getAttribute("max"), v = clamp(wi.value, 0, max); wi.value = wr.value = v;
        send({ type:"wager", amt:v }); toast("Wager locked: " + fmtPts(v), "good", 1500);
      };
    }
    var fa = $("#fAns");
    if(fa){
      // send what's typed so far (quietly), so time running out doesn't lose an answer nobody submitted
      var draftT = null;
      fa.addEventListener("input", function(){ if(draftT) return; draftT = setTimeout(function(){ draftT = null; net.send({ type:"draft", text:fa.value }); }, 400); });
      $("#fGo").onclick = function(){ var v = fa.value.trim(); if(!v){ toast("Type an answer first", "bad"); return; } send({ type:"final", text:v }); sentFinal = v; fa.blur(); toast("Answer sent!", "good", 1200); };
    }
    var b = $("#buzzer");
    if(b){
      // ONLY A FINGER ON THE SCREEN BUZZES on a touch-screen device. Keyboard keys and trackpad/mouse clicks are ignored
      // there: iPads in keyboard cases (folded back, or held with fingers on the keys) were buzzing in by themselves.
      // A computer with no touch screen can still click or press the space bar.
      // The touch must also land inside the round button (not the square corners around it).
      b.addEventListener("touchstart", function(e){
        e.preventDefault(); LAST_TOUCH = Date.now();
        var tc = e.changedTouches && e.changedTouches[0], r = b.getBoundingClientRect(), info = "touch";
        if(tc){
          var cx = r.left + r.width/2, cy = r.top + r.height/2, dist = Math.sqrt(Math.pow(tc.clientX - cx, 2) + Math.pow(tc.clientY - cy, 2));
          info = "touch, " + Math.round(100 * dist / (r.width/2)) + "% out from center" + (e.touches && e.touches.length > 1 ? ", " + e.touches.length + " fingers down" : "") +
            (tc.radiusX ? ", size " + Math.round(tc.radiusX) : "") + (tc.force ? ", force " + tc.force.toFixed(2) : "");
          if(dist > r.width/2 * 1.04){ ignored("touch outside the button"); return; }
        }
        buzz(info);
      }, { passive:false });
      b.addEventListener("mousedown", function(e){
        e.preventDefault();
        if(Date.now() - LAST_TOUCH < 1000) return;   // the pretend click a tablet sends after every tap
        if(HAS_TOUCH){ ignored("trackpad or mouse click"); return; }
        buzz("mouse click");
      });
    }
  }
  // tell the board about an ignored press (at most every 2 s) so the Buzz log shows it
  var lastIgnored = 0;
  function ignored(what){
    if(!ST || ST.you==null || (ST.phase!=="open" && ST.phase!=="reading")) return;
    if(Date.now() - lastIgnored < 2000) return; lastIgnored = Date.now();
    net.send({ type:"ignored", how:what });
  }
  function buzz(how){
    if(!ST || ST.you==null) return;
    var now = Date.now();
    if(now < earlyUntil) return;
    if(ST.phase==="reading"){
      earlyUntil = now + 800;   // buzzing before the buzzers open costs a short lockout, like the TV show
      var b = $("#buzzer"), s = $("#bsub");
      if(b){ b.className = "buzzer early"; b.querySelector("span").textContent = "TOO EARLY!"; }
      if(s) s.textContent = "Wait for the buzzers to open";
      setTimeout(function(){ if(ST.phase==="reading") render(true); }, 820);
      return;
    }
    if(ST.phase==="open" && ST.locked.indexOf(ST.you)<0 && !pending){
      pending = true; net.send({ type:"buzz", how:how||"" });
      var b2 = $("#buzzer"); if(b2){ b2.className = "buzzer sent"; b2.querySelector("span").textContent = "…"; }
      setTimeout(function(){ if(pending && ST.phase==="open"){ pending = false; render(true); } }, 2500);
    }
  }
  document.addEventListener("keydown", function(e){
    if(/^(input|textarea)$/i.test(e.target.tagName)) return;
    if(e.key===" ") e.preventDefault();
    if(HAS_TOUCH){ if(!e.repeat) ignored("keyboard key (" + (e.key===" " ? "space bar" : e.key) + ")"); return; }   // touch screens: tap only
    if(e.key===" " && !e.repeat) buzz("space bar");
  });
  function liveBits(){
    var sl = $("#standLive"); if(sl) sl.innerHTML = standings();
    var ws = $("#wStat"); if(ws && ST.fin) ws.textContent = ST.fin.wager!=null ? "Wager locked: " + fmtPts(ST.fin.wager) + " — you can change it until the clue appears" : "";
    var fs = $("#fStat"); if(fs && ST.fin) fs.textContent = ST.fin.answer ? "✓ Sent: “" + ST.fin.answer + "” — you can change it until time runs out" : "Not sent yet";
  }
  function render(force){
    if(!ST){
      renderConn();
      var tb = $("#tbody");
      if(tb) tb.innerHTML = '<div class="tmsg big">Connecting to game ' + esc(code) + '\u2026</div>' + (Date.now() - startedAt > 8000 ? connectHelp("team") : '');
      return;
    }
    renderHead(); renderConn();
    var b = bodyFor();
    if(force || b.key===null || b.key!==lastBodyKey){ $("#tbody").innerHTML = b.html; lastBodyKey = b.key; bind(); }
    liveBits(); tickTimer();
  }
  function tickTimer(){
    var f = $("#tfill"), n = $("#tnum"); if(!f || !ST || !ST.timer) return;
    var left = Math.max(0, ST.timer.left - (Date.now() - timerRecv));
    f.style.width = Math.max(0, Math.min(100, left / ST.timer.total * 100)) + "%"; f.className = left < 5000 ? "low" : "";
    n.textContent = Math.ceil(left/1000);
  }
  setInterval(tickTimer, 200);
  var startedAt = Date.now();
  setInterval(function(){ if(!ST) render(); }, 1000);
  render();
}
