/* ============================================================
   CORE — helpers shared by the board, the team buzzers and the host remote.
============================================================ */
"use strict";
var $ = function(s, r){ return (r||document).querySelector(s); };
var $$ = function(s, r){ return Array.prototype.slice.call((r||document).querySelectorAll(s)); };
function esc(s){ return String(s==null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }
var store = {
  get: function(k, d){ try{ var v = localStorage.getItem(k); return v==null ? d : JSON.parse(v); }catch(e){ return d; } },
  set: function(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} },
  del: function(k){ try{ localStorage.removeItem(k); }catch(e){} }
};
var QS = new URLSearchParams(location.search);
var TEAM_COLORS = ["#e5484d","#2f80ed","#2fbf5b","#a259d9","#f2994a","#14a3a3","#e0569b","#c9a400","#a0522d","#7fa31a"];
var MAX_TEAMS = 10, MAX_CATS = 8, MAX_ROWS = 8;
function fmtPts(n){ n = Math.round(+n||0); return (n<0 ? "−" : "") + Math.abs(n).toLocaleString("en-US"); }
function clamp(n, lo, hi){ n = Math.round(+n); if(isNaN(n)) n = lo; return Math.max(lo, Math.min(hi, n)); }
function plural(n, w){ return n + " " + w + (n===1 ? "" : "s"); }

/* ---------- theme ---------- */
function applyTheme(){ document.documentElement.setAttribute("data-theme", store.get("rt_theme", "dark")); }
function toggleTheme(){ store.set("rt_theme", store.get("rt_theme","dark")==="dark" ? "light" : "dark"); applyTheme(); }
applyTheme();

/* ---------- toasts & modals ---------- */
function toast(msg, cls, ms){
  var box = $("#toasts"); if(!box) return;
  var d = document.createElement("div"); d.className = "toast " + (cls||""); d.innerHTML = msg;
  box.appendChild(d); setTimeout(function(){ d.classList.add("out"); }, ms || 2600); setTimeout(function(){ d.remove(); }, (ms || 2600) + 400);
}
function modal(html, opts){
  opts = opts || {};
  var root = $("#modalRoot"); root.innerHTML = "";
  var m = document.createElement("div"); m.className = "modal" + (opts.wide ? " wide" : "");
  m.innerHTML = '<div class="modal-in">' + html + '</div>';
  root.appendChild(m);
  m.addEventListener("click", function(e){
    if(e.target===m && !opts.sticky){ closeModal(); return; }
    var c = e.target.closest("[data-m='close']"); if(c) closeModal();
  });
  return m;
}
function closeModal(){ var r = $("#modalRoot"); if(r) r.innerHTML = ""; }
// ask for a number (board and host remote use this for manual wagers / custom points)
function askNumber(title, sub, def, min, max, cb){
  var m = modal('<h2>' + esc(title) + '</h2><p class="dim">' + esc(sub||"") + '</p>' +
    '<input type="number" inputmode="numeric" id="askNum" class="bigin" value="' + esc(def) + '" min="' + min + '" max="' + max + '">' +
    '<div class="row"><button class="btn good" id="askOk">OK</button><button class="btn ghost" data-m="close">Cancel</button></div>');
  var inp = $("#askNum", m); setTimeout(function(){ try{ inp.focus(); inp.select(); }catch(e){} }, 50);
  function ok(){ var v = clamp(inp.value, min, max); closeModal(); cb(v); }
  $("#askOk", m).onclick = ok;
  inp.addEventListener("keydown", function(e){ if(e.key==="Enter") ok(); });
}

