# 2027 NFL Mock Draft Simulator

**Play it:** https://carsonmmm.github.io/nfl-mock-draft-2027/

The finished app is `dist/index.html`. Open it in any browser. It needs no server or internet connection.

| Command | What it does |
| --- | --- |
| `npm install` | Install the build tools (once) |
| `npm run build` | Combine everything into `dist/index.html` |
| `npm test` | Engine tests on frozen data in `tests/fixtures/data/`, plus full drafts on the current data (`live.test.mjs`) |
| `npm run test:browser` | Build, then test the app offline, including accessibility scans of every screen (needs Chrome) |
| `npm run validate-data` | Check every file in `data/` |
| `npm run update-data` | Download the latest schedule, results, combine numbers, rosters, injuries, player stats, contracts and depth charts, and recalculate team needs. Then run `npm run build` |

`data/` holds the data, `src/engine/` the draft rules, `src/ui/` the screens, and `templates/` the CSV templates.
Data can also be exported and imported in the app under Settings.

Every push to `main` is tested, built and published to the web page by `.github/workflows/pages.yml`.

### Search
Search looks for exact text first. Only when nobody matches does it show the names with the fewest typos: up to one in words of 4 to 6 letters and two in longer words. See `search` in `src/engine/names.js`.

### Share links
**Copy link** on the results page puts the whole draft in the web address: order, picks and trades. Nothing is uploaded. `src/data/share-link.js` holds the format, which must stay readable by later versions. Grades are worked out again with the reader's data. Links are about 300 characters for one round, 1,700 for seven, and 9,000 for a full fantasy draft.

### Automatic refresh
`.github/workflows/refresh-data.yml` runs `npm run update-data` every day at 11:23 UTC. If anything changed, it checks the files, runs all tests, plays full drafts on the new data, opens the finished page in Chrome, then saves and publishes it. If any step fails, nothing is saved and the web page stays as it was.

- To run it now: **Actions > Refresh data > Run workflow**. The run's summary lists what changed.
- To pause it: open the same page, then **... > Disable workflow**.
- Still by hand: prospect boards and status, published needs lists, pick trades, general managers, honors and newly signed players. The summary says when a board or needs list is more than a month old.

## Rules that are easy to get wrong
- Strength of schedule uses all 17 opponents, including games not yet played.
- Until the playoffs are over, each playoff game goes to the better record, then the better seed.
- Net touchdowns, the last tiebreaker before a coin toss, are not in the schedule source. A tie that gets that far is labelled "coin toss (not decided)".
- Only boards updated within a month of the file's `lastUpdated` date count. Older or undated boards are ignored, and `npm run validate-data` names them.
- Consensus rank is the average over every board that counts. A board that leaves a player out counts as one spot past its last rank.
- Prospects who announce a return stay in the file with status `returning`, so they drop off the board but can be put back. Use `templates/prospects.csv` to change status, measurements or notes.
- A college season is left out when the box-score source did not cover all of the team's games. Totals then say "Seasons shown" instead of "Career".
- Fonts: Barlow, SIL Open Font License.

## Draft odds

`src/engine/odds.js` plays out the rest of the season 2,000 times in the browser. Each run uses the same order, tiebreaker and pick ownership rules as the Draft order screen, and keeps any winners chosen there.
- Team strength is points better than average this season, adjusted for opponents. Wins by more than 17 count as 17, and every team is pulled a little toward average.
- Playing at home is worth 1.8 points. Results land about 12 points either side of the expected margin.
- These settings were fitted on the last three weeks and playoffs of 2010 to 2025. Checked on 2020 to 2025, chances shown as 50% happened 52% of the time, 70% happened 74%, and 93% happened 93%.
- Injuries, rested starters and betting lines are not included. Ties are not simulated.

## Charts

`src/engine/trends.js` works out the numbers and `src/ui/charts.jsx` draws them, without a chart library.
- **Picks by team:** draft value of every team, and where a team's own first-round pick would have landed after each week.
- **Prospect profile:** the rank on each board, and consensus rank over time. The daily refresh adds a day to `data/rank-history.json` only when a rank changed. Tracking began on December 30, 2026.

## Mock draft (Stage 3)

`src/engine/draft.js` holds the draft state and `src/engine/ai.js` decides AI picks. `npm run simulate 200` runs 200 seven-round drafts and reports where the top 32 prospects went.

### How AI teams pick
Each available prospect gets a score. The highest score is picked.
- Consensus rank, shifted by how the whole league sees the player and by the team's own opinion. Both stay fixed for the whole draft. The top prospects move least
- Current need, which drops after the team drafts that position. Needs come from the dated lists in `data/sources/needs.json` (65%) and the current roster (35%): starter ratings, ending contracts and age. Lists more than a month old are ignored. `npm run update-data` recalculates them, and the team panel shows the reason for each
- Positional value, scaled by the GM's preference for premium positions
- Quarterbacks gain value for teams that need one and lose it for teams that do not. A team with a settled young quarterback will not draft one in rounds 1 to 5
- Athletic test results, scaled by the GM's preference for traits, once results exist
- No team reaches past 1.6 times the pick number plus 20 spots
- Kickers, punters and long snappers are picked separately, because boards rarely rank them. Each pick from round 4 on has a small chance of being one, about five a draft. They are graded as neutral value

