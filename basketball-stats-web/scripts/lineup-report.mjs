import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { findTeam } from '../src/utils/teamLogos.js';

const SEASONS = ['25/26', '26/27'];
const POINTS = { FT_MADE: 1, TWO_MADE: 2, THREE_MADE: 3, OPP_FT_MADE: -1, OPP_TWO_MADE: -2, OPP_THREE_MADE: -3 };
const TYPES = ['FT_MADE', 'FT_MISS', 'TWO_MADE', 'TWO_MISS', 'THREE_MADE', 'THREE_MISS', 'REB_OFF', 'REB_DEF', 'AST', 'TOV', 'STL', 'BLK', 'OPP_FT_MADE', 'OPP_FT_MISS', 'OPP_TWO_MADE', 'OPP_TWO_MISS', 'OPP_THREE_MADE', 'OPP_THREE_MISS', 'OPP_REB_O', 'OPP_REB_D', 'OPP_AST', 'OPP_TOV', 'OPP_STL', 'OPP_BLK'];
const stamp = v => v != null && Number.isFinite(Number(v)) ? Number(v) : Date.parse(v) || 0;
const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const order = (a, b) => Number(a.period) - Number(b.period) || Number(b.clock_sec_remaining) - Number(a.clock_sec_remaining) || stamp(a.created_at) - stamp(b.created_at) || cmp(BigInt(a.local_id ?? 0), BigInt(b.local_id ?? 0)) || cmp(String(a.id), String(b.id));
const date = g => Number.isFinite(Number(g.game_date_epoch)) ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Number(g.game_date_epoch))) : '';
const blank = ids => ({ player_ids: ids.join('|'), seconds: 0, stints: 0, points_for: 0, points_against: 0, ...Object.fromEntries(TYPES.map(t => [t, 0])) });
const keyOf = active => [...active].sort().join('|');

