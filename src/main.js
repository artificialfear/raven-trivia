/* ============================================================
   START — one page, three roles:
     (no params)         the BOARD (ViewBoard): setup + the game
     ?join=CODE          a TEAM's buzzer          (?join alone asks for the code)
     ?host=CODE&key=KEY  the teacher's HOST remote
============================================================ */
(function(){
  if(QS.has("join")){
    var c = (QS.get("join")||"").toUpperCase().replace(/[^A-Z]/g, "");
    if(c.length===4) teamApp(c); else joinForm();
    return;
  }
  if(QS.get("host")){ hostApp((QS.get("host")||"").toUpperCase(), QS.get("key")||""); return; }
  document.body.className = "boardmode";
  document.addEventListener("click", boardClick);
  document.addEventListener("keydown", boardKey);
  setInterval(boardTick, 200);
  setInterval(heartbeat, 1500);
  setInterval(robotTick, 250);
  // a game left running (a refresh, or the board went to sleep) comes straight back
  if(S && S.phase!=="end"){ startNet(); renderGame(); }
  else renderSetup();
  if(SHEET.id) syncSheet(true);
  window.addEventListener("resize", function(){ if(SCREEN==="game") renderGame(); });
  // the board's fonts may finish loading after the first draw: measure the category names again once they have
  try{ if(document.fonts && document.fonts.ready) document.fonts.ready.then(function(){ if(SCREEN==="game") renderGame(); }); }catch(e){}
})();
