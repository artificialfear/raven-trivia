# Changelog

## 1.2.7 — December 17, 2026
- **The Grudgeball sounds play on every board.** The recorded sounds (clue select, correct, incorrect, final round, victory, Daily Double, time's up, and the final-round music) now play through the same audio channel as the beeps. Before, some boards refused them unless someone had just tapped that screen, so a game run from the host remote fell back to plain beeps. Now one tap on the board (Start or Resume) is enough for the whole game.

## 1.2.6 — December 16, 2026
- **+100 / −100 on the host remote, always.** Every team row has green +100 and red −100 buttons for penalties, bonuses and anything else that comes up. While a clue worth a different amount is up, ± that clue's value is also there. The board briefly shows a note when you change a score (for example "Bravo −100"). Undo still takes it back.

## 1.2.5 — December 16, 2026
- **One iPad per team answers the final round.** When a team has more than one iPad, only the first iPad that joined the team can lock in the final wager and type the final answer. The team's other iPads show the clue and "Your team's first iPad types the answer — help them figure it out!", plus the answer once it's sent. If the first iPad disconnects, the next one that joined takes over.
- The join order resets when you start a new game from the setup screen. "Play this set again" keeps it.

## 1.2.4 — December 16, 2026
- **On an iPad, only a finger on the screen buzzes in.** Keyboard keys (including the space bar) and trackpad or mouse clicks are now ignored on any touch-screen device, so an iPad in a keyboard case can't buzz by itself when the keyboard is folded back or held. A computer without a touch screen can still click or press the space bar.
- A touch has to land inside the round buzzer, not in the empty square corners around it.
- The Buzz log now also lists presses an iPad ignored (for example "keyboard key (space bar)") and, for every buzz, how the finger touched the screen. It's kept through a page reload, and there's a Clear log button.

## 1.2.3 — December 16, 2026
- **iPads stop connecting and disconnecting.** An iPad that took more than about 6 seconds to connect was dropped right after it got through, so it tried again, and again. Now the wait starts when the connection opens, each new try gets a little longer, and the iPad says hello again if the board missed its first message.
- **No more buzzing in by accident from the board.** Tapping a team's score card on the board, a number key, or Buzz on the host remote now buzzes in only a team with no iPad connected. For a team with an iPad, a tap on its card opens its menu. (The score cards sit right at the board's bottom edge, where a stray touch could buzz a team.)
- On the iPads, the pretend mouse click a tablet sends right after a tap no longer counts as a buzz.
- **Buzz log** in the ☰ menu: every buzz this session, which team, where it came from (their iPad, a tap on the board, a key, the host remote) and whether it counted. When a buzz doesn't come from the team's own iPad, the board says so ("buzzed in first (from a tap on the board)!").
- **Easier-to-read winner screen.** Names and scores sit on solid plates above bigger podium blocks, everyone else is listed beside the podium, and the bottom scoreboard is hidden on this screen (tap a podium spot or a row to fix a score). The podium rises once and no longer replays every time an iPad leaves, and the confetti is shorter.

## 1.2.2 — December 15, 2026
- **iPads stay in the game if the internet connection service drops out.** Before, a hiccup of a few seconds in that outside service kicked every team off at once. Now connected iPads keep playing and only new joins wait for it.
- **Final answers aren't lost when time runs out.** If a team typed an answer but didn't tap Submit, what's on its screen counts.
- **A penalty or score fix no longer changes a wager a team is typing.** The box used to reset to half the team's points, so the team could lock in a number it didn't choose.
- A buzz in the last split second before time runs out now counts.
- Undo no longer erases other things that happened since (team renames, final wagers and answers, the finish-by time).
- Results history keeps one record per game. Using Undo on the results screen, or fixing a score there, updates it.
- Long team names wrap on the winner's podium instead of being cut off, and the final clue is much bigger on the judging screen.

## 1.2.1 — December 14, 2026
- If a team iPad or the host remote can't reach the board after 8 seconds, it shows what to check (same Wi-Fi as the board, not cellular data; the game is open; the code matches).

