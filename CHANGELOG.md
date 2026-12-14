# Changelog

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