export function analyzeGame(game, rawEvents, players) {
  const notes = new Set();
  const audit = { game_id: game.id, season: game.season, date: date(game), opponent: game.opponent_name, status: '', assigned_seconds: 0, unassigned_seconds: 0, event_points_for: 0, event_points_against: 0, assigned_points_for: 0, assigned_points_against: 0, unassigned_points_for: 0, unassigned_points_against: 0 };
  const rows = new Map();
  const result = () => ({ audit: { ...audit, notes: [...notes].join('; ') }, rows: [...rows.values()] });
  if (game.is_deleted || game.status !== 'FINISHED' || /\b(simulation|simulated|test|debug)\b/i.test(game.opponent_name ?? '')) {
    audit.status = 'excluded'; notes.add('Deleted, unfinished, or explicitly labeled test/simulation'); return result();
  }
  const seen = new Set();
  const events = rawEvents.filter(e => {
    if (e.is_deleted) return false;
    // Only exact duplicate records are collapsed; separate same-clock shots remain distinct.
    const key = e.sync_key ? `sync:${e.sync_key}` : e.id != null ? `id:${e.id}` : JSON.stringify(e);
    if (seen.has(key)) { notes.add('Duplicate records ignored'); return false; }
    seen.add(key); return true;
  }).sort(order);
  if (!events.length) { audit.status = 'no events'; return result(); }
  const length = Number(game.quarter_length_sec);
  const periods = Math.max(Number(game.quarters_count) || 4, ...events.map(e => Number(e.period) || 0));
  if (!(length > 0) || periods > 20) { audit.status = 'excluded'; notes.add('Invalid period configuration'); return result(); }
  const valid = e => Number.isInteger(Number(e.period)) && Number(e.period) >= 1 && e.clock_sec_remaining != null && Number.isFinite(Number(e.clock_sec_remaining)) && Number(e.clock_sec_remaining) >= 0 && Number(e.clock_sec_remaining) <= length;
  let badEvents = events.some(e => !valid(e));
  if (badEvents) notes.add('Invalid event clocks');
  let expectedSeconds = 0;
  const active = new Set();
  let previousKey = null;
  const current = () => active.size === 5 && [...active].every(id => players.has(id)) ? keyOf(active) : null;
  const rowFor = key => {
    if (!rows.has(key)) rows.set(key, blank(key.split('|')));
    return rows.get(key);
  };
  for (let period = 1; period <= periods; period++) {
    const all = events.filter(e => Number(e.period) === period);
    const validEvents = all.filter(valid);
    if (validEvents.length !== all.length) { badEvents = true; notes.add('Invalid event clocks'); }
    const endMarkers = validEvents.filter(e => e.type === 'PERIOD_END');
    const end = endMarkers.length ? Math.max(...endMarkers.map(e => length - Number(e.clock_sec_remaining))) : length;
    expectedSeconds += end;
    if (!endMarkers.length && !validEvents.some(e => Number(e.clock_sec_remaining) === 0)) notes.add('No recorded period ending; remaining time unassigned');
    const lastObserved = validEvents.length ? Math.max(...validEvents.map(e => length - Number(e.clock_sec_remaining))) : 0;
    const observedEnd = endMarkers.length || validEvents.some(e => Number(e.clock_sec_remaining) === 0) ? end : lastObserved;
    let cursor = 0;
    const accrue = finish => {
      const seconds = Math.max(0, Math.min(finish, observedEnd) - cursor);
      const key = current();
      if (key && seconds > 0) {
        const row = rowFor(key); row.seconds += seconds; audit.assigned_seconds += seconds;
        if (key !== previousKey) row.stints++;
      } else audit.unassigned_seconds += seconds;
      if (seconds > 0) previousKey = key;
      cursor = Math.max(cursor, finish);
    };
    for (const e of all) {
      const delta = POINTS[e.type] ?? 0;
      if (delta > 0) audit.event_points_for += delta;
      if (delta < 0) audit.event_points_against -= delta;
      if (!valid(e)) {
        if (delta > 0) audit.unassigned_points_for += delta;
        if (delta < 0) audit.unassigned_points_against -= delta;
        continue;
      }
      const time = length - Number(e.clock_sec_remaining);
      accrue(Math.min(time, end));
      const id = e.player_remote_id == null ? null : String(e.player_remote_id);
      if (e.type === 'SUB_IN') {
        if (id) { if (active.has(id)) notes.add('Repeated SUB_IN ignored'); active.add(id); }
        else { badEvents = true; notes.add('Substitution without player identity'); }
      } else if (e.type === 'SUB_OUT') {
        if (!id || !active.has(id)) notes.add('Unmatched or repeated SUB_OUT');
        if (id) active.delete(id);
      } else {
        const key = time <= end && current();
        if (key) {
          const row = rowFor(key);
          if (delta > 0) { row.points_for += delta; audit.assigned_points_for += delta; }
          if (delta < 0) { row.points_against -= delta; audit.assigned_points_against -= delta; }
          if (TYPES.includes(e.type)) row[e.type]++;
        } else {
          if (delta > 0) audit.unassigned_points_for += delta;
          if (delta < 0) audit.unassigned_points_against -= delta;
        }
      }
    }
    accrue(observedEnd);
    audit.unassigned_seconds += Math.max(0, end - observedEnd);
    // PERIOD_END alone does not imply a change of players; actual substitutions do.
  }
  const reconciles = game.team_score != null && game.opponent_score != null && game.team_score !== '' && game.opponent_score !== '' && Number(game.team_score) === audit.event_points_for && Number(game.opponent_score) === audit.event_points_against;
  const excludedReichman = findTeam(game.opponent_name)?.id === 'runi' && date(game) === '2026-05-08';
  const missingOpponentTracking = !events.some(e => e.type.startsWith('OPP_'));
  if (missingOpponentTracking) notes.add('No opponent actions recorded; opponent score and +/- cannot be verified');
  if (!reconciles) notes.add('Scoring events do not reconcile with recorded final score');
  if (excludedReichman) notes.add('Existing May 8, 2026 Reichman +/- exclusion');
  if (audit.unassigned_seconds || audit.unassigned_points_for || audit.unassigned_points_against) notes.add('Incomplete five-player coverage; unassigned stretches excluded');
  audit.status = !reconciles || excludedReichman || badEvents || missingOpponentTracking ? 'excluded' : rows.size ? 'included' : 'no valid lineup';
  for (const row of rows.values()) Object.assign(row, { game_id: game.id, season: game.season, date: date(game), opponent: game.opponent_name, eligible: audit.status === 'included' });
  if (audit.assigned_seconds + audit.unassigned_seconds !== expectedSeconds) throw new Error(`Time reconciliation failed: ${game.id}`);
  if (audit.assigned_points_for + audit.unassigned_points_for !== audit.event_points_for || audit.assigned_points_against + audit.unassigned_points_against !== audit.event_points_against) throw new Error(`Scoring reconciliation failed: ${game.id}`);
  return result();
}