## 1.2.0 — December 14, 2026
- **Audience-help penalty:** a ⚠ button for each team on the host remote (and in a team's score-card menu on the board) takes away a set number of points (100/200/300/500, chosen in Rules; default 200). The board flashes "PENALTY — No help from the audience!" and the team's iPad gets a warning. ↶ Undo gives the points back.
- **Practice mode:** a checkbox under NEW GAME. Robots buzz in, make Daily Double and final wagers, and type final answers for every team without a device, so you can rehearse alone. A PRACTICE badge shows in the top bar, and it can be switched off from the ☰ menu. It's never remembered between visits, and practice games aren't saved.
- **Results history:** every finished game is saved on the board (date, question set, every team's score, winner). Open it from 🏆 Results history on the setup screen or the ☰ menu; download it as a spreadsheet (.csv) or delete games.
- **Big answers on the iPads:** after each clue (and after the final), the answer shows first in large letters, with the clue underneath.
- The student join link moved from the top of the setup screen to the bottom and now reads "On a student iPad? Tap here to join a game".
- The setup screen no longer redraws while you're typing a team name (a background check of the Google Sheet could make typing get lost).

## 1.1.0 — December 14, 2026
- The preview at /beta/ is now the main version; /beta/ is gone.
- Teams can no longer rename themselves from their devices; only the teacher can rename a team (tap its score card).
- **Open buzzers** has more choices: When I tap, Right away, After 2/4/6/8 seconds, or By clue length.
- The team whose turn it is to pick has a glowing yellow score card on the board.
- **Up to 10 teams** (was 8), with two new team colors. Keys 1–9 and 0 buzz in for a team without a device.
- With many teams or long names, team names wrap onto two lines instead of shrinking, and every score stays on one line across the scoreboard.
- **Who picks next:** new setup option. "Take turns" (the new default) moves the ★ to the next team after every clue; "Last correct answer" is the TV-show rule.
- Shorter option labels on the setup screen so nothing gets cut off.
- Every browser now connects to the Raven Trivia Questions Google Sheet by default (no setup per browser).
- **Fair buzzing:** the board measures each device's network delay and orders buzzes by when they were pressed, not when they arrived (it waits 0.15 s to collect near-ties).
- **Offline dots:** devices check in every 1.5 s. A team whose iPad drops shows "● offline" on its score card right away, and iPads reconnect on their own if the board goes quiet.
- **Finish-by time:** set an end time on setup (or from the menu). The top bar counts down, and 5 minutes before the end (2 without a final round) the board tells you it's time for the final round and gives you a button for it.
- **Clue zoom:** the clue grows out of the tile you picked.
- **Buzz flash:** the whole board flashes the buzzing team's color and name.
- **Score animations:** scores count up or down, "+400" floats off the card, and cards glow or shake.
- **Winner podium** with confetti.
- **Winter theme:** falling snow and an icy board, on the iPads too. Turn it on with a `Theme: Winter` row in the set, or with Look on the setup screen.
- **Picture clues:** a picture link in the 6th column (F in the Google Sheet) shows the picture beside the clue on the board and on the iPads. Google Drive share links work.
- **New sounds:** an original 32-second think track loops during the final round; a new Daily Double sting and time's-up horn; each team has its own buzzer pitch; the last 5 seconds of the buzz and answer timers tick.
- **Fonts are built in,** so the board looks the same even if Google Fonts is blocked.

## 1.0.9 — December 14, 2026
- Teams can no longer rename themselves from their devices; only the teacher can rename a team (tap its score card).

## 1.0.8 — December 14, 2026
- **Open buzzers** has more choices: When I tap, Right away, After 2/4/6/8 seconds, or By clue length.

## 1.0.7 — December 14, 2026
- The team whose turn it is to pick has a glowing yellow score card on the board.

## 1.0.6 — December 14, 2026
- **Up to 10 teams** (was 8), with two new team colors. Keys 1–9 and 0 buzz in for a team without a device.
- With many teams or long names, team names wrap onto two lines instead of shrinking, and every score stays on one line across the scoreboard.

## 1.0.5 — December 14, 2026
- **Who picks next:** new setup option. "Take turns" (the new default) moves the ★ to the next team after every clue; "Last correct answer" is the TV-show rule.
- Shorter option labels on the setup screen so nothing gets cut off.

## 1.0.4 — December 8, 2026
- Footer credit now reads "made by Mr. Graham for LYP".

## 1.0.3 — December 8, 2026
- Every browser now connects to the Raven Trivia Questions Google Sheet by default, so the Winter Reward Day set is there without any setup.

## 1.0.2 — December 8, 2026
- Team names on the scoreboard are much larger (up to about the size of the scores) and shrink only as much as needed to fit long names on one line.

## 1.0.1 — December 7, 2026
- Category names on the board are much larger: each one now fills its header box (all headers share one size so the row stays even), instead of staying at a small fixed size.

## 1.0.0 — December 7, 2026
- First version.
- Category board on the ViewBoard; teams join on iPads by scanning a QR code.
- Buzz in from each team's device. The first team in answers; a wrong answer locks that team out and reopens the buzzers.
- Daily Doubles and a final round, with wagers (and final answers) entered on the team's device.
- Host remote: run the game from your own iPad with the answers shown privately.
- Question sets: two built-in band sets, your own sets with an in-app editor, or sets from a Google Sheet.
- Undo, score fixes, light/dark theme, full screen, and the game survives a board refresh.
