# One-time lineup analysis

From `basketball-stats-web`, run:

```powershell
npm.cmd run report:lineups
```

This reads the existing `/games`, `/players`, and `/events` API endpoints without changing cloud data or the app. All three downloads must succeed before any report output is written. Default output: `reports/lineups/`.

For an existing export:

```powershell
npm.cmd run report:lineups -- --input C:/path/to/source-snapshot.json
```

Optional flags: `--out C:/path/to/output` and `--base-url https://your-api.example`.

The input is a JSON object containing `games`, `players`, and `events` arrays with the existing API row shapes; optional `fetched_at` records the export date. Join events to games by `game_remote_id` and to players by `player_remote_id`; do not substitute device-local IDs. Supply complete endpoint exports, not filtered play-by-play lists: those omit missed shots, turnovers, and other statistics. The input must cover both seasons, even games without events, to make the coverage inventory complete.

Outputs:

- `report.md`: top ten total +/- and rate rankings per season and combined, coverage inventory, and every game's lineup table.
- `lineups.csv`: all eligible aggregated lineups, including extra statistics.
- `game-lineups.csv`: every reconstructed game contribution; `eligible=false` rows are excluded from rankings.
- `coverage.csv`: every source game in 25/26 and 26/27, inclusion status, assigned/unassigned minutes and points, and reasons for exclusions.
- `source-snapshot.json`: original input for reproducibility.

Rate rankings require 600 seconds in the relevant aggregation. All totals, including the rate numerator, use only eligible five-player stretches. Zero-duration scoring contributions appear in total rankings but have no rate. Shooting percentages with no attempts are blank. Event counts represent what was recorded, not proof that unrecorded actions did not happen. Games whose final score fails reconciliation, invalid event clocks, and the existing May 8, 2026 Reichman exclusion cannot enter the rankings.

Late lineup entries are not backdated. Four/six-player and unidentified-player stretches are unassigned. Missing terminal markers leave the unobserved remainder unassigned. Explicit early PERIOD_END markers remove break time. Active players carry over between periods unless substituted out; no automatic substitution is invented. Extra periods use the game's configured period length, matching the existing tracker representation. A repeated lineup gets another stint when another positive-duration lineup or unknown stretch intervenes. Same-clock transitions with no elapsed time do not add a timed stint.

Tests (synthetic data; no season results):

```powershell
node --test tests/lineup-report.test.mjs
```

## Data quality

Games with no recorded opponent actions are excluded from +/- rankings, even when the stored opponent score is zero: an untracked opponent cannot be distinguished from a real shutout. Players sharing a name are distinguished by jersey number. Local simulation artifacts are not substituted for season records.