/* ---------- shown on a team iPad or the host remote when it can't reach the board ---------- */
function connectHelp(role){
  return '<div class="connhelp"><b>Still connecting?</b><ol>' +
    '<li>Put this ' + (role==="host" ? "phone or iPad" : "device") + ' on the <b>same Wi-Fi network as the board</b>. Cellular data, or a different Wi-Fi (staff, guest), often can\'t reach it.</li>' +
    '<li>Make sure the game is open on the board, and that the code matches the board\'s \ud83d\udcf1 Join button.</li>' +
    (role==="host" ? '<li>If the board was set up again, scan the \ud83c\udf9b Host code on the board again.</li>' : '') +
    '<li>Reload this page.</li></ol></div>';
}

/* ---------- fit long clue text into its box ---------- */
function fitText(el, maxPx, minPx){
  if(!el) return;
  var size = maxPx; el.style.fontSize = size + "px";
  var guard = 60;
  while(guard-- > 0 && size > minPx && (el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2)){
    size = Math.max(minPx, Math.floor(size * 0.92)); el.style.fontSize = size + "px";
  }
}

// largest whole-pixel size at which el fits inside box (by its real height, and with no word wider than the box)
function fitInBox(el, box, maxPx, minPx){
  var cs = getComputedStyle(box);
  var availH = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  var lo = minPx, hi = maxPx, best = minPx;
  while(lo <= hi){
    var mid = Math.floor((lo + hi) / 2);
    el.style.fontSize = mid + "px";
    if(el.offsetHeight <= availH && el.scrollWidth <= el.clientWidth + 1){ best = mid; lo = mid + 1; } else hi = mid - 1;
  }
  el.style.fontSize = best + "px";
  return best;
}

/* ---------- full screen (prefixed APIs for older browsers) ---------- */
function fsSupported(){ var d = document.documentElement; return !!(d.requestFullscreen || d.webkitRequestFullscreen || d.msRequestFullscreen); }
function fsActive(){ return !!(document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement); }
function toggleFullscreen(){
  try{
    if(fsActive()){ (document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen).call(document); }
    else { var d = document.documentElement; (d.requestFullscreen || d.webkitRequestFullscreen || d.msRequestFullscreen).call(d); }
  }catch(e){}
}

/* ---------- QR code (svg) ---------- */
function qrSvg(text){
  try{ var q = qrcode(0, "M"); q.addData(text); q.make(); return q.createSvgTag({cellSize:4, margin:2, scalable:true}); }
  catch(e){ return ""; }
}

