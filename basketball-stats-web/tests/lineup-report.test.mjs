import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analyzeGame, summarize, rank, generate } from '../scripts/lineup-report.mjs';

const players = new Map(Array.from({ length: 6 }, (_, i) => [String(i + 1), { id: String(i + 1), name: `Player ${i + 1}` }]));
const game = { id: 'g1', season: '25/26', opponent_name: 'Afeka', game_date_epoch: Date.UTC(2026, 4, 1), status: 'FINISHED', quarter_length_sec: 600, quarters_count: 1, team_score: 2, opponent_score: 0 };
let seq = 0;
function e(type, remaining, player, extra = {}) { const n = ++seq; return { id: String(n), local_id: String(n), created_at: n, game_remote_id: 'g1', period: 1, clock_sec_remaining: remaining, player_remote_id: player, type, ...extra }; }
const starters = () => [...[1, 2, 3, 4, 5].map(id => e('SUB_IN', 600, String(id))), e('OPP_TWO_MISS', 600)];
const finish = () => e('PERIOD_END', 0);
test('complete lineup reconciles time and scoring, including extra statistics', () => {
  const result = analyzeGame(game, [...starters(), e('TWO_MADE', 550), e('TWO_MISS', 500), e('REB_OFF', 499), e('AST', 550), finish()], players);
  assert.equal(result.audit.status, 'included');
  assert.equal(result.audit.assigned_seconds, 600);
  const [row] = summarize(result.rows, players);
  assert.equal(row.plus_minus, 2); assert.equal(row.plus_minus_per_10, 2); assert.equal(row.fg_pct, 50); assert.equal(row.REB_OFF, 1); assert.equal(row.stints, 1);
});
test('same-clock scoring follows substitution order and handles large local IDs precisely', () => {
  const events = [...starters(), e('SUB_OUT', 300, '5', { created_at: 50, local_id: '9007199254740992' }), e('TWO_MADE', 300, null, { created_at: 50, local_id: '9007199254740993' }), e('SUB_IN', 300, '6', { created_at: 50, local_id: '9007199254740994' }), finish()];
  const result = analyzeGame(game, events.reverse(), players);
  assert.equal(result.audit.unassigned_points_for, 2);
  assert.equal(result.audit.assigned_seconds, 600);
});
test('same five returning after another lineup accumulate repeated stints', () => {
  const result = analyzeGame(game, [...starters(), e('SUB_OUT', 400, '5'), e('SUB_IN', 400, '6'), e('TWO_MADE', 350), e('SUB_OUT', 200, '6'), e('SUB_IN', 200, '5'), finish()], players);
  const first = result.rows.find(r => r.player_ids === '1|2|3|4|5');
  assert.equal(first.seconds, 400); assert.equal(first.stints, 2);
  assert.equal(result.rows.find(r => r.player_ids.endsWith('6')).points_for, 2);
});
test('duplicate records and repeated substitutions do not double counting or reset time', () => {
  const start = starters(), shot = e('TWO_MADE', 300);
  const result = analyzeGame(game, [...start, ...start, e('SUB_IN', 500, '1'), shot, shot, finish()], players);
  assert.equal(result.audit.event_points_for, 2); assert.equal(result.rows[0].seconds, 600);
});
test('unknown opening minutes are unassigned without backdating late taps', () => {
  const start = starters().map((v, i) => ({ ...v, clock_sec_remaining: 600 - i * 5 }));
  const result = analyzeGame(game, [...start, e('TWO_MADE', 500), finish()], players);
  assert.equal(result.audit.assigned_seconds, 580); assert.equal(result.audit.unassigned_seconds, 20);
});
test('shortened periods exclude the break and period changes preserve active players', () => {
  const result = analyzeGame({ ...game, quarters_count: 2 }, [...starters(), e('TWO_MADE', 500), e('PERIOD_END', 100), e('PERIOD_END', 0, null, { period: 2 })], players);
  assert.equal(result.audit.assigned_seconds, 1100); assert.equal(result.rows[0].seconds, 1100);
});
test('missing ending leaves the remainder unassigned', () => {
  const result = analyzeGame(game, [...starters(), e('TWO_MADE', 500)], players);
  assert.equal(result.audit.assigned_seconds, 100); assert.equal(result.audit.unassigned_seconds, 500);
});
test('score discrepancies and existing Reichman exclusion cannot enter rankings', () => {
  const events = [...starters(), e('TWO_MADE', 500), finish()];
  const wrongScore = analyzeGame({ ...game, opponent_score: 50 }, events, players);
  assert.equal(wrongScore.audit.status, 'excluded'); assert.deepEqual(summarize(wrongScore.rows, players), []);
  const excluded = analyzeGame({ ...game, opponent_name: 'Reichman', game_date_epoch: Date.UTC(2026, 4, 8) }, events, players);
  assert.equal(excluded.audit.status, 'excluded');
});
test('invalid clocks exclude the game; unknown player and >5 players remain unassigned', () => {
  assert.equal(analyzeGame(game, [...starters(), e('TWO_MADE', 700), finish()], players).audit.status, 'excluded');
  const unknown = analyzeGame(game, [...starters().slice(0, 4), e('SUB_IN', 600, 'unknown'), e('TWO_MADE', 500), finish()], players);
  assert.equal(unknown.audit.assigned_seconds, 0); assert.equal(unknown.audit.unassigned_points_for, 2);
  const six = analyzeGame(game, [...starters(), e('SUB_IN', 600, '6'), e('TWO_MADE', 500), finish()], players);
  assert.equal(six.audit.assigned_seconds, 0);
});
test('empty, live and simulation games are visibly excluded', () => {
  assert.equal(analyzeGame(game, [], players).audit.status, 'no events');
  assert.equal(analyzeGame({ ...game, status: 'LIVE' }, [], players).audit.status, 'excluded');
  assert.equal(analyzeGame({ ...game, opponent_name: 'Simulation opponent' }, [], players).audit.status, 'excluded');
});
test('zero opponent score without opponent actions is not accepted as a verified shutout', () => {
  const result = analyzeGame(game, [...starters().filter(v => !v.type.startsWith('OPP_')), e('TWO_MADE', 500), finish()], players);
  assert.equal(result.audit.status, 'excluded');
  assert.match(result.audit.notes, /No opponent actions/);
  assert.deepEqual(summarize(result.rows, players), []);
});
test('aggregate rates use total seconds; threshold and ties are deterministic', () => {
  const a = analyzeGame(game, [...starters(), e('TWO_MADE', 500), finish()], players).rows[0];
  const b = { ...a, game_id: 'g2', seconds: 300, points_for: 4 };
  const [row] = summarize([a, b], players);
  assert.equal(row.games, 2); assert.equal(row.plus_minus_per_10, 4);
  assert.equal(rank([{ ...row, seconds: 599 }], true).length, 0);
  assert.equal(rank([{ ...row, seconds: 600 }], true).length, 1);
  assert.equal(rank([{ ...row, player_ids: 'b' }, { ...row, player_ids: 'a' }])[0].player_ids, 'a');
});
test('end-to-end exports separate seasons and combined totals; preserve Unicode and audit exclusions', async () => {
  const out = await mkdtemp(join(tmpdir(), 'lineup-report-test-'));
  const snapshot = { fetched_at: 'synthetic fixture', players: [...players.values()].map((p, i) => i ? p : { ...p, name: 'שם, "שם"' }), games: [game, { ...game, id: 'g2', season: '26/27' }, { ...game, id: 'g3' }], events: [...starters(), e('TWO_MADE', 500), finish()] };
  snapshot.events.push(...snapshot.events.map(v => ({ ...v, id: `g2-${v.id}`, game_remote_id: 'g2' })));
  const result = await generate(snapshot, out);
  assert.equal(result.games, 3); assert.equal(result.included, 2); assert.equal(result.lineups, 3);
  const report = await readFile(join(out, 'report.md'), 'utf8');
  assert.match(report, /## combined/); assert.match(report, /no events/); assert.match(report, /minimum 10 minutes/);
  const csv = await readFile(join(out, 'lineups.csv'), 'utf8');
  assert.match(csv, /שם, ""שם""/); assert.match(csv, /"combined"/);
});
