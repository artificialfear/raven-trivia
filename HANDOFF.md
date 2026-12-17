# Raven Trivia: Session Handoff

Point a new session at this file to pick up where the last one left off. README.md documents every feature and file.

## Project
- Raven Trivia: a quiz-show trivia game (category board, Daily Doubles, final round) for Raven Band, in the spirit of JeopardyLabs, except every team buzzes in, wagers and answers on its own device.
- Repo: artificialfear/raven-trivia, served by GitHub Pages at https://artificialfear.github.io/raven-trivia/ from index.html.
- Named "Raven Trivia" rather than anything with "Jeopardy" in it, since that's a trademark and Mat shares tools with other directors.

## Current state (v1.1.0)
- v1.1.0 adds: fair buzzing (latency compensation), heartbeat + offline dots + client watchdog reconnect, finish-by timer, clue zoom, buzz flash, score count-up/floating deltas, podium + confetti, winter theme (snow on board and iPads), picture clues (column F), original sounds (think loop, DD sting, horn, per-team buzz pitches, last-5-second ticks), fonts inlined.
- Rollout: v1.1 was previewed at /beta/ while v1.0.x stayed live; on Dec 14, 2026 it became the main version (built to the root) and /beta/ was removed. Work happens on main again; the v1.1 branch is history. The LYP Quarter 2 Reward tab (LYP = Love Your People, STEM Academy's positive behavior program) has a `Theme: Winter` row and an `Image` header in F1.

- Built and tested end to end; nothing half-finished.
- Board (ViewBoard) hosts; team devices join with ?join=CODE (QR on the board); teacher's host remote with ?host=CODE&key=KEY.
- Classic buzz-in: buzzers locked until the host opens them (or auto after a reading time), early buzz = 0.8 s device lockout, first arrival at the board wins, wrong answer = lose points (toggle) + locked out + buzzers reopen for the rest.
- Daily Doubles (0–3 random, never the top row, weighted toward lower rows; or forced with a DD column) with the wager on the team's device.
- Final round: wagers and typed answers on devices, judged lowest score first.
- Question sets: built-in (sets/*.txt), device-saved "My sets" with an in-app editor, and Google Sheet sets via a "Game Sets" index tab (same approach as Grudgeball).
- Undo stack, score fixes, control changes, team renames, manual buzz for a team with no device, game saved on the board across refreshes, light/dark theme, full screen.

## Decisions Mat made
- Classic buzz-in (not turn + steal), wrong answers cost points by default.
- Wagers on devices for Daily Doubles and the final round only (not every clue).
- Sets from a Google Sheet plus an in-app editor, like Grudgeball.
- Repo name artificialfear/raven-trivia.

## v1.2.0 (Dec 14, 2026)
- src/extras.js: practice robots (`robotTick` every 250 ms; robots = teams with no live device while `S.opts.practice`; PRACTICE_NEXT is set by the setup checkbox and never saved), audience-help penalty (`act("penalty", [team, amount?])`, default `S.opts.penaltyAmt`; `S.penalty` is sent to team iPads for 10 s so the penalized team gets a warning), results history (`rt_history` in the board's localStorage, saved once per game on entering the end screen, never for practice games; CSV export).
- Team iPads show the answer large (`.tbiganswer`) on the reveal screen and after the final.
- syncSheet no longer re-renders the setup screen while a text box has focus (it used to eat typing).

## Technical notes
- Fair buzzing: board pings every peer each 1.5 s (`heartbeat()`); pong round trips (last 7) → `oneWay(p)` = median/2, capped at 300 ms. Team buzzes go to `collectBuzz(t, arrival - oneWay)`; the first buzz opens a 150 ms window (`BUZZ_WINDOW_MS`), then `resolveBuzz()` sorts by corrected time and calls `act("buzz", [team, ts])` for each (first wins, rest are listed with ms behind). Board taps, 1–8 keys and host-remote buzzes use the same path with no correction.
- Liveness: a peer is live if heard from in the last 5 s; `devCount` counts live peers only; `TEAM_SEEN` (memory) makes a missing device show "offline" instead of "no device". Peers silent for 20 s are closed. Team/host clients reconnect themselves if they hear nothing for 6 s (`NetClient.reconnect()`).
- Finish-by: `S.endAt` (timestamp). CFG.finishBy is only used if CFG.finishByDay is today. Warning fires once (`S.endWarned`) at 5 min (2 without a final).
- Effects live in src/fx.js. The think track is WAV (MP3 adds a gap at the loop seam); regenerate sounds with tools/make_sounds.py.
- Theme: parseSet returns `theme` from a `Theme: X` cell in column A (or `# Theme: X`); `S.theme`; body class `theme-winter` + #snow layer; team view gets `theme` too.
- Pictures: column F / 6th cell → `imgURL()` (Drive share links → drive.google.com/thumbnail?id=…&sz=w1600). Preloaded at game start.
- Single-file build: build.py inlines lib/peerjs.min.js, lib/qrcode.js, src/*.js and sets/*.txt into index.html. Sounds stay in sounds/ with ?v=content-hash cache busting.
- All state changes go through `act(a, x)` in board.js. `controls()` returns the buttons for the current phase; the board's control bar AND the host remote both render from it, so a new action only needs adding there once.
- Phases: lobby → board → reading → open → answering → reveal (→ board), dd-wager → dd-clue → reveal, final-intro → final-clue → final-judge → end.
- Each device gets its own view (`teamView(team)` / `hostView()`). Team devices never receive an answer before it's revealed; the host view has everything.
- Buzz order is by arrival at the board (no client clocks involved). Later buzzes within the same clue are recorded with ms behind the first.
- Host remote is protected by a 6-letter key in its URL (rt_key). It's a classroom-level guard, not real security: the key is in the URL and in the board's localStorage. "New host link" on the board rotates it.
- localStorage keys (board): rt_cfg, rt_sets, rt_sheet, rt_game, rt_code, rt_key, rt_theme, rt_sound. Devices: rt_dev, rt_team_<CODE>.
- ViewBoard-safe CSS: no 4/8-digit hex colors, no `inset:`, no bare aspect-ratio. JS avoids `?.` and `??`.
- Fonts load from Google Fonts with system fallbacks (same as Grudgeball). Category headers are sized by fitInBox() in core.js (binary search against the header box's real height and width, then one shared size for the whole row); the board re-renders once document.fonts.ready resolves so Oswald's metrics are used. Scoreboard team names use fitTeamNames() in board.js (one shared size, single line, max ~3.6% of screen height). Don.t size headers with fitText(): Oswald's tall glyphs make scrollHeight exceed clientHeight and it shrinks to the minimum.
- To screenshot with the real fonts in a sandbox that can't reach Google Fonts, npm pack @fontsource/oswald and @fontsource/atkinson-hyperlegible and fulfill the font requests from those files with Playwright's page.route.

- Connection service vs. devices (1.2.2): PeerJS's cloud is only needed to add devices. `NetHost` must never tear down while `conns` are open; it calls `redial()` (p.reconnect every 3 s). `NetClient` ignores service errors while its data connection is open. Proven by tests/stress.py, which kills the local service for 9 s mid-game.
- Final drafts (1.2.2): team devices send `{type:"draft"}` while typing. `S.fin.drafts` is saved but never synced or counted as answered; `finalLock` uses it only when there's no submitted answer.
- Undo restores a whole saved copy of S, so `keepUnrelated()` carries over names, endAt and final wagers/answers/drafts.

## Tests
- `python3 tests/stress.py [seed]` — 10 team devices + host play all 30 clues and the final with random buzzes, undos, penalties, drops, a board refresh and a service outage; scores are checked against a separate tally.
- `python3 tests/e2e.py` — a board, three team devices (touch), a host remote and a bad-key remote play a full game over a local PeerJS server: joining, renaming, early-buzz lockout, buzz order, wrong/correct, undo, Daily Double wager cap, final wagers/answers/judging, results, board refresh with devices reconnecting. Screenshots land in tests/shots/ (git-ignored).
- Needs `peer` and `express` from npm; set PEER_NODE_MODULES to their node_modules folder (default ../peerserver/node_modules).

## 1.2.3 notes (Dec 16, 2026 — after Mat's 10-iPad test in 1st block)
- Reconnect loop: the client watchdog compared against lastHeard from when dialing STARTED, so any connection that took >6 s to open was killed right after opening. Now lastHeard resets on open, the watchdog is 8 s, the hello is resent every 2 s until the first state, the connect guard backs off 8/12/16/20 s, and the board creates a PEERS entry if a message beats the open event.
- Phantom buzzes: likely source was board score-card taps (a buzz for any team during "open") on the ViewBoard's bottom edge. canBuzzFor(i) = no live device now gates board taps, number keys and host Buzz. Buzzes carry src ("ipad"/"board"/"key"/"host"/"robot"); BUZZLOG (memory only) + ☰ Buzz log. iPad mousedown ignored within 1 s of any touch.
- Results screen: endHTML(anim) adds .anim only on entering "end"; heartbeat no longer re-renders during "end"; .ph-end hides .scores; pods/rows have data-team for the team menu.
- Tests: tests/fixes.py (new), e2e.py, stress.py all 0 failures.

## 1.2.4 notes (Dec 16, 2026, after the 2nd test)
- Phantom buzzes continued on the same 2–3 iPads in the 1.2.3 test, with nobody touching the board and the game run from the host remote. Likely cause: keyboard cases (folded-back keys, trackpad). Fix: HAS_TOUCH devices only buzz from touchstart; keydown and mousedown are ignored and reported to the board as {type:"ignored"} (throttled to one every 2 s). Touches outside the round buzzer are ignored. Buzz entries carry the touch details (distance from center, finger count, radius, force).
- BUZZLOG is now saved in localStorage rt_buzzlog (last 150 entries) and has a Clear button.
- If the log shows "touch" buzzes from a team nobody touched, it's the iPad's screen (cracked digitizer, bubbled or dirty screen protector, or charging with a bad cable). Swap that iPad.

## 1.2.5 notes (Dec 16, 2026)
- Final-round captain (Mat's choice: the first iPad to join the team). JOINS {code, joins:{team:[dev...]}} is kept outside S (localStorage rt_joins, reset when the room code changes, and by resetJoins() on Start from setup; "again" keeps it). captainOf(team) is the first listed dev with a live peer, or null (then anyone counts). The board ignores final wager/draft/answer messages from non-captains. teamView(team, p) sends cap:false to non-captains, and their iPads show a help-your-captain screen. Daily Doubles are unchanged (the first wager sent wins). Test: tests/captain.py.

## 1.2.7 notes (Dec 17, 2026 — Reward Day morning)
- Mat heard only beeps on the board. sfx() used <audio> elements; strict browsers refuse play() without a fresh gesture on that page, and with the host remote driving the game the board rarely gets one, so it fell back to SYNTH. Now loadSounds() fetches and decodes every SOUND_FILES mp3 plus think.wav into AudioBuffers (BUF), and sfx/playLoop play them through Web Audio; the <audio> path is kept only as a fallback until decoding finishes. A capture-phase pointerdown/touchstart/keydown listener resumes the AudioContext. Start/Resume call loadSounds().
- Still synthesized by design: buzzers opening (SYNTH.open), buzz-in (per-team pitch, buzzSound), countdown ticks, joins, and everything on the iPads. Offered Mat Grudgeball's ring.mp3/open-box.mp3 for these.

## Open items / to confirm with Mat
- Confirm PeerJS connects on the school Wi-Fi with student iPads (Grudgeball's remote uses the same service; if it works there, this will too). If the network blocks it, the board shows "Can't reach the connection service".
- Host remote on a phone using cellular data can't reach a board on school Wi-Fi (stuck at "Connecting to the board…"). Cause: WebRTC between the two networks needs a TURN relay, and PeerJS's free TURN servers use port 3478, which is likely blocked. Mat decided on Dec 14, 2026: **no relay for now**. For Reward Day he'll put the phone on school Wi-Fi or use a school iPad as the host remote. If revisited: add TURN over TLS 443 to the Peer `config.iceServers`, either Cloudflare Realtime TURN (his existing Cloudflare account; mint short-lived credentials from a small Worker like tars-uplink so the API token stays secret) or Metered Open Relay (free 20 GB/mo; API key would be visible in the public code). Keep STUN first so team iPads still connect directly.
- Ideas not built yet: images or audio/YouTube clips in clues, staff-notation clues (could reuse Grudgeball's VexFlow music questions), a second "double points" round, per-class team presets, an export/import file for "My sets".
