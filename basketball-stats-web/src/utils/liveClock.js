export function liveClock(game, now = Date.now()) {
  const age = Math.max(0, now - Number(game.last_recorder_contact_at || 0));
  const interrupted = game.status === 'LIVE' && age >= 15000;
  const elapsed = game.is_clock_running && !interrupted && game.clock_anchor_at
    ? Math.floor(Math.max(0, now - Number(game.clock_anchor_at)) / 1000) : 0;
  const seconds = Math.max(0, Number(game.clock_sec_remaining) - elapsed) || 0;
  return { interrupted, seconds, text: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` };
}
