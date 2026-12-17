/* ============================================================
   SETUP SCREEN — pick a set, teams and rules; edit sets; connect a Google Sheet.
============================================================ */
function sheetStatus(){
  if(!SHEET.id) return "Not connected";
  var when = SHEET.synced ? new Date(SHEET.synced).toLocaleString([], {month:"short", day:"numeric", hour:"numeric", minute:"2-digit"}) : "never";
  return "Google Sheet: " + plural(SHEET.order.length, "set") + " · synced " + when + (SHEET.error ? " · ⚠ " + SHEET.error : "");
}
function syncSheet(quiet){
  if(!SHEET.id) return Promise.resolve(false);
  return fetchTab(SHEET.id, "Game Sets").then(function(idx){
    if(!idx.length || (idx[0][0]||"").trim().toLowerCase()!=="game sets") throw new Error("Add a tab named “Game Sets” with “Game Sets” in A1, then list the tabs to load under it.");
    var names = idx.slice(1).map(function(r){ return (r[0]||"").trim(); }).filter(Boolean);
    if(!names.length) throw new Error("The “Game Sets” tab doesn't list any tabs yet.");
    // Google returns the FIRST tab for a tab name that doesn't exist, so compare against that
    return fetchTab(SHEET.id, "\u0000no-such-tab\u0000").then(function(firstRows){
      var first = JSON.stringify(firstRows), sets = {}, missing = [];
      return names.reduce(function(pr, n, k){
        return pr.then(function(){ return fetchTab(SHEET.id, n).then(function(rows){
          if(k>0 && JSON.stringify(rows)===first){ missing.push(n); return; }
          sets[n] = sheetRowsToText(rows);
        }); });
      }, Promise.resolve()).then(function(){
        SHEET.sets = sets; SHEET.order = names.filter(function(n){ return sets[n]!=null; }); SHEET.synced = Date.now();
        SHEET.error = missing.length ? ("Tab" + (missing.length>1 ? "s" : "") + " not found: " + missing.join(", ")) : "";
        store.set("rt_sheet", SHEET);
        // a browser where nobody has picked a set yet starts on the sheet's first set
        if(!setSource(CFG.set) || (!CFG.setChosen && SHEET.order.length)){ CFG.set = SHEET.order[0] || allSetNames()[0] || ""; saveCfg(); }
        if(!quiet) toast("📄 Synced " + plural(SHEET.order.length, "set") + " from your Google Sheet", "good");
        return true;
      });
    });
  }).catch(function(e){
    SHEET.error = e.message; store.set("rt_sheet", SHEET);
    if(!quiet) toast("📄 " + esc(e.message), "bad", 5000);
    return false;
  }).then(function(r){
    var a = document.activeElement, typing = a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.closest && a.closest("#setup");
    if(SCREEN==="setup" && !typing) renderSetup();   // while a name is being typed, the new set list shows on the next redraw
    return r;
  });
}
function openSheetPanel(){
  var m = modal('<h2>📄 Question sets from a Google Sheet</h2>' +
    '<p>Keep your sets in a Google Sheet and every board (and anyone you share the link with) gets the latest version.</p>' +
    '<ol><li>In the sheet: <b>Share → General access → “Anyone with the link” → Viewer</b>.</li>' +
    '<li>Make a tab named <b>Game Sets</b>: type <b>Game Sets</b> in A1 and list the tabs to load under it, one per row.</li>' +
    '<li>Each game gets its own tab: <b>A</b> Category, <b>B</b> Points, <b>C</b> Clue, <b>D</b> Answer, <b>E</b> DD (optional), <b>F</b> Picture link (optional). A header row is fine. Leave Points blank to number them 100, 200, 300…</li>' +
    '<li>For the winter look, add a row with <b>Theme: Winter</b> in column A.</li>' +
    '<li>For the final round, put <b>Final</b> in column A, the final category in column B, then the clue and answer.</li>' +
    '<li>Paste the sheet\'s link here and tap <b>Connect</b>. After you edit the sheet, tap <b>↻ Sync</b>.</li></ol>' +
    '<div class="row"><input type="text" id="sheetUrl" style="flex:1" placeholder="https://docs.google.com/spreadsheets/d/…" value="' + esc(SHEET.url||"") + '"></div>' +
    '<div class="dim" id="sheetPanelStatus">' + esc(sheetStatus()) + '</div>' +
    '<div class="row wrap"><button class="btn good" id="sheetConnect">' + (SHEET.id ? "↻ Sync now" : "Connect") + '</button>' +
    (SHEET.id ? '<button class="btn" id="sheetOpen">Open the sheet</button><button class="btn bad" id="sheetOff">Disconnect</button>' : '') +
    '<button class="btn ghost" data-m="close">Close</button></div>', { wide:true });
  $("#sheetConnect", m).onclick = function(){
    var url = $("#sheetUrl", m).value.trim(), id = sheetIdOf(url);
    if(!id){ toast("That doesn't look like a Google Sheets link", "bad"); return; }
    if(id!==SHEET.id) SHEET = { url:url, id:id, sets:{}, order:[], synced:0, error:"" };
    $("#sheetPanelStatus", m).textContent = "Loading…";
    syncSheet(false).then(function(){ var st = $("#sheetPanelStatus"); if(st) st.textContent = sheetStatus(); });
  };
  var op = $("#sheetOpen", m); if(op) op.onclick = function(){ window.open("https://docs.google.com/spreadsheets/d/" + SHEET.id + "/edit", "_blank"); };
  var off = $("#sheetOff", m); if(off) off.onclick = function(){
    SHEET = { url:"", id:"", sets:{}, order:[], synced:0, error:"" }; store.set("rt_sheet", SHEET);
    if(!setSource(CFG.set)) CFG.set = allSetNames()[0] || "";
    saveCfg(); closeModal(); renderSetup(); toast("Google Sheet disconnected");
  };
}