/* ============================================================
   QUESTION SETS
   One clue per line:   Category | Points | Clue | Answer      (Points may be blank: 100, 200, 300… by order)
   Final round line:    Final: Category name | | Clue | Answer
   Optional 5th column: DD (or x / yes) makes that clue a Daily Double.
   Lines copied from Google Sheets (tab-separated) work as is. "#" lines are comments; "# Set: Name" names the set.
============================================================ */
function splitCells(line){
  var cells = line.indexOf("\t")>=0 ? line.split("\t") : line.split("|");
  return cells.map(function(c){
    c = c.trim();
    if(c.length>1 && c[0]==='"' && c[c.length-1]==='"') c = c.slice(1,-1).replace(/""/g,'"').trim();
    return c;
  });
}
var isNum = function(s){ return /^\$?\d[\d,]*$/.test((s||"").trim()); };
var num = function(s){ return parseInt(String(s).replace(/[$,]/g,""), 10) || 0; };
var isDD = function(s){ return /^(dd|x|yes|y|true|daily ?double|✓|✔)$/i.test((s||"").trim()); };
function parseSet(text){
  var cats = [], byName = {}, warnings = [], fin = null, name = "", theme = "";
  (text||"").split(/\r?\n/).forEach(function(line, i){
    var l = line.trim(); if(!l) return;
    if(l[0]==="#"){
      var m = /^#\s*Set:\s*(.+)$/i.exec(l); if(m && !name) name = m[1].trim();
      var tm = /^#\s*Theme:\s*(\w+)/i.exec(l); if(tm) theme = tm[1].toLowerCase();
      return;
    }
    var c = splitCells(line);
    while(c.length && c[c.length-1]==="") c.pop();
    if(!c.length) return;
    var th = /^theme\s*[:\-]?\s*(\w+)?$/i.exec(c[0]);   // "Theme: Winter" in column A (or "Theme" | "Winter")
    if(th && c.length<=2){ theme = (th[1] || c[1] || "").toLowerCase().trim(); return; }
    if(/^category$/i.test(c[0]) || /^(clue|question)$/i.test(c[2]||"")) return;   // header row from a sheet
    var cat, pts = "", q, a, dd = "", img = "";
    if(c.length===3 && !isNum(c[1])){ cat = c[0]; q = c[1]; a = c[2]; }
    else { cat = c[0]; pts = c[1]||""; q = c[2]||""; a = c[3]||""; dd = c[4]||""; img = imgURL(c[5]||""); }
    if(dd && !isDD(dd) && !img && /^https?:\/\//i.test(dd)){ img = imgURL(dd); dd = ""; }   // picture link typed one column early
    var fm = /^final(?:\s*(?:round|jeopardy|question|clue))?\s*(?:[:\-–—]\s*(.*))?$/i.exec(cat);
    if(fm){
      if(!q){ warnings.push("Line " + (i+1) + ": the final round needs a clue."); return; }
      fin = { cat: (fm[1]||"").trim() || (pts && !isNum(pts) ? pts : "Final Round"), q: q, a: a, img: img };
      if(!a) warnings.push("Line " + (i+1) + ": the final clue has no answer.");
      return;
    }
    if(!cat || !q){ warnings.push("Line " + (i+1) + ": needs a category and a clue."); return; }
    if(pts && !isNum(pts)){ warnings.push("Line " + (i+1) + ": “" + pts + "” isn't a point value, so it was numbered automatically."); pts = ""; }
    var key = cat.toLowerCase();
    if(!byName[key]){ byName[key] = { name: cat, clues: [] }; cats.push(byName[key]); }
    var C = byName[key];
    if(!a) warnings.push("Line " + (i+1) + ": no answer (“" + q.slice(0,40) + "”).");
    if((c[5]||"") && !img) warnings.push("Line " + (i+1) + ": the picture link isn't a web address (it should start with https://).");
    C.clues.push({ v: pts ? num(pts) : 0, q: q, a: a, dd: isDD(dd), img: img });
  });
  cats.forEach(function(C){
    C.clues.forEach(function(x, r){ if(!x.v) x.v = (r+1) * 100; });
    C.clues.sort(function(x, y){ return x.v - y.v; });
  });
  if(cats.length > MAX_CATS) warnings.push("Only the first " + MAX_CATS + " categories fit on the board.");
  if(cats.some(function(C){ return C.clues.length > MAX_ROWS; })) warnings.push("Only the first " + MAX_ROWS + " clues of a category fit on the board.");
  if(theme && THEMES.indexOf(theme)<0){ warnings.push("Unknown theme \u201c" + theme + "\u201d (try: " + THEMES.join(", ") + ")."); theme = ""; }
  return { name: name, theme: theme, cats: cats.slice(0, MAX_CATS).map(function(C){ return { name: C.name, clues: C.clues.slice(0, MAX_ROWS) }; }), fin: fin, warnings: warnings };
}
var THEMES = ["classic", "winter"];
// picture links: Google Drive share links become a direct image address; anything else must be a web address
function imgURL(u){
  u = String(u||"").trim(); if(!/^https?:\/\//i.test(u)) return "";
  var m = /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]{20,})/.exec(u) || /docs\.google\.com\/uc\?(?:export=\w+&)?id=([\w-]{20,})/.exec(u);
  return m ? "https://drive.google.com/thumbnail?id=" + m[1] + "&sz=w1600" : u;
}
function imgTag(src, cls){ return src ? '<img class="' + (cls||"cimg") + '" src="' + esc(src) + '" alt="" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'">' : ''; }
function preloadImages(urls){ urls.forEach(function(u){ if(u){ var im = new Image(); im.referrerPolicy = "no-referrer"; im.src = u; } }); }
function setSummary(p){
  var n = p.cats.reduce(function(s, C){ return s + C.clues.length; }, 0);
  var pics = p.cats.reduce(function(s, C){ return s + C.clues.filter(function(x){ return x.img; }).length; }, 0) + (p.fin && p.fin.img ? 1 : 0);
  return plural(p.cats.length, "category").replace("categorys","categories") + " · " + plural(n, "clue") + (pics ? " · " + plural(pics, "picture") : "") + (p.fin ? " · final round ✓" : " · no final round") + (p.theme && p.theme!=="classic" ? " · " + p.theme + " theme" : "");
}

/* ---------- Google Sheet sets (same approach as Grudgeball) ---------- */
function parseCSV(text){
  var rows = [], row = [], cell = "", q = false;
  for(var i=0;i<text.length;i++){
    var ch = text[i];
    if(q){ if(ch==='"'){ if(text[i+1]==='"'){ cell += '"'; i++; } else q = false; } else cell += ch; }
    else if(ch==='"') q = true;
    else if(ch===','){ row.push(cell); cell = ""; }
    else if(ch==='\n' || ch==='\r'){ if(ch==='\r' && text[i+1]==='\n') i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if(cell!=="" || row.length){ row.push(cell); rows.push(row); }
  return rows;
}
function sheetIdOf(url){ var m = /\/d\/([a-zA-Z0-9_-]{20,})/.exec(url||""); return m ? m[1] : (/^[a-zA-Z0-9_-]{30,}$/.test((url||"").trim()) ? url.trim() : ""); }
function fetchTab(id, name){
  var u = "https://docs.google.com/spreadsheets/d/" + id + "/gviz/tq?tqx=out:csv&headers=0&sheet=" + encodeURIComponent(name) + "&cachebust=" + Date.now();
  return fetch(u, {cache:"no-store"}).catch(function(){
    throw new Error("Couldn't reach the sheet. Make sure sharing is set to “Anyone with the link: Viewer” and this device is online.");
  }).then(function(r){
    return r.text().then(function(t){
      if(!r.ok || /^\s*<(!doctype|html)/i.test(t)) throw new Error("The sheet isn't public. In Google Sheets: Share → General access → “Anyone with the link: Viewer”.");
      return parseCSV(t);
    });
  });
}
function sheetRowsToText(rows){
  var cell = function(v){ return (v||"").replace(/[\t\r\n]+/g, " ").trim(); };
  return rows.filter(function(r){ return cell(r[0]); }).map(function(r){ return [0,1,2,3,4,5].map(function(k){ return cell(r[k]); }).join("\t"); }).join("\n");
}

/* ---------- sounds: recorded files where we have them, a small synth for the rest ---------- */
var SOUND_FILES = { correct:"correct", wrong:"incorrect", win:"victory", pick:"select", final:"final-round", dd:"dd", timeup:"timeup" };
var SND = {}, actx = null;
function soundOn(){ return store.get("rt_sound", true); }
function getAC(){ if(!actx){ try{ actx = new (window.AudioContext || window.webkitAudioContext)(); }catch(e){} } if(actx && actx.state==="suspended"){ try{ actx.resume(); }catch(e){} } return actx; }
function tone(freqs, dur, type, vol, gap){
  var ac = getAC(); if(!ac) return;
  var t = ac.currentTime + 0.01;
  freqs.forEach(function(f, i){
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = type || "square"; o.frequency.value = f;
    var st = t + i * (gap==null ? dur : gap);
    g.gain.setValueAtTime(0.0001, st); g.gain.exponentialRampToValueAtTime(vol || 0.18, st + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, st + dur);
    o.connect(g); g.connect(ac.destination); o.start(st); o.stop(st + dur + 0.05);
  });
}
var SYNTH = {
  buzz: function(){ tone([880, 1320], 0.18, "square", 0.16, 0.09); },
  dd: function(){ tone([392, 523, 659, 784, 1047], 0.16, "triangle", 0.22, 0.09); },
  timeup: function(){ tone([220, 165], 0.35, "sawtooth", 0.12, 0.3); },
  open: function(){ tone([660], 0.12, "sine", 0.18); },
  join: function(){ tone([523, 784], 0.1, "sine", 0.14, 0.08); },
  tick: function(){ tone([1200], 0.04, "square", 0.05); },
  correct: function(){ tone([523, 659, 784], 0.14, "triangle", 0.2, 0.1); },
  wrong: function(){ tone([196, 147], 0.25, "square", 0.12, 0.2); },
  win: function(){ tone([523, 659, 784, 1047, 784, 1047], 0.2, "triangle", 0.2, 0.15); },
  pick: function(){ tone([700], 0.06, "square", 0.08); },
  final: function(){ tone([392, 494, 587, 784], 0.25, "triangle", 0.2, 0.18); }
};
/* Recorded sounds play through the same Web Audio channel as the beeps. Before, they used <audio> tags, and some
   browsers (ViewBoards, iPads) refuse an <audio> tag that starts without a fresh tap on that screen. A game run from the
   host remote rarely taps the board, so the board fell back to beeps. Web Audio only needs ONE tap (Start), then every
   sound works, whatever triggers it. */
var BUF = {}, BUF_LOADING = false;
function loadSounds(){
  if(BUF_LOADING) return; var ac = getAC(); if(!ac || !window.fetch) return; BUF_LOADING = true;
  var list = Object.keys(SOUND_FILES).map(function(k){ return { k:k, url:"sounds/" + SOUND_FILES[k] + ".mp3" }; });
  list.push({ k:"loop:think", url:"sounds/think.wav" });
  list.forEach(function(it){
    var f = it.url.split("/").pop().replace(/\.\w+$/, ""), v = (window.SOUND_VER||{})[f];
    fetch(it.url + (v ? "?v=" + v : "")).then(function(r){ return r.arrayBuffer(); }).then(function(ab){
      // the callback form works on older Safari too
      ac.decodeAudioData(ab, function(b){ BUF[it.k] = b; }, function(){});
    }).catch(function(){});
  });
}
function playBuf(b, vol, loop){
  var ac = getAC(); if(!ac || !b) return null;
  var src = ac.createBufferSource(), g = ac.createGain();
  src.buffer = b; src.loop = !!loop; g.gain.value = vol==null ? 1 : vol;
  src.connect(g); g.connect(ac.destination); src.start(0);
  return src;
}
// any tap or key on the page wakes the sound up (and starts loading the recorded sounds)
["pointerdown", "touchstart", "keydown"].forEach(function(ev){
  document.addEventListener(ev, function(){ var ac = getAC(); if(ac){ try{ var b = ac.createBuffer(1, 1, 22050); playBuf(b, 0); }catch(e){} } loadSounds(); }, { capture:true, passive:true });
});
function sfx(k){
  if(!soundOn()) return;
  var f = SOUND_FILES[k];
  if(f){
    loadSounds();
    if(BUF[k] && getAC()){ playBuf(BUF[k], 1); return; }
    // not decoded yet (the first second or two after the page opens): try the plain <audio> way, then a beep
    try{
      if(!SND[k]){ var v = (window.SOUND_VER||{})[f]; SND[k] = new Audio("sounds/" + f + ".mp3" + (v ? "?v=" + v : "")); SND[k].preload = "auto"; }
      var a = SND[k]; a.currentTime = 0;
      var p = a.play(); if(p && p.catch) p.catch(function(){ if(SYNTH[k]) SYNTH[k](); });
      return;
    }catch(e){}
  }
  if(SYNTH[k]) SYNTH[k]();
}
