# Four players

Decisions: free for all or two teams of two, chosen at the start; the computer can fill empty seats (2 to 4 towns in all).

- [x] Step 1: rules for N towns. `World` takes `party: { seats, teams }`; `teamOf`, `allyOf`, `aiPlayers`, `enemies` (one entry per computer player); last team standing wins (`checkLastTeam`, `winner`).
- [x] Step 2: map and look: four-town island, per-player colours in `js/view`, minimap, end screen per viewer.
- [x] Step 3 (computer seats only; friend seats come with step 4): start screen: pick mode and seats; trades, gifts, pings and quick messages in a party (`js/sim/signals.js` returns no partner for a party for now).
- [ ] Step 4: online with up to 3 guests (`js/net/match.js`, `link.js`); bump `PROTOCOL`.

Notes: `world.result` is told from player 1's side; use `world.winner` (a team) per viewer. Old modes (solo, versus, coop) are unchanged.