var SET_TEMPLATE = [
  "# One clue per line:  Category | Points | Clue | Answer",
  "# Leave Points empty to number them 100, 200, 300…  Add | DD after the answer to force a Daily Double.",
  "# Final round:  Final: Category name | | Clue | Answer",
  "# Picture:  Category | Points | Clue | Answer | | https://picture-link   (Google Drive links work if the file is shared)",
  "# Theme: Winter     (or classic)",
  "# You can also paste rows straight from Google Sheets or Excel (columns A–D).",
  "Dynamics | 100 | What does forte (f) mean? | Loud",
  "Dynamics | 200 | What does piano (p) mean? | Soft",
  "Instruments | 100 | Which brass instrument uses a slide? | Trombone",
  "Instruments | 200 | Which woodwind uses no reed? | Flute",
  "Final: Composers | | This composer kept writing music after going deaf. | Beethoven"
].join("\n");

function openEditor(mode){
  // mode: "edit" (a set of mine), "copy" (copy a built-in/sheet set), "new"
  var src = setSource(CFG.set);
  var name = mode==="new" ? uniqueName("My new set") : mode==="copy" ? uniqueName(CFG.set + " (my copy)") : CFG.set;
  var text = mode==="new" ? SET_TEMPLATE : setText(CFG.set);
  if(mode==="copy") text = text.replace(/^#\s*Set:.*\n?/im, "");
  var m = modal('<h2>' + (mode==="edit" ? "✏️ Edit set" : mode==="copy" ? "⧉ Copy set to edit" : "＋ New set") + '</h2>' +
    '<div class="row"><label style="min-width:60px">Name</label><input type="text" id="edName" maxlength="60" style="flex:1" value="' + esc(name) + '"></div>' +
    '<p class="dim small">One clue per line: <b>Category | Points | Clue | Answer</b>. Leave Points empty to number them by order. Final round: <b>Final: Category | | Clue | Answer</b>. Add <b>| DD</b> after the answer to force a Daily Double, and a picture link after that (<b>| | https://…</b>) to show a picture with the clue. A line <b>Theme: Winter</b> gives the set the winter look. Pasting rows from Google Sheets works too.</p>' +
    '<textarea id="edText" spellcheck="false" wrap="off">' + esc(text) + '</textarea>' +
    '<div class="dim" id="edSum"></div><div id="edWarn" class="warnlist"></div>' +
    '<div class="row wrap"><button class="btn good" id="edSave">Save</button>' + (mode==="edit" ? '<button class="btn bad" id="edDel">Delete set</button>' : '') + '<button class="btn ghost" data-m="close">Cancel</button></div>' +
    '<p class="dim small">Sets you make here are saved on this device only. To use them on another board or share them, keep them in a Google Sheet instead.</p>', { wide:true, sticky:true });
  var ta = $("#edText", m);
  function refresh(){
    var p = parseSet(ta.value);
    $("#edSum", m).innerHTML = esc(setSummary(p)) + (p.cats.length ? ": " + p.cats.map(function(C){ return esc(C.name) + " (" + C.clues.length + ")"; }).join(", ") : "");
    $("#edWarn", m).innerHTML = p.warnings.slice(0, 8).map(function(w){ return "<div>⚠ " + esc(w) + "</div>"; }).join("") + (p.warnings.length>8 ? "<div>…and " + (p.warnings.length-8) + " more</div>" : "");
  }
  ta.addEventListener("input", refresh); refresh();
  $("#edSave", m).onclick = function(){
    var nn = cleanSetName($("#edName", m).value);
    if(!nn){ toast("Give the set a name", "bad"); return; }
    var other = setSource(nn);
    if(other && !(mode==="edit" && nn===CFG.set)){ toast("There's already a set called “" + esc(nn) + "”", "bad"); return; }
    if(!parseSet(ta.value).cats.length){ toast("Add at least one clue first", "bad"); return; }
    if(mode==="edit" && nn!==CFG.set) delete MYSETS[CFG.set];
    MYSETS[nn] = ta.value; saveMySets(); CFG.set = nn; saveCfg(); closeModal(); renderSetup(); toast("Saved “" + esc(nn) + "”", "good");
  };
  var del = $("#edDel", m);
  if(del) del.onclick = function(){
    confirmBox("Delete “" + CFG.set + "”?", "This can't be undone.", "Delete", function(){
      delete MYSETS[CFG.set]; saveMySets(); CFG.set = allSetNames()[0] || ""; saveCfg(); renderSetup(); toast("Set deleted");
    });
  };
}
function cleanSetName(n){ return String(n||"").replace(/\s+/g, " ").trim().slice(0, 60); }

function openHowTo(){
  modal('<h2>How Raven Trivia works</h2><ul>' +
    '<li><b>The board</b> (this screen, on the ViewBoard) runs the game. Each team joins on an iPad by scanning the code.</li>' +
    '<li>The team with the ★ picks a clue. Read it aloud, then tap <b>Open buzzers</b> (or turn on automatic opening). A team that buzzes before the buzzers open is locked out for a moment.</li>' +
    '<li>The first team in answers out loud. Tap <b>✓ Correct</b> or <b>✗ Wrong</b>. A wrong answer locks that team out and reopens the buzzers for everyone else. With \u201cTeams take turns\u201d (the default) the \u2605 moves to the next team after every clue; with \u201cLast team to answer correctly\u201d a correct answer takes it.</li>' +
    '<li><b>Daily Doubles</b> are hidden on the board. The team that finds one wagers on its iPad (up to its score, or the top clue value if that\'s more), then answers alone.</li>' +
    '<li><b>Final round:</b> every team wagers up to its score, sees the clue, and types its answer. You reveal and judge each team, lowest score first.</li>' +
    '<li>Tap a team\'s score card to fix its score, give it control, or rename it. While buzzers are open, tapping a card buzzes in for a team without a device (or press 1–9, and 0 for Team 10).</li>' +
    '<li><b>🎛 Host</b> lets you run everything from your own iPad, with the answers shown privately.</li>' +
    '<li><b>\u26a0 Penalty:</b> if a team gets help from the audience, tap its score card (or use the \u26a0 button on the host remote) to take away the penalty amount set in Rules. \u21b6 undoes it.</li>' +
    '<li><b>\ud83e\udd16 Practice mode</b> (checkbox under NEW GAME): robots buzz, wager and answer for every team without a device, so you can rehearse alone. Practice games aren\'t saved to Results history.</li>' +
    '<li><b>\ud83c\udfc6 Results history</b> keeps every finished game on this board; download it as a spreadsheet.</li>' +
    '<li>The game is saved on this board, so a refresh picks up where you left off. ↶ undoes the last scoring.</li></ul>' +
    '<div class="row"><button class="btn good" data-m="close">Got it</button></div>', { wide:true });
}

function renderSetup(){
  SCREEN = "setup";
  stopLoop(); setSnow(false); document.body.removeAttribute("data-gtheme"); THEMES.forEach(function(x){ document.body.classList.remove("theme-" + x); }); LAST_PHASE = null;
  var names = allSetNames(), src = setSource(CFG.set), p = parseSet(setText(CFG.set));
  function opt(v, l, sel){ return '<option value="' + esc(v) + '"' + (sel ? " selected" : "") + '>' + esc(l) + '</option>'; }
  var groups = [["sheet","📄 Google Sheet"],["mine","✏️ My sets (this device)"],["builtin","⭐ Built-in"]].map(function(g){
    var ns = names.filter(function(n){ return setSource(n)===g[0]; });
    return ns.length ? '<optgroup label="' + g[1] + '">' + ns.map(function(n){ return opt(n, n, n===CFG.set); }).join("") + '</optgroup>' : "";
  }).join("");
  var resume = S && S.phase!=="end";
  function sel(id, vals, cur, fmt){ return '<select id="' + id + '">' + vals.map(function(v){ return opt(v, fmt(v), v===cur); }).join("") + '</select>'; }
  var secs = function(v){ return v ? v + " seconds" : "No limit"; };
  var tn = "";
  for(var i=0;i<CFG.nTeams;i++) tn += '<div class="tin" style="--tc:' + TEAM_COLORS[i] + '"><span class="dot"></span><input type="text" data-tn="' + i + '" maxlength="20" value="' + esc(CFG.teams[i]||"") + '" placeholder="Team ' + (i+1) + '"></div>';
  $("#app").innerHTML = '<div id="setup">' +
    '<header class="sh"><div class="brand big">RAVEN <b>TRIVIA</b></div><div class="sp"></div>' +
      '<button class="btn ghost sm" id="histBtn">🏆 Results history' + (historyList().length ? ' (' + historyList().length + ')' : '') + '</button><button class="btn ghost sm" id="themeBtn" title="Light / dark">🌓</button>' +
      (fsSupported() ? '<button class="btn ghost sm" id="fsBtn" title="Full screen">⛶</button>' : '') + '</header>' +
    (resume ? '<div class="card resume"><div><b>Game in progress:</b> ' + esc(S.set) + '<br><span class="dim">' + S.teams.map(function(t){ return esc(t.name) + " " + fmtPts(t.score); }).join(" · ") + '</span></div><button class="btn good" id="resumeBtn">⟲ Resume game</button></div>' : '') +
    '<div class="cards">' +
    '<div class="card"><h3>Question set</h3><div class="row">' + (names.length ? '<select id="setSel" style="flex:1">' + groups + '</select>' : '<i>No sets yet</i>') + '</div>' +
      '<div class="dim">' + esc(setSummary(p)) + '</div>' +
      '<div class="catchips">' + p.cats.map(function(C){ return '<span class="chip">' + esc(C.name) + ' <i>' + C.clues.length + '</i></span>'; }).join("") + (p.fin ? '<span class="chip fin">Final: ' + esc(p.fin.cat) + '</span>' : '') + '</div>' +
      (p.warnings.length ? '<details class="warnlist"><summary>⚠ ' + plural(p.warnings.length, "note") + ' about this set</summary>' + p.warnings.map(function(w){ return "<div>" + esc(w) + "</div>"; }).join("") + '</details>' : '') +
      '<div class="row wrap">' + (src==="mine" ? '<button class="btn" id="editSet">✏️ Edit</button>' : '<button class="btn" id="copySet">⧉ Copy to edit</button>') +
      '<button class="btn" id="newSet">＋ New set</button><button class="btn" id="sheetBtn">📄 Google Sheet</button>' + (SHEET.id ? '<button class="btn" id="syncBtn">↻ Sync</button>' : '') + '</div>' +
      (SHEET.id ? '<div class="dim small">' + esc(sheetStatus()) + '</div>' : '') + '</div>' +
    '<div class="card"><h3>Teams</h3><div class="row"><label>Number of teams</label><div class="stepper"><button class="btn sm" id="tMinus">−</button><b>' + CFG.nTeams + '</b><button class="btn sm" id="tPlus">＋</button></div></div>' +
      '<div class="tgrid">' + tn + '</div>' +
      '</div>' +
    '<div class="card"><h3>Rules</h3><div class="opts">' +
      '<label>Daily Doubles</label>' + sel("optDD", [0,1,2,3], CFG.dd, function(v){ return v ? v + " hidden" : "None"; }) +
      '<label>Who picks next</label>' + sel("optPick", ["turns","correct"], CFG.pickRule, function(v){ return v==="turns" ? "Take turns" : "Last correct answer"; }) +
      '<label>Wrong answers</label>' + sel("optPen", ["1","0"], CFG.penalty ? "1" : "0", function(v){ return v==="1" ? "Lose points" : "Cost nothing"; }) +
      '<label>Audience-help penalty</label>' + sel("optPenAmt", PENALTY_AMOUNTS, CFG.penaltyAmt, function(v){ return "\u2212" + v + " points"; }) +
      '<label>Open buzzers</label>' + sel("optAuto", ["tap","0","2","4","6","8","auto"], CFG.autoOpen ? String(CFG.openAfter==null ? "auto" : CFG.openAfter) : "tap", function(v){ return v==="tap" ? "When I tap" : v==="0" ? "Right away" : v==="auto" ? "By clue length" : "After " + v + " seconds"; }) +
      '<label>Time to buzz in</label>' + sel("optBuzz", [5,10,15,20,0], CFG.buzzSecs, secs) +
      '<label>Time to answer</label>' + sel("optAns", [5,10,15,20,0], CFG.answerSecs, secs) +
      '<label>Final round</label>' + (p.fin ? sel("optFin", ["1","0"], CFG.finalOn ? "1" : "0", function(v){ return v==="1" ? "On" : "Off"; }) : '<span class="dim">This set has no final clue</span>') +
      '<label>Final answer time</label>' + sel("optFinT", [30,45,60,90,120], CFG.finalSecs, secs) +
      '<label>Look</label>' + sel("optLook", ["auto","classic","winter"], CFG.look, function(v){ return v==="auto" ? "From the set" + (p.theme && p.theme!=="classic" ? " (" + p.theme + ")" : "") : v==="winter" ? "\u2744 Winter" : "Classic"; }) +
      '<label>Finish by</label><div class="row wrap" style="margin:0;gap:4px"><input type="time" id="optFinish" value="' + esc(CFG.finishByDay===new Date().toDateString() ? CFG.finishBy : "") + '"><span class="dim small" style="width:100%">optional \u2014 the board counts down and tells you when to start the final round</span></div>' +
    '</div></div></div>' +
    '<div class="startrow"><button class="btn huge good" id="startBtn"' + (p.cats.length ? '' : ' disabled') + '>▶ NEW GAME</button>' +
      '<label class="chk practice"><input type="checkbox" id="practiceChk"' + (PRACTICE_NEXT ? " checked" : "") + '> 🤖 Practice mode: robots play every team without a device (results aren\'t saved)</label></div>' +
    '<div class="studentjoin"><a href="?join">📱 On a student iPad? Tap here to join a game</a></div>' +
    '<footer class="dim small">Raven Trivia v' + esc(window.APP_VERSION) + ' · made by Mr. Graham for LYP · <a href="#" id="howLink">How it works</a></footer></div>';

  function on(id, ev, fn){ var el = $("#" + id); if(el) el.addEventListener(ev, fn); }
  on("themeBtn", "click", toggleTheme);
  on("fsBtn", "click", toggleFullscreen);
  on("resumeBtn", "click", function(){ getAC(); loadSounds(); startNet(); renderGame(); });
  on("setSel", "change", function(e){ CFG.set = e.target.value; CFG.setChosen = true; saveCfg(); renderSetup(); });
  on("editSet", "click", function(){ openEditor("edit"); });
  on("copySet", "click", function(){ openEditor("copy"); });
  on("newSet", "click", function(){ openEditor("new"); });
  on("sheetBtn", "click", openSheetPanel);
  on("syncBtn", "click", function(){ toast("Syncing…"); syncSheet(false); });
  on("tMinus", "click", function(){ CFG.nTeams = Math.max(2, CFG.nTeams - 1); saveCfg(); renderSetup(); });
  on("tPlus", "click", function(){ CFG.nTeams = Math.min(MAX_TEAMS, CFG.nTeams + 1); saveCfg(); renderSetup(); });
  $$("[data-tn]").forEach(function(el){ el.addEventListener("input", function(){ CFG.teams[+el.getAttribute("data-tn")] = el.value; saveCfg(); }); });
  on("optDD", "change", function(e){ CFG.dd = +e.target.value; saveCfg(); });
  on("optPick", "change", function(e){ CFG.pickRule = e.target.value; saveCfg(); });
  on("optPenAmt", "change", function(e){ CFG.penaltyAmt = +e.target.value; saveCfg(); });
  on("practiceChk", "change", function(e){ PRACTICE_NEXT = e.target.checked; });
  on("histBtn", "click", openHistory);
  on("optPen", "change", function(e){ CFG.penalty = e.target.value==="1"; saveCfg(); });
  on("optAuto", "change", function(e){ var v = e.target.value; CFG.autoOpen = v!=="tap"; if(v!=="tap") CFG.openAfter = v; saveCfg(); });
  on("optBuzz", "change", function(e){ CFG.buzzSecs = +e.target.value; saveCfg(); });
  on("optAns", "change", function(e){ CFG.answerSecs = +e.target.value; saveCfg(); });
  on("optFin", "change", function(e){ CFG.finalOn = e.target.value==="1"; saveCfg(); });
  on("optFinT", "change", function(e){ CFG.finalSecs = +e.target.value; saveCfg(); });
  on("optLook", "change", function(e){ CFG.look = e.target.value; saveCfg(); });
  on("optFinish", "change", function(e){ CFG.finishBy = e.target.value; CFG.finishByDay = new Date().toDateString(); saveCfg(); });
  on("howLink", "click", function(e){ e.preventDefault(); openHowTo(); });
  on("startBtn", "click", function(){
    getAC(); loadSounds();   // unlock sound with this tap and load the recorded sounds
    function go(){ if(newGame()){ resetJoins(); store.set("rt_game", S); startNet(); renderGame(); sync(); } }
    if(S && S.phase!=="end" && S.phase!=="lobby") confirmBox("Start a new game?", "The game in progress (" + S.set + ") will be replaced.", "New game", go); else go();
  });
}
