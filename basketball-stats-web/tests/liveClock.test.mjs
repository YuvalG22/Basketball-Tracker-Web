import test from 'node:test';
import assert from 'node:assert/strict';
import { liveClock } from '../src/utils/liveClock.js';
import { calculatePlayingTime } from '../src/utils/playingTime.js';

const game = { status: 'LIVE', current_period: 2, clock_sec_remaining: 120,
  clock_anchor_at: 100000, last_recorder_contact_at: 100000, is_clock_running: true };
test('live clock ticks, pauses, clamps at zero, and freezes at confirmed time on interruption', () => {
  assert.equal(liveClock(game, 103000).text, '1:57');
  assert.equal(liveClock({...game, is_clock_running: false}, 103000).text, '2:00');
  assert.equal(liveClock({...game, clock_sec_remaining: 2}, 103000).seconds, 0);
  assert.deepEqual(liveClock(game, 115000), {interrupted: true, seconds: 120, text: '2:00'});
  assert.equal(liveClock({...game, last_recorder_contact_at: null}, 103000).interrupted, true);
  assert.equal(liveClock({...game, clock_anchor_at: 115000, last_recorder_contact_at: 115000, clock_sec_remaining: 90}, 116000).text, '1:29');
});
test('live playing time closes open stints at current time rather than period end', () => {
  const result = calculatePlayingTime({game: {...game, quarter_length_sec: 600, quarters_count: 4},
    players: [{player_id: 1}], lineupEvents: [{player_id: 1, type: 'SUB_IN', period: 2, clock_sec_remaining: 600}]});
  assert.equal(result.seconds['1'], 480);
});
