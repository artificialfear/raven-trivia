/* ============================================================
   NETWORK — PeerJS, same approach as Grudgeball's remote.
   - The BOARD is the host: its peer id is PREFIX + room code. It owns the game.
   - TEAM buzzers (?join=CODE) and the HOST remote (?host=CODE&key=KEY) connect to it.
   - Direct over the Wi-Fi when possible, through PeerJS's free relay if not. No server, nothing stored.
============================================================ */
var PEER_PREFIX = "raventrivia-v1-";
var CODE_ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ";   // no I or O (they look like 1 and 0)
function newCode(n){ var s = ""; for(var i=0;i<(n||4);i++) s += CODE_ALPHA[Math.floor(Math.random()*CODE_ALPHA.length)]; return s; }
function peerOpts(){
  var o = {debug:0};
  // test hook: point every side at a local PeerJS server
  if(QS.get("peerhost")){ o.host = QS.get("peerhost"); o.port = +(QS.get("peerport")||9000); o.path = QS.get("peerpath")||"/"; o.secure = QS.get("peersecure")==="1"; o.config = {iceServers:[]}; }
  return o;
}
function peerExtraParams(){
  return ["peerhost","peerport","peerpath","peersecure"].filter(function(k){ return QS.get(k); }).map(function(k){ return "&" + k + "=" + encodeURIComponent(QS.get(k)); }).join("");
}
function appBase(){ return location.origin + location.pathname; }

/* ---------- board side ---------- */
function NetHost(getCode, h){
  var peer = null, conns = [], idRetries = 0, restartT = null, stopped = false;
  function status(s, err){ if(h.onStatus) h.onStatus(s, err||""); }
  function start(){
    stopped = false;
    if(typeof Peer==="undefined"){ status("err", "The connection library didn't load."); return; }
    if(peer && !peer.destroyed) return;
    status("wait");
    var p;
    try{ p = peer = new Peer(PEER_PREFIX + getCode(), peerOpts()); }catch(e){ status("err", "Couldn't start: " + e.message); return; }
    p.on("open", function(){ if(p!==peer) return; idRetries = 0; status("ready"); });
    p.on("connection", function(c){
      c.on("open", function(){ conns.push(c); if(h.onOpen) h.onOpen(c); });
      c.on("data", function(d){ try{ h.onData(c, d); }catch(e){ console.error(e); } });
      c.on("close", function(){ conns = conns.filter(function(x){ return x!==c; }); if(h.onClose) h.onClose(c); });
      c.on("error", function(){});
    });
    p.on("disconnected", function(){
      if(p!==peer) return; status("wait"); redial(p);
    });
    p.on("error", function(e){
      if(p!==peer) return;
      // The connection service is only needed to ADD devices. If it drops while devices are connected, leave them alone
      // (they talk straight to the board) and just keep dialing the service in the background.
      if(conns.some(function(c){ return c.open; }) && ["unavailable-id","network","server-error","socket-error","socket-closed"].indexOf(e.type)>=0){
        status("wait"); redial(p); return;
      }
      if(e.type==="unavailable-id"){
        // usually this board's own previous session, still registered for a few seconds after a reload
        idRetries++;
        if(idRetries<=4){ status("wait"); restart(3000); }
        else { idRetries = 0; if(h.onCodeTaken) h.onCodeTaken(); restart(200); }
        return;
      }
      if(["network","server-error","socket-error","socket-closed","browser-incompatible","ssl-unavailable"].indexOf(e.type)>=0){
        status("err", e.type==="browser-incompatible" ? "This browser can't host buzzers." : "Can't reach the connection service — the network may be blocking it. Retrying…");
        restart(6000); return;
      }
      // problems with one device (it left, etc.) don't stop the board
    });
  }
  var redialT = null;
  function redial(p){
    if(redialT) return;
    redialT = setTimeout(function(){
      redialT = null;
      if(p!==peer || stopped || p.open) return;
      if(p.destroyed){ restart(200); return; }
      try{ if(p.disconnected) p.reconnect(); }catch(e){}
      redial(p);   // keeps trying until the service answers
    }, 3000);
  }
  function restart(ms){
    if(restartT) clearTimeout(restartT);
    restartT = setTimeout(function(){ restartT = null; if(stopped) return; teardown(); start(); }, ms);
  }
  function teardown(){
    conns.forEach(function(c){ try{ c.close(); }catch(e){} }); conns = [];
    if(peer){ var p = peer; peer = null; try{ p.destroy(); }catch(e){} }
  }
  return {
    start: start,
    restart: function(){ teardown(); start(); },
    stop: function(){ stopped = true; if(restartT){ clearTimeout(restartT); restartT = null; } teardown(); status("off"); },
    conns: function(){ return conns; },
    send: function(c, msg){ try{ if(c.open) c.send(msg); }catch(e){} }
  };
}

