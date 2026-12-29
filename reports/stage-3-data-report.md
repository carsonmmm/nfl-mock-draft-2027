# Stage 3 data report: team needs, depth charts and general managers

Data as of 2026-12-29. Everything here is stored in `data/teams.json`.

## Counts
- 32 teams with needs at 15 positions, a depth chart, a general manager and seven GM values
- 1789 depth chart entries; 136 are on injured reserve; 650 have contracts ending in 2026; 7 have no contract match

## Where it comes from
| Data | Source | Method |
|---|---|---|
| Needs | Pro Football Network and Drafttek team pages | Average of the two on a 0-10 scale, plus 0.8 for each starter whose contract ends in 2026. Drafttek uses word labels, which I converted to numbers (high starter need = 9.5, minimal = 1). Kicker, punter and long snapper needs are set from contract status only. |
| Depth charts | nflverse, 2026-12-29 snapshot | Grouped into our 15 positions |
| Contracts | Over The Cap, through nflverse | Last season with cash still owed |
| General managers | Wikipedia list | Name and start year |
| GM values | nflverse draft picks, trades and combine results, 2017-2026 | Compared with the other GMs, then pulled toward 5 when there are few drafts |

## Needs your review
1. **The two needs sources disagree by 5 or more points on 112 of 384 team-position pairs.** The average is used. The quarterback conflicts matter most: Cleveland Browns (PFN 10.0, Drafttek 2); Las Vegas Raiders (PFN 10.0, Drafttek 1); Atlanta Falcons (PFN 1.0, Drafttek 7); Seattle Seahawks (PFN 0.5, Drafttek 9.5).
2. **Quarterback need was lowered to 2 for the Raiders (Fernando Mendoza) and Saints (Tyler Shough)**, because each drafted a quarterback in the top 40 within the last two years.
3. **Neutral GM values (all 5):** Jon-Eric Sullivan (MIA), Ed Dodds (IND), Nolan Teasley (MIN), Ian Cunningham (ATL). Each has run one draft or none for their team.
4. **"Best player over need" is 5 for every GM.** Past needs are not recorded anywhere I could use, so it cannot be measured. You can edit it.
5. **Two teams have unusual setups.** Duke Tobin is listed as the de facto GM; Jerry Jones holds the title in Dallas.
6. **Pick timer:** 8, 7, 5, 5, 5, 5 and 4 minutes by round, from news reports on the 2026 draft. I could not find an official NFL page, and 2027 limits are not published.
