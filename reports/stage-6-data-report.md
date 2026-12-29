# Stage 6 data report: NFL players

Data as of 2026-12-29. Injury reports are from week 16.

## Counts
| Position | Players | | Position | Players |
| --- | --- | --- | --- | --- |
| QB | 100 | | DT | 219 |
| RB | 156 | | LB | 192 |
| WR | 231 | | CB | 224 |
| TE | 155 | | S | 161 |
| OT | 156 | | K | 38 |
| OG | 139 | | P | 35 |
| C | 67 | | LS | 34 |
| EDGE | 216 | | **Total** | **2,123** |

## Missing (shown as "Not available")
- Height 5, college 5, birth date 5
- Contract 29. They are left out when the salary cap is on
- 74 players have no stats from 2024 to 2026
- 466 have no career totals, mostly offensive linemen and long snappers, for whom none are kept
- Career games played are not shown, because the source undercounts them

## Sources
- nflverse: rosters, stats, snap counts, injuries
- Pro Football Reference, through nflverse: pressures, coverage and line stats
- Over The Cap, through nflverse: contracts and 2026 cap hits
- Wikipedia: All-Pro teams and Pro Bowl rosters, 2023 to 2025

## Needs your review
1. **Offensive line ratings are the weakest.** Public blocking stats describe the whole line, so these ratings rest mostly on playing time and honors. All are marked low confidence.
2. **2026 All-Pro and Pro Bowl teams are not included.** They were not out when the data was collected, and update-data does not add them.
3. **28 honors did not match a current player.** Most belong to retired or unsigned players.
4. **Each position is rated separately.** A 90 guard and a 90 quarterback are equally good for their position, not equally valuable. Pool rank covers value.
5. **The cap uses 2026 cap hits**, which can be far below average pay in the first year of a deal. That makes some stars cheap.
