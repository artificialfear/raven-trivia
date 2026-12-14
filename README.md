# Raven Trivia

A classroom quiz-show game for Raven Band: a category board on the ViewBoard, and every team buzzes in, wagers and answers on its own iPad.

Live at **https://artificialfear.github.io/raven-trivia/**

## Three screens, one page
| Who | Open | What it does |
|---|---|---|
| **Board** (ViewBoard) | the plain link | Setup, the category board, clues, scores. It runs the game. |
| **Team buzzer** (iPad, Chromebook, phone) | scan the board's QR code, or `?join=CODE` | Pick a team, buzz in, wager on Daily Doubles and the final round, type the final answer. |
| **Host remote** (your iPad) | 🎛 Host on the board, scan its QR | Every answer shown privately, every button, the board to pick from, score fixes. |

Every device checks in with the board every 1.5 s. The board uses those round trips to order buzzes by when they were pressed, and to show a team as offline when its device drops.

Devices connect to the board with PeerJS (the same approach as Grudgeball's remote): directly over the Wi-Fi when possible, through PeerJS's free relay if not. No server and no accounts; nothing about students is stored anywhere.

## How a game goes
1. **Setup:** pick a question set, the number of teams (2–10) and their names, and the rules. Tap **NEW GAME**.
2. **Lobby:** teams scan the QR code and tap their team. More than one device per team is fine; any of them can buzz.
3. **Board:** the team with the ★ picks a clue (tap the tile). With **Who picks next: Take turns** (the default) the ★ moves to the next team after every clue; with **Last correct answer** it goes to whoever answered correctly.
4. **Clue:** read it aloud, then tap **Open buzzers** (Space). Or set buzzers to open automatically after a reading time based on the clue's length.
   - Buzzing before the buzzers open locks that device out for 0.8 s.
   - The first buzz the board receives wins. Later buzzes are listed with how far behind they were (+0.21 s).
   - **✓ Correct** (C): the team gets the points and control. **✗ Wrong** (W): the team loses the points (if that rule is on), is locked out of this clue, and the buzzers reopen for everyone else.
   - Nobody buzzes before the timer runs out → the answer is shown.
5. **Daily Double:** the team in control wagers on its iPad (0 up to its score, or the top clue value if that's more), then answers alone. You can type the wager on the board instead.
6. **Final round:** every team wagers up to its score (teams at 0 or below are locked at 0 but still answer), sees the clue, and types an answer before time runs out. You reveal and judge each team, lowest score first.
7. **Results** screen, then **Play this set again** or back to setup.

### On the board
- **Audience-help penalty:** tap a team's score card → ⚠ Audience-help penalty, or use the ⚠ button next to the team on the host remote. The amount is set in Rules (default 200). ↶ undoes it.
- **Practice mode:** tick the checkbox under NEW GAME; robots play every team without a device. Turn it off any time from ☰.
- **Results history:** 🏆 on the setup screen (or ☰ in a game). Saved on this board's browser; download as a .csv spreadsheet.
- Tap a team's score card: ± points, give control, rename, or type a team's final wager.
- While the buzzers are open, tapping a score card (or pressing 1–9, and 0 for Team 10) buzzes in for a team that has no device.
- **Finish-by time** (setup, or ☰ → Set a finish-by time, or tap the ⏱ clock): the top bar counts down, and near the end the board offers **Go to the final round**.
- A team whose device drops shows **● offline** on its card.
- ↶ undoes the last scoring move. The game is saved on the board, so a refresh (or a sleeping ViewBoard) picks up where it left off, and devices reconnect to their teams on their own.
- Keys: Space = the main button · C correct · W wrong · R show answer · E type a wager · L lock final answers · A show final answer · U undo · J join panel · F full screen.

## Question sets
One clue per line:

```
Category | Points | Clue | Answer
Dynamics | 100 | What does piano (p) mean? | Soft
Dynamics |     | What does forte (f) mean? | Loud          ← blank points = 100, 200, 300… by order
Instruments | 300 | Which woodwind uses no reed? | Flute | DD   ← optional 5th column forces a Daily Double
Final: Famous Composers | | He kept composing after he lost his hearing. | Beethoven
```
- Up to 8 categories and 8 clues per category. Categories can have different numbers of clues.
- If any clue is marked DD, the random Daily Doubles are turned off for that set.
- **Pictures:** put a picture link in the 6th column (after DD). Google Drive share links work if the file is shared "Anyone with the link".
- **Theme:** a line `Theme: Winter` (column A in a sheet) gives the set the winter look. Setup's **Look** option can override it.
- Rows pasted from Google Sheets or Excel (tab-separated, columns A–E) work as is. A header row is skipped.

### Where sets live
- **Built-in** (read-only): `sets/*.txt` in this repo. "Copy to edit" makes your own copy.
- **My sets:** made with **＋ New set** or **Copy to edit**. Saved on that device only.
- **Google Sheet** (best for using sets on several boards or sharing them):
  1. Share the sheet: **Share → General access → Anyone with the link → Viewer**.
  2. Add a tab named **Game Sets** with "Game Sets" in A1 and the names of the tabs to load listed under it.
  3. Each game tab: **A** Category, **B** Points, **C** Clue, **D** Answer, **E** DD (optional), **F** Picture link (optional). For the final round: **Final** in A, the final category in B, then the clue and answer.
  4. On setup, tap **📄 Google Sheet**, paste the link, tap **Connect**. After editing the sheet, tap **↻ Sync**.
  Sheet sets are cached on the device, so the game still works if the sheet can't be reached.

## Files
- `src/index.src.html` — page shell and all CSS
- `src/core.js` — helpers, set parser, Google Sheet reader, sounds
- `src/extras.js` — practice robots, audience-help penalty, results history
- `src/fx.js` — buzz flash, score animations, confetti, snow, looping music, per-team buzzer pitches
- `src/net.js` — PeerJS host and client
- `src/board.js` — game state, every action (`act`), the control bar, the board screens
- `src/setup.js` — setup screen, set editor, Google Sheet panel
- `src/team.js` — team buzzer · `src/host.js` — host remote · `src/main.js` — picks the role from the URL
- `sets/*.txt` — built-in sets · `sounds/` — sound files · `tools/make_sounds.py` — makes the original think track, Daily Double sting and horn
- `fonts/` — Oswald and Atkinson Hyperlegible (SIL Open Font License), inlined into the build
- `lib/` — PeerJS and the QR code library, bundled so nothing loads from a CDN
- `build.py` — builds the single-file `index.html` · `tests/e2e.py` — full game test with a board, three team devices and a host remote

## Building
Edit `src/`, `sets/` or `VERSION`, then run `python3 build.py`. Never hand-edit `index.html`.