The sizes were fitted so that players land as far from their consensus rank as they do in real drafts, and `tests/realism.test.mjs` checks this. Sources: [Over The Cap's study of the 2015 to 2018 drafts](https://overthecap.com/looking-at-past-results-of-the-consensus-draft-board), plus a consensus board and the results of the 2026 draft. Trade and specialist rates come from nflverse. Share of drafted players taken within 25 spots of their rank:

| Consensus rank | Simulator | 2015 to 2018 |
|---|---|---|
| 1 to 10 | 100% | 95% |
| 21 to 32 | 86% | 85% |
| 48 to 63 | 70% | 68% |
| 96 to 111 | 44% | 42% |
| 160 to 175 | 31% | 26% |

Top prospects are kept slightly steadier than in real drafts on purpose.

## Trades (Stage 4)

`src/engine/trades.js` holds values, AI decisions and offers; `src/engine/roster.js` updates depth charts and needs. `data/trade-charts.json` holds both pick value charts.

- A 2028 pick is valued as a middle pick one round later. A 2028 seventh counts half of the last pick on the chart.
- Player points come from the app's rating, position, age, pay against the market and years left. Players early in rookie deals lean on draft position.
- Players without a 2027 contract cannot be traded, because they will be free agents before the draft.
- In a package, each extra piece counts a little less, very small pieces count much less, and the best piece must be worth at least 30% of the best thing given up.
- A team never trades its established quarterback or hands back a pick it just traded for.
- Cap effect is for 2027 and assumes a trade before June 1. Contracts with future option bonuses show "not available", because the data does not separate exercised options from future ones.
- GM values change how much extra a team wants to move down, move up or deal players.

## How grades work (Stage 5)

`src/engine/grades.js` works everything out from the draft, the board and the real rosters.

**Pick grade:** 60% value, 28% need, 12% positional value.
- Value compares the pick number with the consensus rank. A pick exactly on schedule scores 75, with a small bonus when few or no higher-ranked players were left.
- Need uses the team's needs at that moment, after its earlier picks and trades.
- A second drafted quarterback has all three parts capped, because only one plays.
- Letters: A+ 94, A 89, A- 85, B+ 81, B 76, B- 72, C+ 68, C 63, C- 58, D 45, F below that.

**Draft score (0 to 100):** value 40%, needs filled 30%, positional value 15%, trades 15%. Early picks count more in value and positional value. With no trades, the other three parts are scaled up.

**Steals and reaches** are sorted by the difference in trade value between the pick and the player's rank, so five spots in round 1 can count more than forty in round 6.

**Accuracy** appears after `templates/draft-results.csv` is filled in and imported in Settings.

Saved drafts live in browser storage (`src/data/history.js`). Finished drafts save themselves; unfinished ones save with "Save and exit", and the open draft is always kept.

## Fantasy Draft (Stage 6)

`src/engine/fantasy.js` runs the draft, `ratings.js` makes the ratings and `fantasy-grades.js` the grades. The draft room, saves and sharing are the same as the real draft.

### Ratings
- Parts: production, playing time, honors (2023 to 2025), age, and draft position for players with little NFL time. The exact stats and weights are in the app under NFL players, How ratings work.
- 2026 counts 55%, 2025 counts 30% and 2024 counts 15%.
- Each position is scaled the same way, so an average regular is 70 and the best are in the 90s.
- Low confidence: little playing time, all offensive linemen (public stats cover the whole line), and long snappers (no stats, so they stay near average).
- To change a rating, edit it in the app, or put a number in `rating` in `data/players.json`. An edit in the app wins.

### Rules
- Snake order. With 53 rounds every team must finish with enough players at every position, including one kicker, punter and long snapper. `rules()` holds the minimums and maximums for any number of rounds.
- A pick that would make a legal roster impossible is refused, for you and for AI teams.
- Salary cap: $301.2M, using 2026 cap hits. Players without a known contract are left out, and so are 2027 prospects.
- Trades: draft slots and drafted players. Both sides must send the same number of items, so late picks are added to even them out. Published pick charts stop at 256 picks, so values use the app's own curve.
- Score: starting lineup 50%, value 35%, trades 15%.

### Refreshing players
`npm run update-data` updates teams, injuries, 2026 stats and contracts. It does not add newly signed players or change honors.

## Polish (Stage 7)

- **Window sizes:** made for 1024px and wider. Narrower windows drop the least needed table columns instead of hiding buttons. Below 860px is the unfinished phone layout.
- **Keyboard:** everything works without a mouse. `src/ui/useKeepFocus.js` moves focus to the nearest control when the one in use goes away, for example after a pick. Mark a preferred target with `data-focus`.
- **Accessibility:** `tests/browser/access-*.test.mjs` scan every screen and dialog in both themes against WCAG 2.2 AA with axe-core. `walk.mjs` lists the screens, so add new ones there.
- **Failures:** a screen that cannot be shown offers a way out instead of a blank page. The header says so when browser storage is full or turned off.