export function summarize(rows, players) {
  const totals = new Map();
  for (const row of rows.filter(r => r.eligible)) {
    const key = row.player_ids;
    if (!totals.has(key)) totals.set(key, { ...blank(key.split('|')), gameIds: new Set() });
    const total = totals.get(key);
    total.gameIds.add(row.game_id);
    for (const field of ['seconds', 'stints', 'points_for', 'points_against', ...TYPES]) total[field] += row[field];
  }
  return [...totals.values()].map(row => decorate({ ...row, games: row.gameIds.size, gameIds: undefined }, players));
}
function decorate(row, players) {
  const pct = (made, missed) => made + missed ? 100 * made / (made + missed) : null;
  const label = id => {
    const player = players.get(id);
    if (!player) return id;
    const duplicateName = [...players.values()].filter(p => p.name === player.name).length > 1;
    return duplicateName ? `${player.name} (#${player.number ?? id})` : player.name;
  };
  return { ...row, players: row.player_ids.split('|').map(label).join(' / '), minutes: row.seconds / 60, plus_minus: row.points_for - row.points_against, plus_minus_per_10: row.seconds ? (row.points_for - row.points_against) * 600 / row.seconds : null,
    fg_made: row.TWO_MADE + row.THREE_MADE, fg_attempts: row.TWO_MADE + row.THREE_MADE + row.TWO_MISS + row.THREE_MISS,
    fg_pct: pct(row.TWO_MADE + row.THREE_MADE, row.TWO_MISS + row.THREE_MISS), three_pct: pct(row.THREE_MADE, row.THREE_MISS), ft_pct: pct(row.FT_MADE, row.FT_MISS),
    opp_fg_pct: pct(row.OPP_TWO_MADE + row.OPP_THREE_MADE, row.OPP_TWO_MISS + row.OPP_THREE_MISS) };
}
export function rank(rows, rate = false) {
  return rows.filter(r => !rate || r.seconds >= 600).sort((a, b) => (rate ? b.plus_minus_per_10 - a.plus_minus_per_10 : b.plus_minus - a.plus_minus) || b.seconds - a.seconds || cmp(a.player_ids, b.player_ids));
}
const csv = rows => {
  if (!rows.length) return '\uFEFFstatus\r\nNo qualifying records\r\n';
  const keys = Object.keys(rows[0]).filter(k => k !== 'gameIds');
  const cell = v => `"${String(v ?? '').replaceAll('"', '""')}"`;
  return '\uFEFF' + [keys.map(cell).join(','), ...rows.map(r => keys.map(k => cell(r[k])).join(','))].join('\r\n') + '\r\n';
};
const esc = v => String(v ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ');
const fixed = v => v == null ? '—' : Number(v).toFixed(1);
function table(rows) {
  if (!rows.length) return '_No qualifying lineups._\n';
  return '| Five players | Games | Stints | Minutes | For | Against | +/− | +/− per 10 min |\n|---|---:|---:|---:|---:|---:|---:|---:|\n' + rows.map(r => `| ${esc(r.players)} | ${r.games ?? 1} | ${r.stints} | ${fixed(r.minutes)} | ${r.points_for} | ${r.points_against} | ${r.plus_minus > 0 ? '+' : ''}${r.plus_minus} | ${fixed(r.plus_minus_per_10)} |`).join('\n') + '\n';
}
export async function generate(snapshot, out) {
  for (const field of ['games', 'events', 'players']) if (!Array.isArray(snapshot[field])) throw new Error(`Snapshot must contain a ${field} array`);
  const players = new Map(snapshot.players.filter(p => !p.is_deleted).map(p => [String(p.id), p]));
  const games = snapshot.games.filter(g => SEASONS.includes(g.season));
  const grouped = new Map();
  for (const event of snapshot.events) {
    if (!grouped.has(event.game_remote_id)) grouped.set(event.game_remote_id, []);
    grouped.get(event.game_remote_id).push(event);
  }
  const analyzed = games.map(g => analyzeGame(g, grouped.get(g.id) ?? [], players));
  const audits = analyzed.map(a => a.audit);
  const contributions = analyzed.flatMap(a => a.rows).map(r => decorate(r, players));
  await mkdir(out, { recursive: true });
  await writeFile(resolve(out, 'coverage.csv'), csv(audits));
  await writeFile(resolve(out, 'game-lineups.csv'), csv(contributions));
  let report = `# Five-player lineup report\n\nGenerated: ${new Date().toISOString()}. Source snapshot: ${snapshot.fetched_at ?? 'timestamp not supplied'}.\n\n`;
  report += `Reviewed ${games.length} games in 25/26 and 26/27; ${audits.filter(a => a.status === 'included').length} contribute to rankings. See [coverage.csv](coverage.csv) for every game and [game-lineups.csv](game-lineups.csv) for all contributions, including excluded games labeled eligible=false.\n\n`;
  report += 'Rankings describe recorded stretches with exactly five identified players. Late opening-lineup taps are not backdated. Unknown stretches and unrecorded endings are unassigned. Scoring at a substitution clock follows created_at, local_id (without loss of integer precision), then event ID. No possession-based ratings are estimated. Percentages with zero attempts are blank. Extra event counts are recorded totals; missing event types cannot be distinguished from true zero counts. Periods use the tracker’s configured period length, including extra periods.\n\n';
  const allTotals = [];
  for (const season of [...SEASONS, 'combined']) {
    const rows = summarize(contributions.filter(r => season === 'combined' || r.season === season), players);
    allTotals.push(...rows.map(r => ({ period: season, ...r })));
    report += `## ${season}\n\n### Total +/− leaders\n\n${table(rank(rows).slice(0, 10))}\n### +/− per 10 minutes (minimum 10 minutes)\n\n${table(rank(rows, true).slice(0, 10))}\n`;
    const leader = rank(rows, true)[0];
    report += leader ? `The rate leader is ${esc(leader.players)}, at ${fixed(leader.plus_minus_per_10)} per 10 minutes across ${fixed(leader.minutes)} minutes and ${leader.games} games. This is descriptive, not adjusted for opponents or game situation; more minutes provide stronger evidence.\n\n` : 'No lineup reaches the 10-minute rate threshold in this period.\n\n';
  }
  await writeFile(resolve(out, 'lineups.csv'), csv(allTotals));
  report += '## Extra statistics\n\n[lineups.csv](lineups.csv) includes all ranked and unranked lineups, shooting makes/misses/attempts/percentages, rebounds, assists, turnovers, steals and blocks, with recorded opponent equivalents. FT_MADE/FT_MISS, TWO_MADE/TWO_MISS and THREE_MADE/THREE_MISS are event counts. Opponent rebound fields are OPP_REB_O and OPP_REB_D. Do not compare totals without considering minutes.\n\n## Game coverage\n\n| Season | Date | Opponent | Status | Assigned min | Unassigned min | Notes |\n|---|---|---|---|---:|---:|---|\n';
  report += audits.map(a => `| ${a.season} | ${a.date} | ${esc(a.opponent)} | ${a.status} | ${fixed(a.assigned_seconds / 60)} | ${fixed(a.unassigned_seconds / 60)} | ${esc(a.notes)} |`).join('\n');
  report += '\n\n## Game-by-game lineups\n\n';
  for (const audit of audits) {
    report += `### ${audit.season} · ${audit.date} · ${esc(audit.opponent)}\n\n${audit.status}: ${esc(audit.notes)}\n\n`;
    report += table(contributions.filter(r => r.game_id === audit.game_id).sort((a, b) => b.plus_minus - a.plus_minus || b.seconds - a.seconds));
  }
  await writeFile(resolve(out, 'report.md'), report);
  return { games: games.length, included: audits.filter(a => a.status === 'included').length, lineups: allTotals.length };
}

async function fetchSnapshot(base) {
  const get = async path => {
    const response = await fetch(`${base.replace(/\/$/, '')}/${path}`, { signal: AbortSignal.timeout(60000) });
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error(`${path}: expected an array`);
    return data;
  };
  const [games, players, events] = await Promise.all(['games', 'players', 'events'].map(get));
  return { fetched_at: new Date().toISOString(), games, players, events };
}
async function main() {
  const args = process.argv.slice(2);
  const option = name => { const i = args.indexOf(name); if (i < 0) return null; if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`${name} requires a value`); return args[i + 1]; };
  const out = resolve(option('--out') ?? fileURLToPath(new URL('../reports/lineups', import.meta.url)));
  const input = option('--input');
  // Fetch all source records before creating outputs, so failed fetches cannot produce fake rankings.
  const snapshot = input ? JSON.parse(await readFile(resolve(input), 'utf8')) : await fetchSnapshot(option('--base-url') ?? 'https://basketball-tracker-api.onrender.com');
  await mkdir(out, { recursive: true });
  await writeFile(resolve(out, 'source-snapshot.json'), JSON.stringify(snapshot));
  console.log(JSON.stringify({ ...await generate(snapshot, out), output: out }));
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) main().catch(error => { console.error(`Lineup report failed: ${error.message}${error.cause ? ` (${error.cause.code ?? error.cause.message})` : ''}`); process.exitCode = 1; });
