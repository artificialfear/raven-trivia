/* ============================================================
   EFFECTS — buzz flash, floating score changes, count-up, confetti, snow, looping music.
   Everything here sits on top of the page (pointer-events: none) and cleans up after itself.
============================================================ */

/* ---------- full-screen flash in a team's color when it buzzes in ---------- */
function flashTeam(color, name, sub){
  var d = document.createElement("div");
  d.className = "flash"; d.style.setProperty("--tc", color);
  d.innerHTML = '<div class="flash-in"><div class="flash-name">' + esc(name) + '</div>' + (sub ? '<div class="flash-sub">' + esc(sub) + '</div>' : '') + '</div>';
  document.body.appendChild(d);
  setTimeout(function(){ d.remove(); }, 1500);
}

/* ---------- scores: count up/down and float "+400" off the card ---------- */
var PREV_SCORES = null;
function animateScores(teams){
  var now = teams.map(function(t){ return t.score; });
  if(PREV_SCORES && PREV_SCORES.length===now.length){
    now.forEach(function(score, i){
      var from = PREV_SCORES[i]; if(from===score) return;
      var card = document.querySelector('.team[data-team="' + i + '"]'); if(!card) return;
      var num = card.querySelector(".tscore"), d = score - from;
      var f = document.createElement("div");
      f.className = "delta " + (d>0 ? "up" : "down"); f.textContent = (d>0 ? "+" : "−") + Math.abs(d).toLocaleString("en-US");
      card.appendChild(f); setTimeout(function(){ f.remove(); }, 1600);
      card.classList.add(d>0 ? "gain" : "loss");
      var t0 = performance.now(), dur = 700;
      (function step(){
        var k = Math.min(1, (performance.now() - t0) / dur), e = 1 - Math.pow(1 - k, 3);
        if(num.isConnected) num.textContent = fmtPts(Math.round(from + (score - from) * e));
        if(k<1) requestAnimationFrame(step);
      })();
    });
  }
  PREV_SCORES = now;
}

/* ---------- confetti for the winner ---------- */
function confetti(colors, ms){
  var cv = document.createElement("canvas"); cv.className = "confetti";
  document.body.appendChild(cv);
  var ctx = cv.getContext("2d"), W, H, parts = [], t0 = performance.now(), dur = ms || 4500;
  function size(){ W = cv.width = window.innerWidth; H = cv.height = window.innerHeight; }
  size(); window.addEventListener("resize", size);
  for(var i=0;i<130;i++) parts.push({ x: Math.random()*W, y: -20 - Math.random()*H*0.8, w: 6 + Math.random()*8, h: 8 + Math.random()*10,
    vx: -1.5 + Math.random()*3, vy: 2 + Math.random()*3.5, r: Math.random()*6.28, vr: -0.2 + Math.random()*0.4, c: colors[i % colors.length] });
  (function frame(){
    var el = performance.now() - t0;
    ctx.clearRect(0, 0, W, H);
    parts.forEach(function(p){
      p.x += p.vx + Math.sin((el/400) + p.r) * 0.6; p.y += p.vy; p.r += p.vr;
      if(p.y > H + 20 && el < dur - 1500){ p.y = -20; p.x = Math.random()*W; }
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.globalAlpha = el > dur - 800 ? Math.max(0, (dur - el)/800) : 1;
      ctx.fillRect(-p.w/2, -p.h/2, p.w, p.h); ctx.restore();
    });
    if(el < dur && cv.isConnected) requestAnimationFrame(frame); else { cv.remove(); window.removeEventListener("resize", size); }
  })();
}

/* ---------- falling snow (winter theme) ---------- */
function setSnow(on, count){
  var layer = document.getElementById("snow");
  if(!on){ if(layer) layer.remove(); return; }
  if(layer) return;
  layer = document.createElement("div"); layer.id = "snow";
  var h = "", n = count || 45;
  for(var i=0;i<n;i++){
    var size = 6 + Math.random()*12, dur = 9 + Math.random()*12, left = Math.random()*100, drift = -40 + Math.random()*80;
    h += '<i style="left:' + left.toFixed(1) + '%;font-size:' + size.toFixed(0) + 'px;animation-duration:' + dur.toFixed(1) + 's;animation-delay:-' + (Math.random()*dur).toFixed(1) +
      's;opacity:' + (0.35 + Math.random()*0.45).toFixed(2) + ';--drift:' + drift.toFixed(0) + 'px">' + (Math.random()<0.35 ? "❄" : "●") + '</i>';
  }
  layer.innerHTML = h; document.body.appendChild(layer);
}
function applyGameTheme(theme){
  var t = theme || "classic";
  THEMES.forEach(function(x){ document.body.classList.remove("theme-" + x); });
  document.body.classList.add("theme-" + t);
  setSnow(t==="winter", document.body.classList.contains("teammode") ? 22 : 45);
}

/* ---------- looping music (the final round's think track) ---------- */
var LOOP = null, LOOP_NAME = "";
function playLoop(name, vol){
  if(LOOP_NAME===name && LOOP) return;
  stopLoop(); if(!soundOn()) return;
  vol = vol==null ? 0.7 : vol;
  loadSounds();
  var b = BUF["loop:" + name];
  if(b){ LOOP = { web: playBuf(b, vol, true) }; LOOP_NAME = name; return; }   // Web Audio: works without a fresh tap
  try{
    var v = (window.SOUND_VER||{})[name];
    // WAV loops without a gap; MP3 adds silence at the seam
    LOOP = new Audio("sounds/" + name + ".wav" + (v ? "?v=" + v : "")); LOOP.loop = true; LOOP.volume = vol; LOOP_NAME = name;
    var p = LOOP.play(); if(p && p.catch) p.catch(function(){});
  }catch(e){}
}
function stopLoop(){
  if(LOOP){ try{ if(LOOP.web) LOOP.web.stop(); else LOOP.pause(); }catch(e){} }
  LOOP = null; LOOP_NAME = "";
}

/* ---------- a different buzzer pitch for every team ---------- */
var BUZZ_PITCH = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1397, 1568];
function buzzSound(team){
  if(!soundOn()) return;
  var f = BUZZ_PITCH[(team||0) % BUZZ_PITCH.length];
  tone([f, f*1.5, f*2], 0.16, "square", 0.15, 0.07);
}