/* ---------- team buzzer / host remote side ---------- */
function NetClient(code, h){
  var peer = null, conn = null, retryT = null, alive = true, tries = 0;
  function status(s, msg){ if(h.onStatus) h.onStatus(s, msg||""); }
  function schedule(ms){ if(retryT) clearTimeout(retryT); retryT = setTimeout(function(){ retryT = null; connect(); }, ms); }
  function connect(){
    if(!alive) return;
    if(typeof Peer==="undefined"){ status("err", "The connection library didn't load."); return; }
    status("wait", tries ? "Reconnecting…" : "Connecting…");
    if(!peer || peer.destroyed){
      try{ peer = new Peer(peerOpts()); }catch(e){ status("err", "Couldn't start: " + e.message); schedule(4000); return; }
      peer.on("open", function(){ if(!conn || !conn.open) openConn(); });   // also fires when only the service came back
      var pr = peer;
      peer.on("disconnected", function(){ setTimeout(function(){ try{ if(pr===peer && !pr.destroyed && pr.disconnected) pr.reconnect(); }catch(e){} }, 3000); });
      peer.on("error", function(e){
        if(conn && conn.open && e.type!=="browser-incompatible") return;   // still talking to the board: the service isn't needed
        if(e.type==="peer-unavailable"){ status("err", "Can't find game " + code + ". Check the code, and make sure the game is open on the board."); tries++; schedule(3000); return; }
        if(["network","server-error","socket-error","socket-closed"].indexOf(e.type)>=0){
          status("err", "Can't reach the connection service — the network may be blocking it. Retrying…");
          try{ peer.destroy(); }catch(x){} peer = null; tries++; schedule(4000); return;
        }
      });
      return;
    }
    if(peer.open){ openConn(); return; }
    // lost the board AND the service: start over with a fresh connection
    if(peer.disconnected){ try{ peer.destroy(); }catch(e){} peer = null; schedule(1000); return; }
    schedule(1500);
  }
  function openConn(){
    if(!alive) return;
    if(conn){ try{ conn.close(); }catch(e){} conn = null; }
    var c = conn = peer.connect(PEER_PREFIX + code, {reliable:true});
    var opened = false;
    // give each attempt a little longer than the last (8 s, 12 s, 16 s, then 20 s): a device that's slow to set up its
    // connection would otherwise be cut off just before it finishes, every single time
    var guard = setTimeout(function(){ if(!opened && c===conn){ tries++; schedule(500); } }, Math.min(20000, 8000 + 4000 * Math.min(tries, 3)));
    c.on("open", function(){ opened = true; clearTimeout(guard); status("ok"); if(h.onOpen) h.onOpen(); });
    c.on("data", function(d){ tries = 0; try{ h.onData(d); }catch(e){ console.error(e); } });
    c.on("close", function(){ if(c!==conn) return; conn = null; status("wait", "Reconnecting…"); tries++; schedule(1500); });
    c.on("error", function(){});
  }
  // iPads drop the connection when they sleep: reconnect as soon as the page is visible again
  document.addEventListener("visibilitychange", function(){ if(document.visibilityState==="visible" && (!conn || !conn.open)) schedule(100); });
  connect();
  return {
    send: function(msg){ try{ if(conn && conn.open){ conn.send(msg); return true; } }catch(e){} return false; },
    isOpen: function(){ return !!(conn && conn.open); },
    // the board went quiet (no heartbeat): drop this connection and dial again
    reconnect: function(){ var c = conn; conn = null; try{ if(c) c.close(); }catch(e){} tries++; schedule(200); },
    close: function(){ alive = false; try{ if(conn) conn.close(); }catch(e){} try{ if(peer) peer.destroy(); }catch(e){} }
  };
}
// a stable id for this device (so a reload rejoins the same team)
function deviceId(){ var d = store.get("rt_dev", null); if(!d){ d = newCode(10); store.set("rt_dev", d); } return d; }
// keep an iPad's screen awake during the game where the browser allows it
var wakeLock = null;
function keepAwake(){
  try{ if("wakeLock" in navigator && !wakeLock){ navigator.wakeLock.request("screen").then(function(l){ wakeLock = l; l.addEventListener("release", function(){ wakeLock = null; }); }).catch(function(){}); } }catch(e){}
}
document.addEventListener("visibilitychange", function(){ if(document.visibilityState==="visible" && (QS.get("join")||QS.get("host"))) keepAwake(); });
